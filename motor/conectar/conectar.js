/* Conexión del WhatsApp de una agencia con el registro insertado de Meta (v5).
   El navegador solo pasa el código de un uso; el canje y el token se quedan en la función mv-wa-conectar. */
const sb = supabase.createClient('https://rgnunjngtsgqgvplawfr.supabase.co', 'sb_publishable_G6asVlNL8PHZamCS6r1_lQ_VeV-wsL3');
const $ = (id) => document.getElementById(id);
const ESTADO = { conectada: 'Conectado', falta_registro: 'Falta un paso: avísale a Alabol', vencida: 'Venció: vuelve a conectarlo', desconectada: 'Desconectado: vuelve a conectarlo' };
const HISTORIAL = { pedido: 'Esperando el historial. Deja abierta la app en el teléfono.', recibiendo: 'Recibiendo el historial', completo: 'Historial recibido', rechazado: 'El historial no se compartió en Meta' };
let ajustes = null, sesion = null, sdk = false, ocupado = false;

function aviso(html) { $('cargando').hidden = true; $('aviso').innerHTML = html; $('aviso').hidden = false; }
function msg(t, c = '') { $('msg').textContent = t; $('msg').className = c; $('msg').hidden = !t; }
function boton() { $('btn').disabled = ocupado || !sdk || !$('acepto').checked || $('nombre').value.trim().length < 3 || $('cargo').value.trim().length < 3; $('btn').textContent = ocupado ? 'Conectando…' : 'Conectar WhatsApp'; }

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
    d.append(i, e);
    const h = HISTORIAL[n.historial];
    if (n.estado === 'conectada' && (h || !n.recibiendo)) {
      const p = document.createElement('small'); p.className = 'mut'; p.style.flexBasis = '100%';
      p.textContent = n.recibiendo ? h + (n.historial === 'recibiendo' ? ` (${n.progreso}%)` : '') : 'La medición no está activa.'; d.append(p);
      if (!n.recibiendo && ajustes.listo) d.append(chico('Reintentar', () => activar(n.id, a.agencia)));
      if (['pedido', 'recibiendo', 'completo'].includes(n.historial)) d.append(chico('Borrar historial', () => borrarHistorial(a.agencia)));
    }
    return d;
  }));
  $('lista').replaceChildren(...filas); $('numeros').hidden = !filas.length;
  const con = data.filter((a) => a.numeros.some((n) => n.recibiendo));
  const partes = await Promise.all(con.flatMap((a) => [[a, false], ...(a.numeros.some((n) => ['recibiendo', 'completo'].includes(n.historial)) ? [[a, true]] : [])])
    .map(async ([a, hist]) => medida(a.agencia, hist, await sb.rpc('mv_wa_resumen', { p_agencia: a.agencia, p_historial: hist, p_dias: 30 }), data.length > 1)));
  $('medidas').replaceChildren(...partes); $('atencion').hidden = !partes.length;
  return data;
}

function nodo(tag, texto, clase) { const e = document.createElement(tag); e.textContent = texto; if (clase) e.className = clase; return e; }
function chico(texto, hacer) {
  const b = nodo('button', texto, 'chico'); b.type = 'button';
  b.onclick = async () => { b.disabled = true; try { await hacer(); } catch (e) { b.disabled = false; msg(e.message || 'No se pudo completar. Inténtalo de nuevo.', 'bad'); } };
  return b;
}
function tiempo(min) { return min == null ? 'Sin datos' : min < 60 ? Math.round(min) + ' min' : min < 1440 ? (min / 60).toFixed(1) + ' h' : (min / 1440).toFixed(1) + ' días'; }

function medida(agencia, hist, { data, error }, varias) {
  const s = document.createElement('div');
  s.append(nodo('h3', (hist ? 'Historial de 180 días' : 'Últimos 30 días') + (varias ? ' · ' + agencia : '')));
  if (error) { s.append(nodo('p', 'No se pudo cargar esta medición. Recarga la página.', 'mut')); return s; }
  if (!data.conversaciones) { s.append(nodo('p', 'Todavía no hay conversaciones.', 'mut')); return s; }
  const c = document.createElement('div'); c.className = 'cifras';
  [[data.conversaciones, 'clientes escribieron'], [data.sin_contestar, 'nunca recibieron respuesta'], [tiempo(data.mediana_min), 'tarda la respuesta típica'], [(data.en_10_min ?? 0) + '%', 'respondido en 10 min o menos']]
    .forEach(([v, t]) => { const d = document.createElement('div'); d.append(nodo('b', String(v)), nodo('span', t)); c.append(d); });
  s.append(c);
  if (data.pendientes.length) {
    const d = document.createElement('details'); d.append(nodo('summary', `${data.en_espera} con el último mensaje del cliente`));
    data.pendientes.forEach((p) => {
      const f = nodo('div', '', 'num');
      f.append(nodo('span', '+' + p.telefono + (p.nunca ? ' · sin respuesta' : '')), nodo('span', new Date(p.desde).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }), 'mut'),
        chico('No es cliente', async () => { const r = await sb.rpc('mv_wa_excluir', { p_agencia: agencia, p_telefono: p.telefono }); if (r.error) throw new Error('No se pudo excluir. Inténtalo de nuevo.'); await pintar(); }));
      d.append(f);
    });
    s.append(d);
  }
  return s;
}

async function activar(id, agencia) {
  const r = await funcion({ accion: 'activar', agencia, conexion: id });
  await pintar();
  if (r.historial === 'fallo') {
    msg('La medición ya está activa, pero Meta no entregó el historial. Solo se puede pedir durante las primeras 24 horas. ', 'bad');
    $('msg').append(chico('Reintentar', () => activar(id, agencia)));
  }
}
let confirmar = 0;
async function borrarHistorial(agencia) {
  /* Dos toques en vez de un cuadro del navegador. */
  if (Date.now() - confirmar > 8000) { confirmar = Date.now(); msg('Se borrará el historial y no se podrá volver a pedir. Presiona otra vez para confirmar.', 'bad'); await pintar(); return; }
  confirmar = 0;
  const { error } = await sb.rpc('mv_wa_revocar_historial', { p_agencia: agencia });
  if (error) throw new Error('No se pudo borrar el historial. Inténtalo de nuevo.');
  msg('Historial borrado.', 'ok'); await pintar();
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
    const r = await funcion({ accion: 'conectar', agencia, code, ...ids, acepto: $('acepto').checked, historial: $('historial').checked, nombre: $('nombre').value.trim(), cargo: $('cargo').value.trim() });
    msg(r.estado === 'conectada' ? `Listo. ${r.telefono || 'El número'} quedó conectado a ${agencia}.` : `${r.telefono || 'El número'} quedó guardado, pero falta un paso. Avísale a Alabol para terminarlo.`, r.estado === 'conectada' ? 'ok' : '');
    if (r.estado === 'conectada') await activar(r.id, agencia); else await pintar();
  } catch (e) { msg(e.message, 'bad'); await pintar().catch(() => {}); }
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
    $('acepto').onchange = $('nombre').oninput = $('cargo').oninput = boton; $('btn').onclick = conectar;
    cargarMeta();
    /* Meta no nos avisa aquí cuando una agencia se desconecta desde su teléfono: se le pregunta al abrir la página. */
    if (ags.some((a) => a.numeros.length)) funcion({ accion: 'revisar' }).then((r) => r.revisadas && !ocupado && pintar()).catch(() => {});
  } catch (e) { aviso('No se pudo cargar la página. Revisa tu internet y recarga.'); }
})();
