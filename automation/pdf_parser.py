"""
ShiftPay PDF Parser (100% Parity with Frontend parseSlipPages + mergeSlip + slipAutoNotes — v152)
Extracts weekly payslip numbers from Dutch Uitzendbureau PDFs (Carrière, Easyflex, etc.)
Strict privacy: Never stores or extracts BSN, IBAN, names, or addresses.
"""

import re
import math
import datetime
import copy
from pypdf import PdfReader

SLIP_ROWS = [
    ('wN', re.compile(r'^Loon normale uren', re.I)),
    ('wO', re.compile(r'^Loon overwerkuren', re.I)),
    ('wI', re.compile(r'^Loon onregelmatige uren', re.I)),
    ('leer', re.compile(r'^Leeruren', re.I)),
    ('vacPay', re.compile(r'^Vakantiedagen', re.I)),
    ('vacGeld', re.compile(r'^Vakantiegeld', re.I)),
    ('advPay', re.compile(r'^Belaste ADV-toeslag', re.I)),
    ('pensComp', re.compile(r'^Pensioencompensatie', re.I)),
    ('housingGross', re.compile(r'^ET-uitruil huisvesting', re.I)),
    ('gross', re.compile(r'^Totaal bruto loon', re.I)),
    ('paww', re.compile(r'^PAWW', re.I)),
    ('azv', re.compile(r'^Premie AZV', re.I)),
    ('stipp', re.compile(r'^StiPP', re.I)),
    ('wia', re.compile(r'^WIA-hiaat', re.I)),
    ('lbT', re.compile(r'^Loonheffingen \(Week wit\)', re.I)),
    ('lbB', re.compile(r'^Loonheffingen \(bijz', re.I)),
    ('whk', re.compile(r'^Gediff\. premie Whk', re.I)),
    ('netLoon', re.compile(r'^Netto loon', re.I)),
    ('housingNet', re.compile(r'^(Inhouding|Vergoeding) ET-uitruil huisvesting', re.I)),
    ('driver', re.compile(r'^(Chauffeurs-?(?:vergoeding|toeslag)|Bestuurders-?(?:vergoeding|toeslag)|Rij-?(?:vergoeding|toeslag)|Auto-?(?:vergoeding|toeslag)|Meerij-?(?:vergoeding|toeslag)|Wagenvergoeding)', re.I)),
    ('utilities', re.compile(r'^(Inhouding nutsvoorzieningen|Nutsvoorzieningen)', re.I)),
    ('insurance', re.compile(r'^(Inhouding verzekeringen|Zorgverzekering|Ziektekostenverzekering)', re.I)),
    ('extraIns', re.compile(r'^Inhoudinge? aanvullende verzekering', re.I)),
    ('extraTravel', re.compile(r'^(Tijdelijke extra reiskosten|Paid Parking|Parkeerkosten|Parkeervergoeding|Vergoeding parkeren)', re.I)),
    ('payable', re.compile(r'^Netto te betalen', re.I)),
]

SLIP_NEG = {'housingGross', 'paww', 'azv', 'stipp', 'wia', 'lbT', 'lbB', 'whk', 'housingNet', 'utilities', 'insurance', 'extraIns'}

ALL_LINE_KEYS = [
    'wN', 'wI', 'wO', 'leer', 'vacPay', 'vacGeld', 'advPay', 'pensComp',
    'housingGross', 'gross', 'paww', 'azv', 'stipp', 'wia', 'lbT', 'lbB',
    'whk', 'netLoon', 'housingNet', 'driver', 'utilities', 'insurance',
    'extraIns', 'extraTravel'
]

HOL_KW = re.compile(r'feest|kerst|nieuwjaar|oude?jaar|\b24[\s-]*dec|paas|pasen|pinkster|hemelvaart|koningsdag|bevrijdingsdag', re.I)


def r2(x: float) -> float:
    return round((x + 1e-12) * 100) / 100


def add_days(iso_str: str, n: int) -> str:
    return (datetime.date.fromisoformat(iso_str) + datetime.timedelta(days=n)).isoformat()


def week_start(iso_str: str) -> str:
    d = datetime.date.fromisoformat(iso_str)
    mon = d - datetime.timedelta(days=d.weekday())
    return mon.isoformat()


def iso_week_of(iso_str: str) -> int:
    d = datetime.date.fromisoformat(iso_str)
    return d.isocalendar()[1]


def easter_sunday(y: int) -> str:
    a = y % 19
    b = y // 100
    c = y % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    mo = (h + l - 7 * m + 114) // 31
    da = ((h + l - 7 * m + 114) % 31) + 1
    return f"{y:04d}-{mo:02d}-{da:02d}"


def nl_official_holidays(y: int) -> list:
    e = easter_sunday(y)
    king = f"{y:04d}-04-27"
    if datetime.date.fromisoformat(king).weekday() == 6:  # Sunday
        king = f"{y:04d}-04-26"
    # Official holidays without workplace-dependent note (matches holsIn in index.html)
    return [
        f"{y:04d}-01-01",
        e,
        add_days(e, 1),
        king,
        add_days(e, 39),
        add_days(e, 49),
        add_days(e, 50),
        f"{y:04d}-12-25",
        f"{y:04d}-12-26",
    ]


def hols_in(ws: str, back: int = 0) -> list:
    a = add_days(ws, -back) if back else ws
    z = add_days(ws, 6)
    y0, y1 = int(a[:4]), int(z[:4])
    days = nl_official_holidays(y0) + (nl_official_holidays(y1) if y1 != y0 else [])
    return [d for d in days if a <= d <= z]


