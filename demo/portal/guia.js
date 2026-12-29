/* Recorrido para presentar en vivo: cada paso abre la pantalla y dice qué enseñar. Flechas o botones. */
const PASOS = [
  ['resumen', 'Lo que pide atención', 'Al entrar, el gerente ve quién no ha sido contactado y qué está vencido.'],
  ['chats', 'Llega un cliente', 'El asistente ya le contestó y la respuesta del asesor está escrita: solo falta enviarla.', 'llega'],
  ['tablero', 'Nadie se pierde de vista', 'Cada cliente tiene etapa y asesor. Se arrastra para moverlo o reasignarlo.'],
  ['seguimiento', 'El ritmo del equipo', 'Qué dejó pendiente cada asesor. Toca un nombre para ver el detalle.'],
  ['tomas', 'El auto a cuenta', 'Llega con sus datos y los puntos a revisar en persona.'],
  ['recompra', 'La venta no termina en la entrega', 'Fechas especiales, club, crédito y postventa del mismo cliente.'],
  ['reportes', 'Los números de la agencia', 'Por asesor y por origen, para decidir dónde poner la publicidad.'],
];
let paso = -1;
const llegar = () => { const c = window.llegaCliente(); S.borradores[c.id] = c.respuesta; S.chat = c.id; S.tab = 'chats'; loadAll(); toast('Llegó un cliente nuevo: Fernanda'); };
function verPaso(i) {
  document.querySelector('.tour')?.remove(); $('drawerHost').innerHTML = '';
  if (i < 0 || i >= PASOS.length) { paso = -1; return; }
  paso = i; const [tab, titulo, texto, extra] = PASOS[i];
  const hay = menu().some(s => s[2].some(t => t[0] === tab));
  if (extra === 'llega') llegar(); else if (hay) { S.chat = ''; ir(tab); }
  const d = document.createElement('div'); d.className = 'tour'; d.setAttribute('role', 'dialog');
  d.innerHTML = `<small>${i + 1} de ${PASOS.length}</small><b>${titulo}</b><p>${texto}</p><div class="row" style="margin:0"><button class="btn" data-p="-1">Salir</button><span class="sp"></span>${i ? `<button class="btn" data-p="${i - 1}">Atrás</button>` : ''}<button class="btn pri" data-p="${i + 1}">${i + 1 < PASOS.length ? 'Siguiente' : 'Terminar'}</button></div>`;
  d.onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) verPaso(+b.dataset.p); };
  document.body.append(d);
}
$('dTour').onclick = () => { if (window.DEMO_ROL !== 'gerente') { location.hash = 'recorrido'; return location.reload(); } verPaso(0); };
$('dReset').onclick = () => { location.hash = 'gerente'; location.reload(); };
document.addEventListener('keydown', (e) => { if (paso < 0 || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') verPaso(paso + 1); if (e.key === 'ArrowLeft' && paso) verPaso(paso - 1); if (e.key === 'Escape') verPaso(-1); });
if (location.hash === '#recorrido') { history.replaceState(null, '', '#gerente'); setTimeout(() => verPaso(0), 600); }

/* Celular del cliente y "haz que pase algo": lo que ve el comprador, junto al panel de la agencia. */
const sim = document.createElement('aside'); sim.className = 'sim'; sim.setAttribute('aria-label', 'Simulador');
sim.innerHTML = `<div class="simcab"><b>Haz que pase algo</b><button type="button" class="btn ic" id="sX" aria-label="Cerrar simulador">✕</button></div>
  <div class="simev"><button type="button" data-ev="llega">Llega un cliente<small>Desde un anuncio</small></button><button type="button" data-ev="noche">Escriben de noche<small>Contesta el asistente</small></button><button type="button" data-ev="nadie">Nadie contesta<small>Se avisa al gerente</small></button><button type="button" data-ev="fecha">Fecha especial<small>Para que vuelva a comprar</small></button></div>
  <div class="cel"><div class="celcab"><b>El celular del cliente</b><span id="sQuien"></span></div><div class="celmsgs" id="sMsgs" aria-live="polite"></div>
  <form id="sForm"><input type="text" id="sTxt" maxlength="200" placeholder="Escribe como cliente" aria-label="Escribe como cliente"><button class="btn pri">➤</button></form></div>`;
document.body.append(sim);
let simId = '', simFirma = '';
function pintarSim() {
  const D = window.DEMO;
  if (S.chat && D.mensajes[S.chat]) simId = S.chat;
  const m = D.mensajes[simId] || [], firma = simId + m.length;
  if (firma === simFirma) return; simFirma = firma;
  const l = simId && D.lead(simId);
  $('sQuien').textContent = l ? l.nombre : '';
  $('sMsgs').innerHTML = m.map(x => `<div class="sm_ ${x.de === 'cliente' ? 'yo' : ''}">${esc(x.texto)}</div>`).join('') || '<p>Toca un botón de arriba o abre una conversación y aquí verás lo que le llega al cliente.</p>';
  $('sForm').classList.toggle('hide', !l);
  $('sMsgs').scrollTop = 1e6;
}
setInterval(pintarSim, 500);
const refrescarChat = () => { if (S.tab === 'chats' && $('chats')) { pintarLista(); if (S.chat) pintarHilo(); } };
$('sForm').onsubmit = (e) => {
  e.preventDefault(); const t = $('sTxt').value.trim(), D = window.DEMO, id = simId; if (!t || !D.lead(id)) return;
  const quien = D.nom(D.lead(id).asesor_id).split(' ')[0];
  D.M(id, 'cliente', t, 0); D.lead(id).ultimo_msg_cliente_at = new Date().toISOString(); $('sTxt').value = ''; refrescarChat();
  setTimeout(() => { D.M(id, 'asistente', /preci|cu[aá]nto|mensualidad|enganche/i.test(t) ? `El precio y la mensualidad te los confirma ${quien}, para darte el dato correcto. ¿Te gustaría una prueba de manejo?` : `Anotado. Le paso el dato a ${quien} para que te confirme.`, 0, 'entregado'); refrescarChat(); }, 900);
};
const abrirChat = async (id) => { S.chat = id; S.tab = 'chats'; simId = id; await loadAll(); };
const EVENTOS = {
  llega: async () => { llegar(); simId = 'vivo'; },
  noche: async () => { await abrirChat(window.DEMO.noche()); toast('Escribieron de noche y el asistente ya contestó.'); },
  nadie: async () => { const l = window.DEMO.sinContestar(); S.chat = ''; simId = l.id; ir('tablero'); toast(`Aviso al gerente: ${l.nombre} lleva más de 1 hora sin primer contacto. Reasígnalo desde el tablero.`); },
  fecha: async () => { S.chat = ''; S.tab = 'recompra'; pintarNav(); await vRecompra(); document.querySelector('#content .rcr')?.click(); },
};
const simAbrir = (si) => document.body.classList.toggle('consim', si);
sim.addEventListener('click', (e) => { const b = e.target.closest('[data-ev]'); if (!b) return; document.querySelector('.tour')?.remove(); paso = -1; $('drawerHost').innerHTML = ''; if (matchMedia('(max-width:1199px)').matches && b.dataset.ev !== 'noche') simAbrir(false); EVENTOS[b.dataset.ev](); });
$('sX').onclick = () => simAbrir(false);
$('dSim').onclick = () => simAbrir(!document.body.classList.contains('consim'));
if (matchMedia('(min-width:1200px)').matches) simAbrir(true);
