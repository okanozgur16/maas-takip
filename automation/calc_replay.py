#!/usr/bin/env python3
"""ShiftPay — hesaplama bildirimi tekrar oynatıcı (geliştirici aracı, dist'e kopyalanmaz).

Bir kullanıcının "🧮 Hesaplama / bordro farkı" bildirimiyle gelen makine paketini (`calcj`)
uygulamanın gerçek hesap motoruyla (index.html) tarayıcıda yeniden çalıştırır ve her bordrolu
hafta için "bordro − tahmin" farkını yazar. `--base eski.html` verilirse eski ve yeni kod
karşılaştırılır: herhangi bir haftada fark 5 sentten fazla BÜYÜRSE çıkış kodu 1 olur.

GİZLİLİK: Paketler kişisel maaş verisidir. Bu depo herkese açıktır — paketleri ASLA repoya koyma,
sadece geçici bir klasöre (ör. /tmp/packs) kaydet. Çıktı yalnızca fark tutarlarını yazar,
ayarları/oranları yazmaz.

Kullanım:
  python3 automation/calc_replay.py /tmp/packs/*.json [--html index.html] [--base /tmp/old.html]
Paket dosyası: KV'deki rapor kaydı (`r:<id>`, içinde "calcj" alanı) ya da doğrudan calcj JSON'u.
Gerekenler: pip install playwright ve sistemde Google Chrome/Chromium.
"""
import sys, os, json, glob, tempfile, threading, http.server, functools, socketserver, argparse, shutil

HOOK = ("window.__T = { weekResult: weekResult, getState: function(){ return state; }, "
        "parkOf: parkOf, SET: SET, autoFromSlips: autoFromSlips };\r\n")
ANCHOR = 'snapTake(); layInit(); renderAll();'

def load_pack(path):
    d = json.load(open(path, encoding='utf-8'))
    if isinstance(d, dict) and 'calcj' in d:
        d = json.loads(d['calcj']) if d['calcj'] else None
    if not d or 'settings' not in d:
        raise ValueError(path + ': calcj paketi yok')
    return d

def hooked_copy(src, dst_dir, name):
    s = open(src, encoding='utf-8', newline='').read()
    assert ANCHOR in s, 'anchor missing in ' + src
    i = s.index(ANCHOR); s = s[:i] + HOOK + s[i:]
    dst = os.path.join(dst_dir, name)
    open(dst, 'w', encoding='utf-8', newline='').write(s)
    return name

JS = """(relearn=>{const T=window.__T,st=T.getState(),out={};
if(relearn&&typeof T.autoFromSlips==='function'){try{T.autoFromSlips();}catch(e){}}
Object.keys(st.slips||{}).sort().forEach(w=>{const r=T.weekResult(w,'done'),p=r.p,e=r.est,S=T.SET(w);
 const bank=(p.bankPayable!==undefined?p.bankPayable:p.payable)-T.parkOf(p), est=(e.payable||0)+(+S.wkHomeDeduct||0)-T.parkOf(e);
 out[w]=Math.round((bank-est)*100)/100;});return out;})"""

def run(htmls, packs, chrome, relearn=False):
    from playwright.sync_api import sync_playwright
    root = tempfile.mkdtemp(prefix='replay_')
    names = {}
    for tag, h in htmls.items():
        names[tag] = hooked_copy(h, root, tag + '.html')
        lib = os.path.join(os.path.dirname(os.path.abspath(h)), 'lib')
        if os.path.isdir(lib) and not os.path.exists(os.path.join(root, 'lib')): shutil.copytree(lib, os.path.join(root, 'lib'))
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    H = functools.partial(Quiet, directory=root)
    class Q(socketserver.ThreadingTCPServer): allow_reuse_address = True
    httpd = Q(('127.0.0.1', 0), H); port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    res = {}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox']) if chrome else p.chromium.launch()
        for path, pk in packs:
            st = {'entries': pk.get('entries', []), 'slips': pk.get('slips', {}), 'settings': pk.get('settings', {}), 'ui': {}, 'updated': 1}
            for tag, nm in names.items():
                ctx = b.new_context(viewport={'width': 390, 'height': 844})
                try:
                    if pk.get('today'): ctx.clock.install(time=pk['today'] + 'T23:59:00')
                except Exception: pass
                ctx.add_init_script("if(!sessionStorage.getItem('s')){localStorage.clear();localStorage.setItem('maas-takip-v1-wzlater-ts',String(Date.now()));localStorage.setItem('maas-takip-v1-relseen','9.9');localStorage.setItem('maas-takip-v1',%s);sessionStorage.setItem('s','1')}" % json.dumps(json.dumps(st)))
                pg = ctx.new_page(); pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort())
                pg.goto('http://127.0.0.1:%d/%s' % (port, nm)); pg.wait_for_timeout(1500)
                res.setdefault(path, {})[tag] = pg.evaluate(JS, relearn)
                ctx.close()
        b.close()
    httpd.shutdown(); shutil.rmtree(root, ignore_errors=True)
    return res

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('packs', nargs='+'); ap.add_argument('--html', default=os.path.join(os.path.dirname(__file__), '..', 'index.html'))
    ap.add_argument('--base'); ap.add_argument('--relearn', action='store_true', help='autoFromSlips() modellerini yeniden calistir')
    ap.add_argument('--chrome', default='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
    a = ap.parse_args()
    files = [f for g in a.packs for f in glob.glob(g)]
    packs = [(f, load_pack(f)) for f in files]
    htmls = {'new': a.html}
    if a.base: htmls['old'] = a.base
    res = run(htmls, packs, a.chrome, a.relearn)
    worse = 0
    for f, _ in packs:
        r = res[f]; print('#', os.path.basename(f), '(hedef hafta: %s)' % dict(packs)[f].get('ws'))
        for w in sorted(r['new']):
            n = r['new'][w]
            if 'old' in r:
                o = r['old'].get(w)
                flag = ''
                if o is not None and abs(n) > abs(o) + 0.05: flag = '  ⚠ KÖTÜLEŞTİ'; worse += 1
                elif o is not None and abs(n) + 0.05 < abs(o): flag = '  ✓ iyileşti'
                print('  %s  eski fark %+8.2f  →  yeni fark %+8.2f%s' % (w, o if o is not None else float('nan'), n, flag))
            else:
                print('  %s  bordro − tahmin %+8.2f' % (w, n))
    if a.base: print('SONUÇ:', 'KÖTÜLEŞEN HAFTA VAR (%d)' % worse if worse else 'hiçbir hafta kötüleşmedi')
    sys.exit(1 if worse else 0)

if __name__ == '__main__':
    main()