def slip_nums(s: str):
    cleaned = re.sub(r'\d+,\d{3,}%', '', s)
    matches = re.findall(r'-?\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)|-?\d+,\d{2}(?!\d)', cleaned)
    return [float(m.replace('.', '').replace(',', '.')) for m in matches]


def slip_safe(t: str) -> bool:
    # v171: mahsup/kapanis (Verrekening, Afrekening) ve dogum izni satirlari kisisel bilgi degildir
    t = re.sub(r'(ver|af|be|door)rekening(en)?\b|geboorteverlof', '', str(t or ''), flags=re.I)
    if re.search(r'(IBAN|BSN|burgerservice|sofinummer|geboorte|adres|straat|postcode|woonplaats|rekening|personeelsnummer|dossier|@|\bNL\d{2}[A-Z]{4})', t, re.I):
        return False
    if re.search(r'\d{5,}', t):
        return False
    return True


_AMT = r'(?:\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})'
SLIP_TAB = re.compile(r'^Omschrijving\b')
SLIP_PAY = re.compile(r'^Netto te betalen')
SLIP_CARRY = re.compile(r'^(Transport(eren)?|Te transporteren|Getransporteerd|Overdracht|Over te dragen|Vervolg|Pagina|Blad|Subtotaal|Zie volgende)\b', re.I)
SUM_LB = re.compile(r'^(Totaal|Subtotaal|Omschrijving|Netto|Bruto|Fiscaal|Tarief|Uren|Aantal|Loon voor loonbelasting)\b', re.I)
PAY_LB = re.compile(r'^(Netto|Bruto)\s+\S*(vergoeding|bonus|toeslag|premie|uitkering|nabetaling|gratificatie|inhouding|onkosten|reiskosten)', re.I)


def slip_norm(l: str) -> str:
    """v171 (index.html slipNorm): eksi sonda ("45,00-"), uzun eksi ve euro onunde eksi ("-€ 45,00") tek bicime getirilir."""
    l = re.sub(r'(^|[\s€])[\u2212\u2012\u2013](?=(?:€\s*)?\d[\d.]*,\d{2}(?!\d))', r'\1-', str(l or ''))
    l = re.sub(r'(^|\s)-€\s*(?=\d)', r'\1€ -', l)
    return re.sub(r'(^|[^\d.,-])(' + _AMT + r')-(?=\s|$)', r'\1-\2', l)


def slip_pages(pages: list) -> tuple:
    """v171 (index.html slipPages): tablo sonraki sayfaya tastiysa devami eklenir. Tek sayfaya sigan bordroda hicbir sey degismez."""
    a = [[slip_norm(l) for l in (q or [])] for q in (pages or [])]

    def find(q, rx):
        return next((i for i, l in enumerate(q) if rx.search(l)), -1)

    p1 = a[0] if a else []
    t0 = find(p1, SLIP_TAB)
    same = (p1, a[1] if len(a) > 1 else [])
    if len(a) < 2 or (t0 >= 0 and any(SLIP_PAY.search(l) for l in p1[t0:])):
        return same
    top = set(p1 if t0 < 0 else p1[:t0 + 1])
    out = [l for i, l in enumerate(p1) if t0 < 0 or i <= t0 or not SLIP_CARRY.search(l)]
    for i in range(1, len(a)):
        q = a[i]
        ti, pi = find(q, SLIP_TAB), find(q, SLIP_PAY)
        frm = ti + 1 if t0 >= 0 and ti >= 0 and (pi < 0 or ti < pi) else 0
        out += [l for l in q[frm:(pi + 1 if pi >= 0 else len(q))] if l not in top and not SLIP_CARRY.search(l)]
        if t0 < 0 and ti >= 0:
            t0 = ti
        if pi >= 0:
            return (out, q[pi + 1:] + [l for r in a[i + 1:] for l in r]) if t0 >= 0 else same
    return same


def split_slip_pages(pages: list) -> list:
    """v171 (index.html splitSlipPages): ayni numarali, onceki sayfasi bitmemis bordro yeni bordro sayilmaz."""
    info = []
    for p in pages:
        p = p or []
        nm = re.search(r'Nummer loonspecificatie\s*:\s*(\d+)', '\n'.join(p))
        info.append({'per': any('Periode:' in l for l in p), 'tab': any(SLIP_TAB.search(l) for l in p),
                     'pay': any(SLIP_PAY.search(l) for l in p), 'nm': nm.group(1) if nm else ''})
    st, opn = [], None
    for i, q in enumerate(info):
        nx = info[i + 1] if i + 1 < len(info) else None
        if opn is not None and not (q['per'] and q['nm'] != opn):
            if q['pay']:
                opn = None
            continue
        if q['per'] and (q['tab'] or (q['nm'] and nx and nx['tab'] and nx['pay'] and (not nx['per'] or nx['nm'] == q['nm']))):
            st.append(i)
            opn = None if q['pay'] or not q['nm'] else q['nm']
    if len(st) <= 1:
        return [pages]
    return [pages[s0:(st[i + 1] if i + 1 < len(st) else len(pages))] for i, s0 in enumerate(st)]


