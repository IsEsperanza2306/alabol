/* Chat del asesor. Los datos llegan de window.API (datos.js en el sitio; ejemplo.js en la vista previa). */
(() => {
const API = window.API, $ = (id) => document.getElementById(id), app = $('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ETAPAS = { contactado: 'Contactado', prueba: 'Prueba de manejo', cotizacion: 'Cotización', apartado: 'Apartado', vendido: 'Vendido', perdido: 'Perdido' };
const ZONA = 'America/Mexico_City';
const TIPOS = { "[image]": "📷 Foto (todavía no se ve aquí)", "[audio]": "🎤 Audio (todavía no se escucha aquí)", "[video]": "🎬 Video", "[document]": "📄 Documento", "[sticker]": "Sticker" };
const hora = (d) => new Date(d).toLocaleTimeString('es-MX', { timeZone: ZONA, hour: 'numeric', minute: '2-digit' });
const dia = (d) => {
  const f = (x) => new Date(x).toLocaleDateString('es-MX', { timeZone: ZONA, day: 'numeric', month: 'long' });
  return f(d) === f(Date.now()) ? 'Hoy' : f(d) === f(Date.now() - 864e5) ? 'Ayer' : f(d);
};
const lapso = (s) => s < 90 ? '1 min' : s < 5400 ? Math.round(s / 60) + ' min' : s < 172800 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' días';
const color = (s) => s <= 900 ? 'ok' : s <= 1800 ? 'warn' : 'bad';
const ini = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const primero = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const guardar = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} };
const leer = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };

let reloj = null, vista = 0;
function toast(t) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(e._t); e._t = setTimeout(() => e.hidden = true, 3500); }
const parar = () => { clearInterval(reloj); reloj = null; $('hoja').hidden = true; return ++vista; };
const cada = (fn) => { reloj = setInterval(() => { if (!document.hidden) fn(); }, API.intervalo || 6000); };

/* ---------- entrada ---------- */
function login(mensaje) {
  parar();
  app.innerHTML = `<form id="login"><img src="../logo-circular.png" alt="Alabol"><h2>Alabol Chat</h2><p class="cerrado">Solo entras una vez en este celular.</p>
    <input id="u" placeholder="usuario o correo" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required>
    <input id="p" type="password" placeholder="PIN o contraseña" autocomplete="current-password" required>
    <button class="pri">Entrar</button><button type="button" class="sec" id="g">Entrar con Google</button><p class="cerrado" id="lm">${esc(mensaje || '')}</p></form>`;
  $('login').onsubmit = async (e) => {
    e.preventDefault(); const r = await API.entrar($('u').value.trim(), $('p').value);
    if (r) $('lm').textContent = r; else ruta();
  };
  $('g').onclick = async () => { const r = await API.google(); if (r) $('lm').textContent = r; };
}

/* ---------- lista ---------- */
async function lista() {
  const v = parar();
  app.innerHTML = `<header><div class="av">${esc(ini(API.yo.nombre))}</div><div class="dos"><b>Mis clientes</b><span>${esc(API.yo.nombre)}</span></div><button class="pill" id="salir">Salir</button></header><main id="m"><div class="vacio">Cargando…</div></main>`;
  $('salir').onclick = async () => { await API.salir(); login(); };
  const pintar = async () => {
    const { data, error } = await API.lista();
    if (v !== vista) return;
    if (error) { $('m').innerHTML = `<div class="vacio">No se pudo leer: ${esc(error)}</div>`; return; }
    const orden = [...data].sort((a, b) => (b.espera_desde ? 1 : 0) - (a.espera_desde ? 1 : 0) || (a.espera_desde ? new Date(a.espera_desde) - new Date(b.espera_desde) : new Date(b.ult_at) - new Date(a.ult_at)));
    $('m').innerHTML = orden.map(c => `<button class="fila" data-id="${esc(c.lead_id)}"><div class="av">${esc(ini(c.nombre || c.folio))}</div><div class="dos"><b>${esc(c.nombre || c.folio)}</b><span class="sub">${esc(TIPOS[c.ult_texto] || c.ult_texto)}</span></div>
      ${c.espera_desde ? `<div class="der ${color(c.espera_seg)}">Espera<br>${lapso(c.espera_seg)}</div>` : `<div class="der">${esc(dia(c.ult_at))}</div>`}</button>`).join('') || '<div class="vacio">Todavía no tienes clientes. Te llegará un WhatsApp cuando te asignen uno.</div>';
    $('m').querySelectorAll('[data-id]').forEach(b => b.onclick = () => ir(b.dataset.id));
  };
  await pintar(); if (v === vista) cada(pintar);
}

