/* Conexión del WhatsApp de una agencia con el registro insertado de Meta (v5).
   El navegador solo pasa el código de un uso; el canje y el token se quedan en la función mv-wa-conectar. */
const sb = supabase.createClient('https://rgnunjngtsgqgvplawfr.supabase.co', 'sb_publishable_G6asVlNL8PHZamCS6r1_lQ_VeV-wsL3');
const $ = (id) => document.getElementById(id);
const ESTADO = { conectada: 'Conectado', falta_registro: 'Falta un paso: avísale a Alabol', vencida: 'Venció: vuelve a conectarlo', desconectada: 'Desconectado' };
let ajustes = null, sesion = null, sdk = false, ocupado = false;

function aviso(html) { $('cargando').hidden = true; $('aviso').innerHTML = html; $('aviso').hidden = false; }
function msg(t, c = '') { $('msg').textContent = t; $('msg').className = c; $('msg').hidden = !t; }
function boton() { $('btn').disabled = ocupado || !sdk || !$('acepto').checked; $('btn').textContent = ocupado ? 'Conectando…' : 'Conectar WhatsApp'; }

async function funcion(body) {
  const { data, error } = await sb.functions.invoke('mv-wa-conectar', { body });
  if (!error) return data;
  let t = ''; try { t = (await error.context.json()).error; } catch (e) { /* sin detalle */ }
  throw new Error(t || 'No se pudo conectar con Alabol. Revisa tu internet e inténtalo de nuevo.');
}

async function pintar() {
  const { data, error } = await sb.rpc('mv_wa_estado');
  if (error) throw error;
  const elegida = $('ag').value;
  $('ag').replaceChildren(...data.map((a) => new Option(a.agencia, a.agencia)));
  if (elegida) $('ag').value = elegida;
  const filas = data.flatMap((a) => a.numeros.map((n) => {
    const d = document.createElement('div'), i = document.createElement('span'), e = document.createElement('span');
    d.className = 'num'; e.className = 'e-' + n.estado;
    i.textContent = [n.telefono, n.nombre, data.length > 1 ? a.agencia : ''].filter(Boolean).join(' · ');
    e.textContent = ESTADO[n.estado] || n.estado;
    d.append(i, e); return d;
  }));
  $('lista').replaceChildren(...filas); $('numeros').hidden = !filas.length;
  return data;
}

/* Meta manda los identificadores por postMessage. El servidor los comprueba antes de guardarlos. */
window.addEventListener('message', (ev) => {
  let host; try { const u = new URL(ev.origin); if (u.protocol !== 'https:') return; host = u.hostname; } catch (e) { return; }
  if (host !== 'facebook.com' && !host.endsWith('.facebook.com')) return;
  let m; try { m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (e) { return; }
  if (!m || m.type !== 'WA_EMBEDDED_SIGNUP') return;
  const d = m.data || {};
  if (String(m.event).startsWith('FINISH')) sesion = { waba_id: (d.messaging_account_ids || [])[0] || d.waba_id, phone_number_id: d.phone_number_id, business_id: d.business_id };
  else sesion = { error: d.error_message ? 'Meta avisó: ' + d.error_message : '' };
});

async function terminar(code, agencia) {
  try {
    /* El código dura 30 segundos: se espera poco a los identificadores y, si no llegan, el servidor los deduce. */
    for (let i = 0; i < 20 && !sesion; i++) await new Promise((r) => setTimeout(r, 100));
    const { error, ...ids } = sesion || {};
    const r = await funcion({ accion: 'conectar', agencia, code, ...ids });
    msg(r.estado === 'conectada' ? `Listo. ${r.telefono || 'El número'} quedó conectado a ${agencia}.` : `${r.telefono || 'El número'} quedó guardado, pero falta un paso. Avísale a Alabol para terminarlo.`, r.estado === 'conectada' ? 'ok' : '');
    await pintar().catch(() => {});
  } catch (e) { msg(e.message, 'bad'); }
  ocupado = false; boton();
}

function conectar() {
  const agencia = $('ag').value; sesion = null; ocupado = true; boton(); msg('Sigue los pasos en la ventana de Facebook.');
  window.FB.login((r) => {
    const code = r && r.authResponse && r.authResponse.code;
    if (code) { msg('Guardando la conexión…'); terminar(code, agencia); return; }
    ocupado = false; boton(); msg((sesion && sesion.error) || 'No se terminó la conexión. Puedes intentarlo otra vez.', 'bad');
  }, { config_id: ajustes.config_id, response_type: 'code', override_default_response_type: true, extras: { setup: {}, version: 'v5' } });
}

function cargarMeta() {
  window.fbAsyncInit = () => { window.FB.init({ appId: ajustes.app_id, autoLogAppEvents: false, xfbml: false, version: 'v26.0' }); sdk = true; boton(); };
  const s = document.createElement('script');
  s.src = 'https://connect.facebook.net/es_LA/sdk.js'; s.async = true; s.crossOrigin = 'anonymous';
  s.onerror = () => msg('No se pudo cargar Facebook. Desactiva el bloqueador de anuncios y recarga la página.', 'bad');
  document.head.append(s);
}

(async () => {
  try {
    const { data } = await sb.auth.getSession();
    if (!data.session) return aviso('Entra primero a <a href="../admin/">tu portal</a> y vuelve a esta página.');
    ajustes = await funcion({ accion: 'ajustes' });
    const ags = await pintar();
    if (!ags.length) return aviso('Solo la gerencia de la agencia puede conectar su WhatsApp. Pídele que entre a esta página.');
    if (!ajustes.listo) return aviso('La conexión todavía no está activada. Alabol te avisa cuando puedas conectar tu número.');
    $('cargando').hidden = true; $('listo').hidden = false;
    $('acepto').onchange = boton; $('btn').onclick = conectar;
    cargarMeta();
  } catch (e) { aviso('No se pudo cargar la página. Revisa tu internet y recarga.'); }
})();