def slip_prove(L: dict, other: list, maybe: list, pos: dict) -> None:
    """v171 (index.html slipProve): satirlar bordronun kendi toplamini tutmuyorsa ve tek bir yorum farki kurusu kurusuna kapatiyorsa uygulanir."""
    def n(k):
        return float(L.get(k) or 0)

    def c2(v):
        return int(round(v * 100))

    def run(sec, target, keys):
        diff = c2(target - sum((o['a'] or 0) for o in other if o['s'] == sec))
        if abs(diff) <= 2:
            return
        cand = [([-2 * c2(o['a'])], 'flip', o) for o in other if o['s'] == sec and o['a'] > 0]
        cand += [([-c2(pos[k])], 'row', k) for k in keys if (pos.get(k) or 0) > 0 and not n(k) > 0]
        cand += [([c2(o['a']), -c2(o['a'])] if o['a'] > 0 else [c2(o['a'])], 'add', o) for o in maybe if o['s'] == sec and abs(o['a']) >= 0.01]
        if not cand or len(cand) > 10:
            return
        best = {'p': None, 'tie': False}

        def dfs(i, left, pick):
            if best['p'] is not None and len(pick) > len(best['p']):
                return
            if pick and abs(left) <= 1:
                if best['p'] is None or len(pick) < len(best['p']):
                    best['p'], best['tie'] = list(pick), False
                elif len(pick) == len(best['p']):
                    best['tie'] = True
                return
            if i >= len(cand):
                return
            for j, v in enumerate(cand[i][0]):
                dfs(i + 1, left - v, pick + [(i, j)])
            dfs(i + 1, left, pick)

        dfs(0, diff, [])
        if best['p'] and not best['tie']:
            for i, j in best['p']:
                _, kind, ref = cand[i]
                if kind == 'flip':
                    ref['a'] = -ref['a']
                elif kind == 'row':
                    L[ref] = pos[ref]
                else:
                    other.append({'l': ref['l'], 'a': -ref['a'] if j else ref['a'], 's': sec})

    if 'gross' in L:
        run('bruto', n('gross') - (n('wN') + n('wI') + n('wO') + n('leer') + n('vacPay') + n('vacGeld') + n('advPay') + n('pensComp') - n('housingGross')), ['housingGross'])
    if 'gross' in L and 'netLoon' in L:
        run('ded', n('netLoon') - (n('gross') - n('paww') - n('azv') - n('stipp') - n('wia') - n('lbT') - n('lbB') - n('whk')), ['paww', 'azv', 'stipp', 'wia', 'lbT', 'lbB', 'whk'])
    if 'netLoon' in L:
        run('net', n('payable') - (n('netLoon') - n('housingNet') - n('utilities') - n('insurance') - n('extraIns') + n('extraTravel') + n('driver')), ['housingNet', 'utilities', 'insurance', 'extraIns'])


def slip_clean(t: str) -> str:
    t = re.sub(r'\d{4,}', '', str(t or ''))
    return re.sub(r'\s+', ' ', t).strip()


def corr_tr(name: str) -> str:
    n = str(name or '')
    if re.search(r'huisvesting', n, re.I):
        return 'kira'
    if re.search(r'nutsvoorz', n, re.I):
        return 'su-elektrik'
    if re.search(r'aanvull', n, re.I):
        return 'ek sigorta'
    if re.search(r'verzekering', n, re.I):
        return 'sigorta'
    if re.search(r'reiskost', n, re.I):
        return 'yol masrafı'
    if re.search(r'loon|uren', n, re.I):
        return 'ücret'
    return n


def slip_hol_lines(top: list, other: list, ws: str, max_reg_pct: float = 185.0) -> list:
    out = []
    idx = {}
    has_hol = len(hols_in(ws, 21)) > 0  # v175: tatil saatleri birkaç hafta sonraki bordroda da gelebilir
    top_re = re.compile(
        r'^((?:[12]e\s+)?[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .\-\/()%]*?)\s+'
        r'(-?\d+(?::\d\d|,\d\d))'
        r'(?:\s+(?:[^\d\s%]+\s+)?(\d+(?:[.,]\d+)?)\s*%)?\s+'
        r'(\d+,\d\d)\s+'
        r'(-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d\d)(?:\s|$)'
    )
    for l in (top or []):
        m = top_re.match(l)
        if not m:
            continue
        lbl_raw = m.group(1)
        p_in_lb = re.search(r'(\d+(?:[.,]\d+)?)\s*%', lbl_raw) if not m.group(3) else None
        if m.group(3):
            pc = float(m.group(3).replace('.', '').replace(',', '.'))
        elif p_in_lb:
            pc = float(p_in_lb.group(1).replace(',', '.'))
        else:
            pc = 100.0
        nm = bool(HOL_KW.search(lbl_raw))
        if not nm and not (has_hol and re.match(r'^Loon\b', lbl_raw, re.I) and pc >= 190 and pc > max_reg_pct + 1):
            continue
        raw_h = m.group(2).lstrip('-')
        sgn_h = -1.0 if m.group(2).startswith('-') else 1.0
        if ':' in raw_h:
            hp = raw_h.split(':')
            h = (int(hp[0]) + int(hp[1]) / 60.0) * sgn_h
        else:
            h = float(raw_h.replace(',', '.')) * sgn_h
        a = float(m.group(5).replace('.', '').replace(',', '.'))
        k = f"{lbl_raw}|{pc}"
        if k not in idx:
            idx[k] = {'l': slip_clean(lbl_raw)[:48], 'h': 0.0, 'pct': pc, 'a': 0.0, 'w': 1 if pc >= 190 else 0}
            out.append(idx[k])
        idx[k]['h'] = round((idx[k]['h'] + h) * 60) / 60.0
        idx[k]['a'] = r2(idx[k]['a'] + a)

    out = [q for q in out if q['a'] > 0.05 and q['h'] > 0]
    top_sum = sum(q['a'] for q in out)
    for o in (other or []):
        if (
            o.get('s') == 'bruto'
            and (o.get('a') or 0) > 0.05
            and HOL_KW.search(o.get('l') or '')
            and not any(abs(q['a'] - o['a']) < 0.05 or q['l'].lower() == (o.get('l') or '').lower() for q in out)
            and not (len(out) > 0 and abs(top_sum - o['a']) < 0.05)
        ):
            out.append({'l': o['l'], 'h': 0.0, 'pct': 0, 'a': o['a'], 'w': 0})
    return out