/* ---------- conversación ---------- */
async function chat(id) {
  const v = parar();
  app.innerHTML = `<header><button id="atras" aria-label="Mis clientes" style="font-size:28px">‹</button><button class="quien" id="quien"><span class="av" id="av">…</span><span class="dos"><b id="nom">Cargando…</b><span id="sub"></span></span></button><button class="pill" id="datos">Ficha</button></header>
    <div class="aviso" id="aviso" hidden></div><main id="m"><div id="msgs"></div></main><footer id="pie"></footer>`;
  $('atras').onclick = () => ir('');
  const c = await API.cliente(id);
  if (v !== vista) return;
  if (c.error) { $('msgs').innerHTML = `<div class="vacio">Este cliente no está asignado a tu cuenta.</div>`; $('nom').textContent = 'Sin acceso'; $('datos').hidden = true; return; }
  const l = c.data;
  $('av').textContent = ini(l.nombre || l.folio); $('nom').textContent = l.nombre || l.folio; $('sub').textContent = [l.modelo, l.pago].filter(Boolean).join(' · ') || 'Sin modelo todavía';
  $('quien').onclick = $('datos').onclick = () => ficha(l);
  let firma = '', modo = '', enviando = false;

  const pie = async (d) => {
    const nuevo = d.puede_responder ? 'si' : 'no'; if (nuevo === modo) return; modo = nuevo;
    if (d.puede_responder) {
      const cli = primero(l.nombre), yo = primero(API.yo.nombre);
      const R = [['Saludar', `Hola${cli ? ' ' + cli : ''}, ${API.yo.admin ? 'te escribimos de Alabol' : 'soy ' + yo}. Ya vi tu solicitud${l.modelo ? ' del ' + l.modelo : ''} y te ayudo con lo que necesites.`],
        ['Agendar prueba', '¿Qué día y a qué hora te queda bien venir a manejarlo?'],
        ['Contado o crédito', '¿Lo piensas de contado o a crédito? Si es a crédito, ¿con cuánto de enganche cuentas?'],
        ['Auto a cuenta', '¿Tienes un auto para dejar a cuenta? Mándame marca, modelo, año, kilómetros y unas fotos.'],
        ['Cotización', 'Te preparo la cotización y te la mando por aquí.']];
      $('pie').innerHTML = `<div id="rapidas">${R.map((r, i) => `<button type="button" data-r="${i}">${r[0]}</button>`).join('')}</div>
        <form id="f"><textarea id="txt" rows="1" maxlength="1000" placeholder="Mensaje" aria-label="Mensaje"></textarea>
        <button id="enviar" aria-label="Enviar"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M3 20.5 21.5 12 3 3.500 3 10l12 2-12 2z"/></svg></button></form>`;
      const t = $('txt'); let llave = crypto.randomUUID();
      const crecer = () => { t.style.height = '44px'; t.style.height = Math.min(132, t.scrollHeight + 2) + 'px'; $('enviar').disabled = !t.value.trim(); guardar('chat:' + id, t.value); };
      t.value = leer('chat:' + id); t.oninput = crecer; crecer();
      $('rapidas').querySelectorAll('[data-r]').forEach(b => b.onclick = () => { t.value = R[b.dataset.r][1]; crecer(); t.focus(); });
      $('enviar').onpointerdown = (e) => e.preventDefault(); // que no se cierre el teclado
      $('f').onsubmit = async (e) => {
        e.preventDefault(); const texto = t.value.trim(); if (!texto || enviando) return;
        enviando = true; $('enviar').disabled = true;
        const r = await API.responder(id, texto, llave);
        enviando = false;
        if (r.error) { toast('No se envió: ' + r.error); $('enviar').disabled = false; return; }
        llave = crypto.randomUUID(); t.value = ''; crecer(); await pintar(true);
      };
    } else {
      const porque = d.bloqueo_prueba ? 'El sistema está en modo prueba.' : d.ventana_hasta && new Date(d.ventana_hasta) < Date.now() ? 'Pasaron más de 24 horas desde su último mensaje. WhatsApp solo permite retomar con un mensaje aprobado.' : 'Aquí solo puedes leer.';
      $('pie').innerHTML = `<div class="cerrado">${porque}</div>`;
      const r = API.retomarDatos ? await API.retomarDatos(id) : null;
      if (v !== vista || modo !== 'no' || !r || !r.puede) return;
      $('pie').insertAdjacentHTML('beforeend', `<div class="b asesor" style="margin:0 auto">${esc(r.texto)}</div><button class="pri" id="ret">Mandar este mensaje para retomar</button>`);
      $('ret').onclick = async () => { $('ret').disabled = true; const x = await API.retomar(id, crypto.randomUUID()); if (x.error) { toast(x.error); $('ret').disabled = false; return; } toast('Enviado. Cuando conteste podrás escribirle.'); modo = ''; await pintar(true); };
    }
  };

  const palomas = (e) => ({ pendiente: '🕓', enviando: '🕓', reintentar: '🕓', aceptado: '<span class="t">✓</span>', sin_confirmar: '<span class="t">✓</span>', entregado: '<span class="t">✓✓</span>', leido: '<span class="t leido">✓✓</span>', fallido: '⚠ no se envió' }[e] || '');

  const pintar = async (bajar) => {
    const { data: d, error } = await API.conversacion(id);
    if (v !== vista) return;
    if (error) { if (!firma) $('msgs').innerHTML = `<div class="vacio">No se pudo abrir: ${esc(error)}</div>`; return; }
    await pie(d);
    if (v !== vista) return;
    // cuánto lleva esperando: primer mensaje del cliente sin contestación de una persona
    let desde = null;
    for (const m of d.mensajes) { if (m.de === 'asesor' && m.estado !== 'fallido') desde = null; else if (m.de === 'cliente' && !desde) desde = m.at; }
    const a = $('aviso'); a.hidden = !d.mensajes.length;
    if (desde) { const s = (Date.now() - new Date(desde)) / 1000; a.className = 'aviso ' + color(s); a.textContent = `${primero(l.nombre) || 'El cliente'} espera tu respuesta hace ${lapso(s)}`; }
    else { a.className = 'aviso ok'; a.textContent = 'Al día. Ya contestaste.'; }
    const f = d.mensajes.map(m => m.at + (m.estado || '')).join('|');
    if (f === firma) return;
    const m = $('m'), abajo = bajar || !firma || m.scrollHeight - m.scrollTop - m.clientHeight < 90;
    firma = f; let ult = '', quien = '';
    $('msgs').innerHTML = d.mensajes.map(x => {
      const nd = dia(x.at), sep = nd !== ult ? `<div class="dia">${esc(nd)}</div>` : '', cambio = quien && quien !== x.de ? ' cambio' : '';
      const etiqueta = x.de === 'asistente' && quien !== 'asistente' ? '<span class="de">Asistente automático</span>' : '';
      ult = nd; quien = x.de;
      return `${sep}<div class="b ${x.de}${cambio}${x.estado === 'fallido' ? ' fallo' : ''}">${etiqueta}${esc(TIPOS[x.texto] || x.texto)}<span class="h">${hora(x.at)} ${x.de === 'cliente' ? '' : palomas(x.estado)}</span></div>`;
    }).join('') || '<div class="vacio">Sin mensajes todavía.</div>';
    if (abajo) m.scrollTop = m.scrollHeight;
  };
  await pintar(true); if (v === vista) cada(pintar);
}

