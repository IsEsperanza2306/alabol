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
$('dLlega').onclick = llegar;
$('dReset').onclick = () => { location.hash = 'gerente'; location.reload(); };
document.addEventListener('keydown', (e) => { if (paso < 0 || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') verPaso(paso + 1); if (e.key === 'ArrowLeft' && paso) verPaso(paso - 1); if (e.key === 'Escape') verPaso(-1); });
if (location.hash === '#recorrido') { history.replaceState(null, '', '#gerente'); setTimeout(() => verPaso(0), 600); }