def hol_fix_hours(hours: dict, L: dict, rate: float, hol: list):
    mm = lambda v: max(0.0, round(v * 60) / 60.0)
    for q in (hol or []):
        lbl = q.get('l') or ''
        if re.match(r'^Loon onregelmatige', lbl, re.I):
            k = ('wI', 'irr', 1.5)
        elif re.match(r'^Loon overwerk', lbl, re.I):
            k = ('wO', 'over', 1.85)
        elif re.match(r'^Loon normale', lbl, re.I):
            k = ('wN', 'norm', 1.0)
        else:
            k = None
        if k:
            if (L.get(k[0]) or 0) < (q.get('a') or 0) - 0.02:
                continue
            hours[k[1]] = mm((hours.get(k[1]) or 0) - (q.get('a') or 0) / (k[2] * rate))
        if q.get('w'):
            hours['norm'] = mm((hours.get('norm') or 0) + (q.get('h') or 0))


def slip_auto_notes(s: dict, driver_day: float = 5.0) -> list:
    L = s.get('lines') or {}
    n = []

    def f(v):
        return f"{abs(round(float(v or 0), 2)):.2f}".replace('.', ',')

    def sg(v):
        return ('−€' if v < 0 else '+€') + f(v)

    if L.get('extraTravel'):
        n.append(f"Geçici ek yol masrafı (park) +€{f(L['extraTravel'])} yattı.")
    if L.get('leer'):
        n.append(f"Eğitim saatleri (Leeruren) €{f(L['leer'])} yattı.")
    if L.get('extraIns'):
        n.append(f"Ek sigorta kesintisi −€{f(L['extraIns'])} kesildi.")

    drv = L.get('driver', 0) or 0
    if drv > 0:
        nd = drv / driver_day if driver_day else 0
        if abs(nd - round(nd)) < 0.01:
            n.append(f"Araç eki: {round(nd)} gün × €{f(driver_day)} = €{f(drv)}.")
        else:
            n.append(f"Araç eki €{f(drv)} yattı.")

    corr_list = s.get('corr') or []
    if corr_list:
        grp = {'Correctie': [], 'Verrekening': []}
        for c in corr_list:
            m = re.match(r'^(Correctie|Verrekening) WAS\s+(.*?)\s*(-?[\d.]+)?$', c)
            if not m:
                continue
            amt = float(m.group(3)) if m.group(3) is not None else None
            grp[m.group(1)].append({'n': corr_tr(m.group(2)), 'a': amt})
        for key, label in [
            ('Correctie', 'Düzeltme satırları'),
            ('Verrekening', 'Mahsup satırları (önceki bordrodaki farkın kapatılması)')
        ]:
            lst = grp[key]
            if not lst:
                continue
            tot = 0.0
            ok = True
            for x in lst:
                if x['a'] is None:
                    ok = False
                else:
                    tot += x['a']
            items_str = ', '.join(x['n'] + ('' if x['a'] is None else ' ' + sg(x['a'])) for x in lst)
            tot_str = f" (toplam {sg(tot)})" if (ok and len(lst) > 1) else ''
            n.append(f"{label}: {items_str}{tot_str}.")

    for o in (s.get('other') or []):
        amt = o.get('a', 0)
        sec_note = ' (hesaba yatana dahil).' if o.get('s') == 'net' else ' (brüt/kesinti içinde).'
        n.append(f"Bordroda ek satır: “{o.get('l', '')}” {'−€' if amt < 0 else '+€'}{f(amt)}{sec_note}")

    parts = s.get('parts') or []
    if len(parts) > 1:
        p_str = ' + '.join(f"€{f(p['paid'])}" if p.get('paid') is not None else 'ödeme yok' for p in parts)
        pay_str = f" = €{f(s['payable'])} yattı" if s.get('payable') is not None else ''
        n.append(f"Bu hafta {len(parts)} ayrı bordro: {p_str}{pay_str}.")

    return n


