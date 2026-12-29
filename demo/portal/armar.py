#!/usr/bin/env python3
"""Genera demo/portal/index.html a partir del panel real (motor/admin) y datos.js.
Uso: python3 armar.py [salida] [enlace_a_la_historia]"""
import base64, pathlib, re, sys
aqui = pathlib.Path(__file__).resolve().parent
raiz = aqui.parent.parent
s = (raiz / 'motor/admin/index.html').read_text()
historia = sys.argv[2] if len(sys.argv) > 2 else '../'
def cambia(viejo, nuevo):
    global s
    assert viejo in s, 'cambió el panel: ' + viejo[:60]
    s = s.replace(viejo, nuevo)
en_linea = lambda p: '<script>\n' + p.read_text() + '\n</script>'
cambia('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>', en_linea(aqui / 'datos.js'))
cambia('<script src="modulos.js?v=1"></script>', en_linea(raiz / 'motor/admin/modulos.js'))
s, n = re.subn(r"const SB_URL = .*\nconst SB_KEY = .*\nconst sb = supabase\.createClient\(.*\n", "const sb = window.supabase.createClient();\n", s)
assert n == 1 and 'sb_publishable' not in s and '.supabase.co' not in s
logo = 'data:image/png;base64,' + base64.b64encode((aqui / 'logo.png').read_bytes()).decode()
cambia('src="../../logo-circular.png"', 'src="' + logo + '"')
cambia('<title>Motor de ventas · Panel de control</title>', '<title>Alabol · Portal de muestra del Motor</title>')
barra = '''<div class="demobar"><b>Portal de muestra</b><span>Nombres y datos de ejemplo</span><span class="sp"></span>
<button type="button" data-rol="gerente">Ver como gerente</button><button type="button" data-rol="asesor">Ver como asesor</button>
<button type="button" id="dSim">Celular del cliente</button><button type="button" id="dTour">Recorrido</button><button type="button" id="dReset">Reiniciar</button>
<a href="%s">Historia guiada</a>
<a class="cta" target="_blank" rel="noopener" href="https://wa.me/525568667571?text=Hola%%2C%%20vi%%20el%%20portal%%20de%%20muestra%%20del%%20Motor%%20de%%20ventas%%20y%%20lo%%20quiero%%20en%%20mi%%20agencia.">Lo quiero en mi agencia</a></div>''' % historia
estilo = '''<style>
.demobar{position:fixed;left:0;right:0;bottom:0;z-index:80;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:8px 12px calc(8px + env(safe-area-inset-bottom));background:var(--drw);border-top:1px solid var(--bc);font-size:12px}
.demobar .sp{flex:1}.demobar span{color:var(--mut)}
.demobar button,.demobar a{font:600 12px var(--f-t);border:1px solid var(--bc);border-radius:999px;padding:6px 12px;background:transparent;color:var(--ink);text-decoration:none;cursor:pointer}
.demobar button.on{border-color:var(--amb);color:var(--amb)}.demobar a.cta{background:#d4af37;border-color:#d4af37;color:#0a1f1a}
#vApp{padding-bottom:64px}#btnOut2,#btnRefresh,#rCsv,#rPdf{display:none}
#dMenu{display:none}
@media(max-width:820px){#vApp{padding-bottom:0}#dMenu{display:inline-flex}.demobar{display:none;top:62px;bottom:auto;left:8px;right:8px;border:1px solid var(--bc);border-radius:16px;padding:10px}.demobar.abierta{display:flex}.demobar .sp{display:none}}
</style>'''
estilo = estilo.replace('</style>', (aqui / 'guia.css').read_text() + '</style>')
cambia('</head>', estilo + '\n</head>')
ajustes = '''<script>
/* En la vista de muestra no hay ventanas de confirmación ni se abre WhatsApp de clientes ficticios. */
window.confirm = () => true; window.prompt = () => '';
document.addEventListener('click', (e) => { const a = e.target.closest('a[href*="wa.me"]'); if (a && !a.closest('.demobar')) { e.preventDefault(); toast('En tu portal, este botón abre el WhatsApp del cliente.'); } }, true);
document.querySelectorAll('.demobar [data-rol]').forEach(b => { b.classList.toggle('on', b.dataset.rol === window.DEMO_ROL); b.onclick = () => { location.hash = b.dataset.rol; location.reload(); }; });
$('btnTema').insertAdjacentHTML('beforebegin', '<button type="button" class="btn" id="dMenu" aria-expanded="false">Demo</button>');
const barraDemo = document.querySelector('.demobar');
$('dMenu').onclick = () => $('dMenu').setAttribute('aria-expanded', String(barraDemo.classList.toggle('abierta')));
barraDemo.addEventListener('click', (e) => { if (e.target.closest('button,a')) barraDemo.classList.remove('abierta'); });
//GUIA
boot();
</script>'''
ajustes = ajustes.replace('//GUIA', (aqui / 'guia.js').read_text() + (aqui / 'registro.js').read_text())
cambia('\nboot();\n</script>', '\n</script>\n' + barra + '\n' + ajustes)
pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else aqui / 'index.html').write_text(s)