function ficha(l) {
  const h = $('hoja');
  const filas = [['Folio', l.folio], ['Auto', [l.modelo, l.version].filter(Boolean).join(' ')], ['Color', l.color], ['Pago', l.pago], ['Compra', l.cuando], ['Prueba de manejo', l.prueba]].filter(x => x[1]);
  h.innerHTML = `<div><h3 style="margin:0">${esc(l.nombre || l.folio)}</h3><dl>${filas.map(x => `<dt>${x[0]}</dt><dd>${esc(x[1])}</dd>`).join('')}</dl>
    <b>¿En qué va?</b><div class="etapas" style="margin-top:8px">${Object.entries(ETAPAS).map(([k, t]) => `<button data-e="${k}" class="${l.etapa === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <button class="sec" id="cerrar">Volver al chat</button></div>`;
  h.hidden = false;
  h.onclick = (e) => { if (e.target === h || e.target.id === 'cerrar') h.hidden = true; };
  h.querySelectorAll('[data-e]').forEach(b => b.onclick = async () => {
    let motivo = null;
    if (b.dataset.e === 'perdido') {
      if (!$('motivo')) { b.parentElement.insertAdjacentHTML('afterend', '<input id="motivo" placeholder="¿Por qué se perdió? Luego toca Perdido" style="width:100%;margin-top:8px;padding:11px;border-radius:12px;border:1px solid var(--hair);background:var(--bg)">'); $('motivo').focus(); return; }
      motivo = $('motivo').value.trim(); if (!motivo) return toast('Escribe el motivo.');
    }
    const r = await API.etapa(l.id, b.dataset.e, motivo);
    if (r.error) return toast('No se pudo guardar: ' + r.error);
    l.etapa = b.dataset.e; h.hidden = true; toast('Guardado: ' + ETAPAS[l.etapa]);
  });
}

/* ---------- rutas: /chat/#<cliente> ---------- */
let actual = (location.hash.match(/^#([0-9a-f-]{36})$/i) || [])[1] || '';
function ir(id) { actual = id; if (!API.demo) history.replaceState(null, '', id ? '#' + id : location.pathname); ruta(); }
async function ruta() {
  if (!(await API.sesion())) return login();
  if (!API.yo) return login('Esta cuenta no está ligada a un asesor.');
  const volver = leer('chat:volver'); if (volver) { guardar('chat:volver', ''); actual = volver; if (!API.demo) history.replaceState(null, '', '#' + volver); }
  actual ? chat(actual) : lista();
}
window.addEventListener('hashchange', () => { actual = location.hash.slice(1); ruta(); });
window.CHAT = { ir };
if (!API.demo) ruta();
})();