def _merge_slip0(old: dict, nw: dict) -> dict:
    if not old or old.get('source') == 'elle' or not old.get('parts'):
        return nw

    def same_part(p, q):
        pn, qn = p.get('num') or 0, q.get('num') or 0
        if pn > 0 or qn > 0:
            return pn == qn
        return p.get('date') == q.get('date') and p.get('paid') == q.get('paid')

    old_parts = old.get('parts') or []
    nw_parts = nw.get('parts') or []
    parts = [p for p in old_parts if not any(same_part(p, q) for q in nw_parts)] + list(nw_parts)
    parts.sort(key=lambda x: x.get('num') or 0)

    def wages(x):
        L = (x or {}).get('lines') or {}
        return (L.get('wN') or 0) + (L.get('wI') or 0) + (L.get('wO') or 0) + (L.get('vacPay') or 0) + (L.get('leer') or 0)

    def is_add_on(x):
        if not x or not x.get('lines') or wages(x) > 0 or (x.get('corr') and len(x['corr']) > 0):
            return False
        L = x['lines']
        return (
            (L.get('extraTravel') or 0) > 0
            or (L.get('driver') or 0) > 0
            or any(o and o.get('s') == 'net' and (o.get('a') or 0) != 0 for o in (x.get('other') or []))
            or (x.get('payable') or 0) > 0
        )

    def own_part(x):
        xn = x.get('num') or 0
        for q in (x.get('parts') or []):
            if (q.get('num') or 0) > 0 and (q.get('num') or 0) == xn:
                return q
        return None

    def hrs(x):
        h = (x or {}).get('hours') or {}
        return (h.get('norm') or 0) + (h.get('irr') or 0) + (h.get('over') or 0)

    def is_apart(hi, lo):
        if not hi or not lo:
            return False
        hn, ln = hi.get('num') or 0, lo.get('num') or 0
        if not (hn > ln and ln > 0) or hi.get('addOn') or not (wages(lo) > 0) or not (wages(hi) > 0) or (hi.get('corr') and len(hi['corr']) > 0):
            return False
        a, b = own_part(hi), own_part(lo)
        return bool(
            a and b
            and (b.get('paid') or 0) > 0.05
            and (hi.get('payable') or 0) > 0.05
            and abs((a.get('paid') or 0) - (hi.get('payable') or 0)) <= 0.05
            and hrs(hi) < hrs(lo) - 0.25
        )

    def as_add_on(x):
        c = copy.deepcopy(x)
        Lx = c['lines']
        for k in ('wN', 'wI', 'wO', 'vacPay', 'leer'):
            Lx[k] = 0.0
        rest = r2((c.get('payable') or 0) - (Lx.get('extraTravel') or 0) - (Lx.get('driver') or 0))
        lbl = 'Ek bordro (bayram ödeneği)' if (c.get('hol') and len(c['hol']) > 0) else 'Ek bordro'
        c['other'] = [{'l': lbl, 'a': rest, 's': 'net'}] if abs(rest) >= 0.01 else []
        c['notes'] = []
        return c

    def make_addon_entry(src):
        Ls = (src or {}).get('lines') or {}
        return {
            'num': src.get('num') or 0,
            'extraTravel': Ls.get('extraTravel') or 0,
            'driver': Ls.get('driver') or 0,
            'payable': src.get('payable') or 0,
            'gross': Ls.get('gross') or 0,
            'tax': r2((Ls.get('lbT') or 0) + (Ls.get('lbB') or 0)),
        }

    # v156/v157: if a small holiday slip already had a parking add-on attached before the main slip arrives, unwrap both as add-ons
    if old.get('addOn') and len(old['addOn']) > 0 and wages(old) > 0 and wages(nw) > 0:
        bare = copy.deepcopy(old)
        ad_o = bare.pop('addOn')
        for a in ad_o:
            bare['lines']['extraTravel'] = r2((bare['lines'].get('extraTravel') or 0) - (a.get('extraTravel') or 0))
            bare['lines']['driver'] = r2((bare['lines'].get('driver') or 0) - (a.get('driver') or 0))
            bare['payable'] = bare['lines']['payable'] = r2((bare.get('payable') or 0) - (a.get('payable') or 0))
        if is_apart(bare, nw):
            bare = as_add_on(bare)
            bare['addOn'] = [make_addon_entry(bare)] + list(ad_o)
            bare['other'] = list(bare.get('other') or []) + [o for o in (old.get('other') or []) if o and o.get('s') == 'net']
            old = bare

    if is_apart(nw, old):
        nw = as_add_on(nw)
    elif is_apart(old, nw):
        old = as_add_on(old)

    def norm_add_on(x):
        Lx = (x or {}).get('lines') or {}
        net_oth = sum((o.get('a') or 0) for o in (x.get('other') or []) if o and o.get('s') == 'net')
        rest = r2((x.get('payable') or 0) - (Lx.get('extraTravel') or 0) - (Lx.get('driver') or 0) - net_oth)
        if abs(rest) < 0.01:
            return x
        c = copy.deepcopy(x)
        lbl = 'Ek bordro (bayram ödeneği)' if (c.get('hol') and len(c['hol']) > 0) else 'Ek bordro'
        c['other'] = [o for o in (c.get('other') or []) if o and o.get('s') == 'net'] + [{'l': lbl, 'a': rest, 's': 'net'}]
        c['notes'] = []
        return c

    def already_has(base, cand):
        return any(same_part(q, p) for q in (base.get('parts') or []) for p in (cand.get('parts') or []))

    if is_add_on(old) and is_add_on(nw):
        if already_has(old, nw):
            return copy.deepcopy(old if len(old.get('parts') or []) >= len(nw.get('parts') or []) else nw)
        old = norm_add_on(old)
        nw = norm_add_on(nw)
        out = copy.deepcopy(old)
        out['addOn'] = list(old.get('addOn') or [make_addon_entry(old)]) + list(nw.get('addOn') or [make_addon_entry(nw)])
        for k in ('extraTravel', 'driver', 'gross', 'lbT', 'lbB'):
            out['lines'][k] = r2(((old.get('lines') or {}).get(k) or 0) + ((nw.get('lines') or {}).get(k) or 0))
        out['payable'] = out['lines']['payable'] = r2((old.get('payable') or 0) + (nw.get('payable') or 0))
        out['other'] = list(old.get('other') or []) + list(nw.get('other') or [])
        out['parts'] = parts
        out['num'] = max(old.get('num') or 0, nw.get('num') or 0)
        out['notes'] = list(dict.fromkeys((old.get('notes') or []) + (nw.get('notes') or [])))
        return out

    if is_add_on(old) and wages(nw) > 0:
        old = norm_add_on(old)
        base = copy.deepcopy(nw)
        adds0 = old.get('addOn') or [make_addon_entry(old)]
        base['addOn'] = adds0
        base['parts'] = parts
        base['other'] = (nw.get('other') or []) + (old.get('other') or [])
        for a in adds0:
            base['lines']['extraTravel'] = r2((base['lines'].get('extraTravel') or 0) + (a.get('extraTravel') or 0))
            base['lines']['driver'] = r2((base['lines'].get('driver') or 0) + (a.get('driver') or 0))
            base['payable'] = base['lines']['payable'] = r2((base.get('payable') or 0) + (a.get('payable') or 0))
        base['notes'] = list(dict.fromkeys((old.get('notes') or []) + (nw.get('notes') or [])))
        return base

    if is_add_on(nw) and wages(old) > 0 and not already_has(old, nw):
        nw = norm_add_on(nw)
        out = copy.deepcopy(old)
        for k in ('extraTravel', 'driver'):
            out['lines'][k] = r2((out['lines'].get(k) or 0) + ((nw.get('lines') or {}).get(k) or 0))
        out['payable'] = out['lines']['payable'] = r2((old.get('payable') or 0) + (nw.get('payable') or 0))
        out['other'] = (old.get('other') or []) + (nw.get('other') or [])
        out['corr'] = (old.get('corr') or []) + (nw.get('corr') or [])
        out['addOn'] = (old.get('addOn') or []) + [make_addon_entry(nw)]
        out['parts'] = parts
    elif is_add_on(nw) and wages(old) > 0 and already_has(old, nw):
        out = copy.deepcopy(old)
        out['parts'] = parts
    else:
        main = nw if (nw.get('num') or 0) >= (old.get('num') or 0) else old
        out = copy.deepcopy(main)
        out['parts'] = parts
        main_addons = main.get('addOn') or []

        def in_main(a):
            return any((q.get('num') or 0) == (a.get('num') or 0) and abs((q.get('payable') or 0) - (a.get('payable') or 0)) < 0.01 for q in main_addons)

        adds = [a for a in (old.get('addOn') or []) if ((a.get('num') or 0) == 0 or (a.get('num') or 0) > (out.get('num') or 0)) and not in_main(a)]
        if adds:
            out['addOn'] = list(main_addons) + adds
            for a in adds:
                out['lines']['extraTravel'] = r2((out['lines'].get('extraTravel') or 0) + (a.get('extraTravel') or 0))
                out['lines']['driver'] = r2((out['lines'].get('driver') or 0) + (a.get('driver') or 0))
                out['payable'] = out['lines']['payable'] = r2((out.get('payable') or 0) + (a.get('payable') or 0))

    keep = [x for x in (old.get('notes') or []) if not re.match(r'^Bu hafta \d+ ayrı bordro', x)]
    auto_n = slip_auto_notes(out)
    out['notes'] = list(dict.fromkeys(keep + [x for x in auto_n if x not in keep]))
    return out


def slip_dates(x: dict) -> list:
    """Bordro parçalarının yatış günleri, eskiden yeniye (index.html slipDates)."""
    if not x:
        return []
    ds = [x.get('date')] + [(q or {}).get('date') for q in (x.get('parts') or [])]
    return sorted(d for d in ds if isinstance(d, str) and re.match(r'^\d{4}-\d\d-\d\d$', d))


def _slip_pre(x: dict, y: str):
    d = slip_dates(x)
    if not x or not x.get('lines') or not d or d[0][:4] != y:
        return None
    if d[-1][:4] == y:
        return x
    pre = x.get('pre')
    return pre if pre and pre.get('lines') else None


def merge_slip(old: dict, nw: dict) -> dict:
    """v194: haftanın parası iki takvim yılında yattıysa ilk yılda yatan hali 'pre' alanında saklanır (vergi yılı yatış gününe göredir)."""
    out = _merge_slip1(old, nw)
    if not old or not out or not out.get('lines'):
        return out
    d = slip_dates(out)
    p = None
    if d and d[-1][:4] != d[0][:4]:
        a, b = _slip_pre(old, d[0][:4]), _slip_pre(nw, d[0][:4])
        p = _merge_slip1(a, b) if a and b else (a or b)
    if not p and not out.get('pre'):
        return out
    out = dict(out)
    out.pop('pre', None)
    if p:
        p = copy.deepcopy(p)
        for k in ('pre', 'notes', 'u'):
            p.pop(k, None)
        out['pre'] = p
    return out


def _merge_slip1(old: dict, nw: dict) -> dict:
    out = _merge_slip0(old, nw)
    if not old or old.get('source') == 'elle' or not old.get('parts'):
        return out
    old_hol = old.get('hol') or []
    nw_hol = nw.get('hol') or []
    if not old_hol and not nw_hol:
        return out

    def hkey(q):
        return f"{q.get('l')}|{q.get('pct')}|{(q.get('h') or 0):.3f}|{q.get('a')}"

    have = set()
    un = []
    miss = []
    for q in (out.get('hol') or []):
        k = hkey(q)
        if k not in have:
            have.add(k)
            un.append(q)
    for q in list(old_hol) + list(nw_hol):
        k = hkey(q)
        if k not in have:
            have.add(k)
            un.append(q)
            miss.append(q)

    addon_nums = {a.get('num') or 0 for a in (out.get('addOn') or [])}
    out_num = out.get('num') or 0
    fix = [q for q in miss if (q.get('n') or 0) > 0 and (q.get('n') or 0) < out_num and (q.get('n') or 0) not in addon_nums]
    if fix:
        hol_fix_hours(out['hours'], out['lines'], out.get('rate') or 1.0, fix)
    out['hol'] = un
    return out


def ytd_take(store: dict, r: dict) -> None:
    """index.html ytdTake ile ayni kural (v156): bordrodaki yil toplami, bordronun KENDI tarihindeki yila aittir.
    Ocakta odenen ayri bayram bordrosu hafta 52'ye yazilir ama yeni yilin toplamini tasir; eski yili ezmez."""
    cum = r.get('cum') or {}
    if 'gross' not in cum and 'tax' not in cum:
        return
    slip, ws = r['slip'], r['ws']
    day = lambda iso, n: (datetime.date.fromisoformat(iso) + datetime.timedelta(days=n)).isoformat()
    at = slip.get('date') if re.match(r'^\d{4}-\d\d-\d\d$', slip.get('date') or '') else day(ws, 10)
    yr, num = at[:4], int(slip.get('num') or 0)
    as_of = max(week_start(day(at, -9)), ws)

    def year_of(o):
        if not o or not o.get('asOf'):
            return ''
        if o.get('y'):
            return o['y']
        x = (store.get('slips') or {}).get(o['asOf']) or {}
        return (x.get('date') or day(o['asOf'], 10))[:4]

    def put(o, same):
        if o and o.get('asOf'):
            newer = ((at, num) >= (o['at'], int(o.get('num') or 0))) if o.get('at') else ws >= o['asOf']
            if not newer:
                if same and ws > o['asOf']:
                    o['asOf'] = ws
                return o
        base = o if (same and o) else {}
        out = {k: cum.get(k, base.get(k, 0) or 0) for k in ('gross', 'tax', 'ins')}
        out.update(asOf=max(as_of, base.get('asOf') or ''), y=yr, at=at, num=num,
                   vacBal=cum.get('vacBal', (o or {}).get('vacBal') or (store.get('ytd') or {}).get('vacBal') or 0))
        for k in ('lbW', 'ak'):
            if k in cum:
                out[k] = cum[k]
            elif k in base:
                out[k] = base[k]
        return out

    ytd = store.get('ytd') if isinstance(store.get('ytd'), dict) else {}
    by = store['ytdByYear'] = store.get('ytdByYear') if isinstance(store.get('ytdByYear'), dict) else {}
    same = year_of(ytd) == yr
    by[yr] = put(by.get(yr) or (dict(ytd) if same else None), True)
    store['ytd'] = put(ytd, same)


def parse_slip_pages(pages_lines: list):
    p1, p2 = slip_pages(pages_lines)
    maybe, pos = [], {}
    txt = '\n'.join(p1)
    warn = []

    m = re.search(r'Periode:\s*(\d\d)-(\d\d)-(\d{4})\s*t/m', txt)
    if not m:
        m = re.search(r'Periode:\s*(\d\d)-(\d\d)-(\d{4})', txt)
    if not m:
        alt_wk = re.search(r'Tijdvak:\s*Week\s*(\d+)\s*\((\d{4})\)', txt, re.I)
        if alt_wk:
            wn, yr = int(alt_wk.group(1)), int(alt_wk.group(2))
            approx = datetime.date(yr, 1, 1) + datetime.timedelta(days=(wn - 1) * 7)
            ws = week_start(approx.isoformat())
        else:
            return None, "Bordro dönemi bulunamadı."
    else:
        ws = week_start(f"{m.group(3)}-{m.group(2)}-{m.group(1)}")

    wk = re.search(r'Tijdvak:\s*Week\s*(\d+)', txt)
    nm = re.search(r'Nummer loonspecificatie\s*:\s*(\d+)', txt)
    dt = re.search(r'Datum verloning\s*:\s*(\d\d)-(\d\d)-(\d{4})', txt)

    ti = next((i for i, l in enumerate(p1) if re.match(r'^Omschrijving\b', l)), -1)
    if ti < 0:
        return None, "Bordro tablosu (Omschrijving) bulunamadı."

    rate = None
    for l in p1[:ti]:
        r_m = re.match(r'^Loon\s+.+?\s+-?\d+(?::\d\d|,\d\d)(?:\s+(?:[^\d\s%]+\s+)?[\d.,]+\s*%)?\s+(\d+,\d\d)\s', l)
        if r_m and rate is None:
            rate = float(r_m.group(1).replace(',', '.'))

    L = {}
    corr = []
    other = []
    sec = 'bruto'

    for l in p1[ti + 1:]:
        if re.match(r'^[-=]{5}', l):
            continue
        hit = False
        for k, pat in SLIP_ROWS:
            if pat.search(l):
                if k == 'housingGross' and sec == 'net':
                    k = 'housingNet'
                hit = True
                if k == 'gross':
                    sec = 'ded'
                elif k == 'netLoon':
                    sec = 'net'
                elif k == 'payable':
                    sec = 'end'

                if k == 'extraTravel' and k in L:
                    ns2 = slip_nums(l)
                    if ns2:
                        L[k] = r2(L[k] + ns2[-1])
                elif k not in L:
                    ns = slip_nums(l)
                    if k in SLIP_NEG:
                        neg = [x for x in ns if x < 0]
                        L[k] = abs(neg[-1]) if neg else 0.0
                        if not neg and ns and ns[-1] > 0:
                            pos[k] = ns[-1]
                    else:
                        L[k] = ns[-1] if ns else 0.0
                break
        if not hit:
            c = re.match(r'^(Correctie WAS|Verrekening WAS)\s+(.+?)\s+[-\d]', l)
            if c and slip_safe(c.group(2)):
                cn = slip_nums(l)
                corr.append(f"{c.group(1)} {slip_clean(c.group(2))} {cn[-1] if cn else ''}".strip())
            elif sec != 'end':
                on = slip_nums(l)
                lb = re.match(r'^((?:[12]e\s+)?[A-Za-zÀ-ÿ][^\d€]*(?:\d+(?:[.,]\d+)?%\s*)?)\s+(?:-?\d|€)', l)
                if on and lb and (PAY_LB.match(lb.group(1)) or not SUM_LB.match(lb.group(1))) and slip_safe(lb.group(1)):
                    other.append({'l': slip_clean(lb.group(1))[:48], 'a': on[-1], 's': sec})
                elif on and slip_safe(l):
                    lb2 = re.search(r'([A-Za-zÀ-ÿ][^\d€]{2,})', l)
                    if lb2 and not re.match(r'^(Totaal|Subtotaal|Omschrijving|Loon voor loonbelasting)\b', l, re.I):
                        maybe.append({'l': re.sub(r'[\s-]+$', '', slip_clean(lb2.group(1)))[:48], 'a': on[-1], 's': sec})

    if not (L.get('driver') or 0) > 0:
        drv_re = re.compile(r'(Chauffeurs-?(?:vergoeding|toeslag)|Bestuurders-?(?:vergoeding|toeslag)|Rij-?(?:vergoeding|toeslag)|Auto-?(?:vergoeding|toeslag)|Meerij-?(?:vergoeding|toeslag)|Wagenvergoeding)[^\d-]*?(?:\s7\s|\s)([\s\S]*)$', re.I)
        for l in list(p1[ti + 1:]) + list(p1[:ti]):
            dm = drv_re.search(l)
            if dm:
                ns = slip_nums(dm.group(0))
                if ns and ns[-1] > 0:
                    L['driver'] = ns[-1]
                    break

    if 'payable' not in L:
        return None, "Netto te betalen satırı bulunamadı."
    if not corr:
        slip_prove(L, other, maybe, pos)

    for k in ALL_LINE_KEYS:
        if k not in L:
            L[k] = 0.0

    r_ = rate or 14.99
    min60 = lambda h: round(h * 60) / 60
    hours = {
        'norm': min60((L['wN'] + L['leer']) / r_),
        'irr': min60(L['wI'] / (1.5 * r_)),
        'over': min60(L['wO'] / (1.85 * r_)),
        'vac': min60(L['vacPay'] / r_)
    }

    cum = {}
    vac_acc = None
    paid_now = None
    to_h = lambda s: (-1 if s.startswith('-') else 1) * (int(s.lstrip('-').split(':')[0]) + int(s.split(':')[1]) / 60.0)

    for l in p2:
        if re.match(r'^52 - Uitzendbedrijven', l):
            a = slip_nums(l)
            if a:
                cum['gross'] = a[0]
        elif re.match(r'^52 - \d', l):
            b = slip_nums(l)
            if len(b) >= 2:
                cum['lbW'], cum['tax'] = b[0], b[1]
        elif re.match(r'^Inhouding verzekeringen Z&Z', l):
            c = slip_nums(l)
            if c:
                cum['ins'] = c[0]
        elif re.match(r'^Vakantiedagen\b', l):
            hh = [to_h(x) for x in re.findall(r'-?\d+:\d\d', l)]
            if len(hh) >= 5:
                vac_acc = hh[-4]
            elif len(hh) == 4 and hh[1] > 0 and abs(hh[0] + hh[1] - hh[2]) < 0.02:
                vac_acc = hh[1]
            elif len(hh) >= 1:
                vac_acc = 0.0
            if hh:
                cum['vacBal'] = hh[-1]
        ak_m = re.match(r'^(?:.*\s)?Arbeidskorting\s+([\d.]+,\d\d)(?!\d)', l)
        if ak_m and 'ak' not in cum:
            cum['ak'] = slip_nums(ak_m.group(1))[0]
        pm = re.search(r'Te betalen\s*€\s*([\d.]+,\d\d)', l)
        if pm:
            p_nums = slip_nums(pm.group(1))
            if p_nums:
                paid_now = p_nums[0]

    hol = slip_hol_lines(p1[:ti], other, ws)
    if hol:
        hol_fix_hours(hours, L, r_, hol)
    if hours['norm'] + hours['irr'] + hours['over'] == 0:
        warn.append('Saat satırları okunamadı veya bu bordroda saat yok.')

    slip_num = int(nm.group(1)) if nm else 0
    slip_date = f"{dt.group(3)}-{dt.group(2)}-{dt.group(1)}" if dt else ''
    slip = {
        'week': int(wk.group(1)) if wk else iso_week_of(ws),
        'source': 'pdf',
        'num': slip_num,
        'date': slip_date,
        'rate': r_,
        'rateFound': rate is not None,
        'hours': hours,
        'vacAccH': vac_acc,
        'lines': L,
        'payable': L['payable'],
        'corr': corr,
        'other': other,
        'parts': [{'num': slip_num, 'date': slip_date, 'paid': paid_now}]
    }
    if hol:
        for q in hol:
            q['n'] = slip_num
        slip['hol'] = hol
    if 'vacBal' in cum:
        slip['vacBal'] = round(cum['vacBal'], 4)
    slip['notes'] = slip_auto_notes(slip)

    return {
        'ws': ws,
        'week': slip['week'],
        'period_start': ws,
        'slip': slip,
        'data': slip,
        'cum': cum,
        'warn': warn
    }, None


def parse_payslip_pdf_all(pdf_path_or_bytes):
    """Returns list of parsed slip results from a PDF (handles multi-slip PDFs)."""
    reader = PdfReader(pdf_path_or_bytes)
    all_pages = []
    for pg in reader.pages:
        txt = pg.extract_text(extraction_mode='layout') or ''
        lines = [line.strip() for line in txt.split('\n') if line.strip()]
        all_pages.append(lines)

    groups = split_slip_pages(all_pages)

    results = []
    for grp in groups:
        res, err = parse_slip_pages(grp)
        if res and not err:
            results.append(res)
    return results


def parse_payslip_pdf(pdf_path_or_bytes):
    results = parse_payslip_pdf_all(pdf_path_or_bytes)
    if not results:
        return None, "Bordro okunamadı."
    # If multiple slips in one PDF, merge them in order
    first = results[0]
    for r in results[1:]:
        if r['ws'] == first['ws']:
            first['slip'] = merge_slip(first['slip'], r['slip'])
            first['data'] = first['slip']
    return first, None
