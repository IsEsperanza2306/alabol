/* Fechas y recompra, Club, Créditos y Seminuevos. Usa los ayudantes del panel (sb, S, $, esc, toast…). */
const ES_TAB_MOD = ['recompra', 'club', 'creditos', 'seminuevos'];
const pesos = (n) => n == null || n === '' ? '—' : MXN.format(+n);
const kpiM = (n, l, c = '') => `<div class="kpi ${c}"><div class="n">${n}</div><div class="l">${l}</div></div>`;
const opciones = (mapa, sel) => Object.entries(mapa).map(([v, t]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${t}</option>`).join('');
const campo = (l, f, v, t = 'text', x = '') => `<label>${l}<input type="${t}" data-p="${f}" value="${esc(v ?? '')}" ${x}></label>`;
const leerCampos = (sel) => { const o = {}; document.querySelectorAll(sel + ' [data-p]').forEach(i => o[i.dataset.p] = i.value.trim()); return o; };
const telMx = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 10 ? '52' + d : d; };

async function llamar(fn, args, boton) {
  if (boton) boton.disabled = true;
  const { data, error } = await sb.rpc(fn, args);
  if (boton) boton.disabled = false;
  if (error) { toast('No se pudo: ' + error.message); return null; }
  return data ?? {};
}
async function datosModulo(tab, fn) {
  $('content').innerHTML = '<div class="empty">Cargando…</div>';
  const { data, error } = await sb.rpc(fn, { p_agencia: S.ag || null });
  if (S.tab !== tab) return null;
  if (error) { $('content').innerHTML = `<div class="msg bad">No se pudo leer: ${esc(error.message)}</div>`; return null; }
  return data;
}
function cajon(titulo, cuerpo) {
  const host = $('drawerHost'), cerrar = () => { host.innerHTML = ''; };
  host.innerHTML = `<div class="scrim" id="scrim"></div><aside class="drawer"><div class="row"><h2 style="margin:0">${titulo}</h2><span class="sp"></span><button class="btn" id="cerrar">Cerrar</button></div>${cuerpo}</aside>`;
  $('scrim').onclick = cerrar; $('cerrar').onclick = cerrar;
  return cerrar;
}
const filas = (cls, abrir) => document.querySelectorAll('.' + cls).forEach(t => { t.onclick = () => abrir(t.dataset.id); t.onkeydown = (e) => { if (e.key === 'Enter') t.click(); }; });
const historia = (h) => h.map(x => `<div class="sm" style="margin-top:6px"><span class="mut">${fDT(x.fecha)}</span> · ${esc(x.texto)}</div>`).join('');

/* ---------- fechas especiales y recompra ---------- */
const MOTIVO = { cumpleanos: 'Cumpleaños', aniversario: 'Aniversario de su auto', fin_credito: 'Termina su crédito', renovacion: 'Su auto cumple 3 años' };
const TOQUE = { pendiente: 'Pendiente', contactado: 'Ya lo contacté', interesado: 'Le interesa', no_interesado: 'No le interesa', recompro: 'Volvió a comprar' };
const SALUDO = {
  cumpleanos: (n, a) => `Hola ${n}, soy ${a}. ¡Feliz cumpleaños! Que la pases muy bien.`,
  aniversario: (n, a) => `Hola ${n}, soy ${a}. Ya se cumple otro año con tu auto. ¿Cómo te ha ido con él?`,
  fin_credito: (n, a) => `Hola ${n}, soy ${a}. Vi que pronto terminas de pagar tu auto. Si quieres, te enseño las opciones para estrenar.`,
  renovacion: (n, a) => `Hola ${n}, soy ${a}. Tu auto ya cumple 3 años. Si quieres saber cuánto vale hoy a cuenta de uno nuevo, te ayudo.`,
};
async function vRecompra() {
  const P = await datosModulo('recompra', 'mv_recompra_panel'); if (!P) return;
  const ops = P.flatMap(c => c.oportunidades), n = (f) => ops.filter(f).length;
  $('content').innerHTML = `<div class="row"><h2 style="margin:0">Fechas y recompra</h2><span class="sp"></span><span class="mut sm">Cada mañana se le crea la tarea al asesor</span></div>
    <div class="kpis">${kpiM(P.length, 'Clientes')}${kpiM(n(o => o.estado === 'pendiente'), 'Por contactar', n(o => o.estado === 'pendiente') ? 'warn' : '')}${kpiM(n(o => o.estado === 'interesado'), 'Con interés', 'ok')}${kpiM(n(o => o.estado === 'recompro'), 'Recompras', 'ok')}${kpiM(P.filter(c => !c.cumpleanos).length, 'Sin cumpleaños capturado')}</div>
    ${P.length ? `<div class="tw"><table><thead><tr><th>Cliente</th><th>Auto</th><th>Cumpleaños</th><th>Toca contactarlo por</th></tr></thead><tbody>${P.map(c => `<tr class="rcr" data-id="${c.lead_id}" tabindex="0" style="cursor:pointer">
      <td><b>${esc(c.cliente || 'Sin nombre')}</b><div class="mut sm">${esc(c.folio)} · ${esc(c.asesor || '')}</div></td><td>${esc([c.modelo, c.anio].filter(Boolean).join(' ') || '—')}</td><td>${c.cumpleanos ? fD(c.cumpleanos) : '<span class="mut sm">falta</span>'}</td>
      <td>${c.baja ? '<span class="badge bad">pidió baja</span>' : c.oportunidades.map(o => `<div><span class="badge ${o.estado === 'pendiente' ? 'warn' : o.estado === 'no_interesado' ? '' : 'ok'}">${MOTIVO[o.motivo]} · ${fD(o.fecha)}${o.estado === 'pendiente' ? '' : ' · ' + TOQUE[o.estado]}</span></div>`).join('') || '<span class="mut sm">nada por ahora</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Aparecen aquí los clientes a quienes ya se les entregó un auto (etapa Vendido).</div>'}`;
  filas('rcr', (id) => abrirRecompra(P.find(c => c.lead_id === id)));
}
function abrirRecompra(c) {
  const nombre = String(c.cliente || '').split(' ')[0], asesor = String(c.asesor || 'tu asesor').split(' ')[0], tel = telMx(c.whatsapp);
  const cerrar = cajon(esc(c.cliente || 'Sin nombre'), `<div class="mut">${esc(c.whatsapp || 'sin teléfono')} · ${esc(c.modelo || '')} · entregado ${fD(c.fecha_entrega)}</div>
    <div class="sec" style="margin-top:14px"><h3>Cumpleaños</h3><div class="row" style="margin:0"><input type="date" id="rcCum" value="${esc(c.cumpleanos || '')}" min="1920-01-01" max="2020-12-31" aria-label="Fecha de nacimiento"><button class="btn pri" id="rcCumG">Guardar</button></div></div>
    ${c.oportunidades.map((o, i) => `<div class="sec"><h3>${MOTIVO[o.motivo]}</h3><div class="mut sm">${fD(o.fecha)}</div><pre class="msgprev">${esc(SALUDO[o.motivo](nombre, asesor))}</pre>
      <div class="row" style="margin:10px 0 0">${tel && !c.baja ? `<a class="btn pri" target="_blank" rel="noopener noreferrer" href="https://wa.me/${tel}?text=${encodeURIComponent(SALUDO[o.motivo](nombre, asesor))}">Abrir en WhatsApp</a>` : ''}<select data-o="${i}" aria-label="Resultado">${opciones(TOQUE, o.estado)}</select></div></div>`).join('')}
    <div class="mut sm">El saludo lo manda el asesor desde su WhatsApp. El sistema no escribe solo al cliente.</div>`);
  const listo = async (t) => { toast(t); cerrar(); await vRecompra(); };
  $('rcCumG').onclick = async (e) => { if (await llamar('mv_cliente_cumple', { p_lead: c.lead_id, p_fecha: $('rcCum').value || null }, e.target)) listo('Cumpleaños guardado.'); };
  document.querySelectorAll('[data-o]').forEach(s => s.onchange = async () => { const o = c.oportunidades[+s.dataset.o]; if (await llamar('mv_recompra_marcar', { p_lead: c.lead_id, p_motivo: o.motivo, p_fecha: o.fecha, p_estado: s.value }, s)) listo('Anotado.'); });
}

/* ---------- club de fidelidad ---------- */
const nivel = (g, c) => g >= (c.oro || 3000) ? 'Oro' : g >= (c.plata || 1000) ? 'Plata' : 'Bronce';
async function vClub() {
  const d = await datosModulo('club', 'mv_club_panel'); if (!d) return;
  const { socios: P, premios, config: cf } = d, gestiona = S.rol !== 'asesor';
  const ags = S.agencias;
  $('content').innerHTML = `<div class="row"><h2 style="margin:0">Club de fidelidad</h2><span class="sp"></span><span class="mut sm">${cf.bienvenida} puntos al estrenar · ${cf.por_servicio} por servicio · ${cf.referido} por referido</span></div>
    <div class="kpis">${kpiM(P.length, 'Socios')}${kpiM(P.filter(s => nivel(s.ganados, cf) === 'Oro').length, 'Nivel Oro', 'ok')}${kpiM(P.filter(s => nivel(s.ganados, cf) === 'Plata').length, 'Nivel Plata')}${kpiM(premios.length, 'Premios activos', premios.length ? '' : 'warn')}</div>
    <div class="sec"><h3>Premios</h3>${premios.map(p => `<div class="it" style="cursor:default"><div class="tx"><b>${esc(p.nombre)}</b><span class="mut sm">${p.puntos} puntos · ${esc(p.agencia)}</span></div>${gestiona ? `<button class="btn prq" data-id="${p.id}">Quitar</button>` : ''}</div>`).join('') || '<div class="mut sm">Todavía no hay premios.</div>'}
      ${gestiona && ags.length ? `<div class="row" style="margin:12px 0 0"><select id="prAg" aria-label="Agencia">${ags.map(a => `<option ${a === S.ag ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select><input type="text" id="prN" placeholder="Premio, por ejemplo lavado gratis"><input type="number" id="prP" min="1" placeholder="Puntos"><button class="btn pri" id="prG">Agregar premio</button></div>` : ''}</div>
    ${P.length ? `<div class="tw"><table><thead><tr><th>Socio</th><th>Auto</th><th>Nivel</th><th>Puntos disponibles</th></tr></thead><tbody>${P.map(s => `<tr class="clr" data-id="${s.lead_id}" tabindex="0" style="cursor:pointer"><td><b>${esc(s.cliente || 'Sin nombre')}</b><div class="mut sm">${esc(s.folio)} · ${esc(s.asesor || '')}</div></td><td>${esc(s.modelo || '—')}</td><td><span class="badge ${nivel(s.ganados, cf) === 'Oro' ? 'warn' : ''}">${nivel(s.ganados, cf)}</span></td><td>${s.saldo}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Cada cliente entra solo al club cuando se le entrega su auto.</div>'}`;
  if ($('prG')) $('prG').onclick = async (e) => { if (await llamar('mv_club_premio_guardar', { p_agencia: $('prAg').value, p_nombre: $('prN').value, p_puntos: +$('prP').value || null }, e.target)) vClub(); };
  document.querySelectorAll('.prq').forEach(b => b.onclick = async () => { const p = premios.find(x => x.id === b.dataset.id); if (await llamar('mv_club_premio_guardar', { p_agencia: p.agencia, p_nombre: p.nombre, p_puntos: p.puntos, p_id: p.id, p_activo: false }, b)) vClub(); });
  filas('clr', (id) => {
    const s = P.find(x => x.lead_id === id), mios = premios.filter(p => p.agencia === s.agencia);
    const cerrar = cajon(esc(s.cliente || 'Sin nombre'), `<div class="mut">${nivel(s.ganados, cf)} · <b>${s.saldo}</b> puntos disponibles</div>
      <div class="sec" style="margin-top:14px"><h3>Canjear</h3>${mios.map(p => `<div class="it" style="cursor:default"><div class="tx"><b>${esc(p.nombre)}</b><span class="mut sm">${p.puntos} puntos</span></div><button class="btn cnj" data-id="${p.id}" ${s.saldo < p.puntos ? 'disabled' : ''}>Canjear</button></div>`).join('') || '<div class="mut sm">Su agencia no tiene premios todavía.</div>'}</div>
      ${gestiona ? '<div class="sec"><h3>Recomendó a alguien</h3><div class="row" style="margin:0"><input type="text" id="rfN" placeholder="Nombre de quien compró"><button class="btn pri" id="rfB">Dar puntos</button></div></div>' : ''}
      <div class="sec"><h3>Movimientos</h3>${historia(s.movimientos.map(m => ({ fecha: m.fecha, texto: `${m.puntos > 0 ? '+' : ''}${m.puntos} · ${m.concepto}` })))}</div>`);
    const listo = async (t) => { toast(t); cerrar(); await vClub(); };
    document.querySelectorAll('.cnj').forEach(b => b.onclick = async () => { if (confirm('¿Canjear este premio?') && await llamar('mv_club_canjear', { p_lead: id, p_premio: b.dataset.id }, b)) listo('Premio canjeado.'); });
    if ($('rfB')) $('rfB').onclick = async (e) => { if (await llamar('mv_club_referido', { p_lead: id, p_referido: $('rfN').value }, e.target)) listo('Puntos sumados.'); };
  });
}

/* ---------- créditos ---------- */
const CRED = { documentos: 'Juntando documentos', enviada: 'Enviada', analisis: 'En análisis', condicionada: 'Condicionada', aprobada: 'Aprobada', firmada: 'Firmada', rechazada: 'Rechazada', cancelada: 'Cancelada' };
const DOCS = { identificacion: 'Identificación', domicilio: 'Comprobante de domicilio', ingresos: 'Comprobante de ingresos', buro: 'Autorización de buró', solicitud: 'Solicitud firmada' };
const credAbierto = (c) => !['firmada', 'rechazada', 'cancelada'].includes(c.etapa);
async function vCreditos() {
  const P = await datosModulo('creditos', 'mv_creditos_panel'); if (!P) return;
  const ab = P.filter(credAbierto), frio = ab.filter(c => c.dias_sin_mover >= 2), firm = P.filter(c => c.etapa === 'firmada');
  const suma = (l, k) => l.reduce((t, c) => t + (+c[k] || 0), 0);
  const clientes = S.leads.filter(l => l.etapa !== 'perdido');
  $('content').innerHTML = `<div class="row"><h2 style="margin:0">Créditos</h2></div>
    <div class="kpis">${kpiM(ab.length, 'En trámite')}${kpiM(frio.length, 'Sin moverse 2 días o más', frio.length ? 'bad' : '')}${kpiM(firm.length, 'Firmados', 'ok')}${kpiM(pesos(suma(ab, 'monto')), 'Monto en trámite')}${kpiM(pesos(suma(firm, 'comision')), 'Comisión ganada', 'ok')}</div>
    <div class="sec"><h3>Nueva solicitud</h3><div class="row" style="margin:0"><select id="crL" aria-label="Cliente"><option value="">Elige al cliente</option>${clientes.map(l => `<option value="${l.id}">${esc(l.nombre || 'Sin nombre')} · ${esc(l.folio)}</option>`).join('')}</select><input type="text" id="crI" placeholder="Financiera o banco"><button class="btn pri" id="crB">Abrir solicitud</button></div></div>
    ${P.length ? `<div class="tw"><table><thead><tr><th>Cliente</th><th>Financiera</th><th>Monto</th><th>Etapa</th><th>Documentos</th></tr></thead><tbody>${P.map(c => `<tr class="crr" data-id="${c.id}" tabindex="0" style="cursor:pointer"><td><b>${esc(c.cliente || 'Sin nombre')}</b><div class="mut sm">${esc(c.folio)} · ${esc(c.asesor || '')}</div></td><td>${esc(c.institucion)}</td><td>${pesos(c.monto)}</td>
      <td><span class="badge ${c.etapa === 'firmada' || c.etapa === 'aprobada' ? 'ok' : c.etapa === 'rechazada' ? 'bad' : ''}">${CRED[c.etapa]}</span>${credAbierto(c) && c.dias_sin_mover >= 2 ? `<div><span class="badge bad">${c.dias_sin_mover} días sin moverse</span></div>` : ''}</td><td>${Object.values(c.documentos).filter(Boolean).length} de ${Object.keys(DOCS).length}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Todavía no hay solicitudes.</div>'}`;
  $('crB').onclick = async (e) => { if (!$('crL').value) return toast('Elige al cliente.'); if (await llamar('mv_credito_guardar', { p_id: null, p: { lead_id: $('crL').value, institucion: $('crI').value } }, e.target)) vCreditos(); };
  filas('crr', (id) => {
    const c = P.find(x => x.id === id), num = 'min="0" inputmode="numeric"';
    const cerrar = cajon(esc(c.cliente || 'Sin nombre'), `<div class="sec" style="margin-top:14px"><h3>Solicitud</h3><div class="fgrid" id="fCred"><label>Etapa<select data-p="etapa">${opciones(CRED, c.etapa)}</select></label>
      ${campo('Financiera o banco', 'institucion', c.institucion)}${campo('Monto a financiar', 'monto', c.monto, 'number', num)}${campo('Enganche', 'enganche', c.enganche, 'number', num)}${campo('Plazo (meses)', 'plazo_meses', c.plazo_meses, 'number', 'min="1" max="120"')}${campo('Comisión para la agencia', 'comision', c.comision, 'number', num)}${campo('Nota', 'nota', c.nota)}</div>
      <h3 class="sub">Documentos recibidos</h3>${Object.entries(DOCS).map(([k, t]) => `<label style="display:flex;gap:9px;margin-top:8px"><input type="checkbox" data-doc="${k}" ${c.documentos[k] ? 'checked' : ''} style="width:auto"> <span>${t}</span></label>`).join('')}
      <div class="mut sm" style="margin-top:8px">Aquí solo se marca qué llegó. Los documentos no se guardan en el sistema.</div>
      <div class="row" style="margin:12px 0 0"><button class="btn pri" id="crG">Guardar</button></div></div><div class="sec"><h3>Historia</h3>${historia(c.historia)}</div>`);
    $('crG').onclick = async (e) => {
      const p = leerCampos('#fCred'); p.documentos = {}; document.querySelectorAll('[data-doc]').forEach(i => p.documentos[i.dataset.doc] = i.checked);
      if (await llamar('mv_credito_guardar', { p_id: id, p }, e.target)) { toast('Guardado.'); cerrar(); vCreditos(); }
    };
  });
}

/* ---------- seminuevos ---------- */
const UNI = { por_llegar: 'Por llegar', inspeccion: 'En inspección', reacondicionamiento: 'Reacondicionando', en_venta: 'En venta', apartado: 'Apartado', vendido: 'Vendido', baja: 'Baja' };
const enPiso = (u) => !['vendido', 'baja'].includes(u.etapa);
const margen = (u) => u.etapa === 'vendido' && u.costo_compra != null ? u.precio_venta - u.costo_compra - u.gastos : null;
async function vSeminuevos() {
  const P = await datosModulo('seminuevos', 'mv_seminuevos_panel'); if (!P) return;
  const piso = P.filter(enPiso), viejos = piso.filter(u => u.dias > 45), vend = P.filter(u => u.etapa === 'vendido');
  const ags = S.agencias;
  $('content').innerHTML = `<div class="row"><h2 style="margin:0">Seminuevos</h2><span class="sp"></span><span class="mut sm">Los autos a cuenta que la agencia toma entran solos</span></div>
    <div class="kpis">${kpiM(piso.length, 'En inventario')}${kpiM(pesos(piso.reduce((t, u) => t + (+u.costo_compra || 0) + +u.gastos, 0)), 'Dinero invertido')}${kpiM(viejos.length, 'Más de 45 días', viejos.length ? 'bad' : '')}${kpiM(vend.length, 'Vendidos', 'ok')}${kpiM(pesos(vend.reduce((t, u) => t + (margen(u) || 0), 0)), 'Utilidad de lo vendido', 'ok')}</div>
    <div class="sec"><h3>Agregar unidad</h3><div class="row" style="margin:0"><select id="unA" aria-label="Agencia">${ags.map(a => `<option ${a === S.ag ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select><input type="text" id="unM" placeholder="Modelo"><input type="number" id="unY" min="1950" max="2100" placeholder="Año"><button class="btn pri" id="unB">Agregar</button></div></div>
    ${P.length ? `<div class="tw"><table><thead><tr><th>Auto</th><th>Etapa</th><th>Días</th><th>Costo</th><th>Gastos</th><th>Venta</th><th>Utilidad</th></tr></thead><tbody>${P.map(u => `<tr class="unr" data-id="${u.id}" tabindex="0" style="cursor:pointer"><td><b>${esc([u.marca, u.modelo, u.anio].filter(Boolean).join(' '))}</b><div class="mut sm">${esc([u.placas, u.agencia].filter(Boolean).join(' · '))}</div></td><td><span class="badge ${u.etapa === 'vendido' ? 'ok' : ''}">${UNI[u.etapa]}</span></td>
      <td>${enPiso(u) && u.dias > 45 ? `<span class="badge bad">${u.dias}</span>` : u.dias}</td><td>${pesos(u.costo_compra)}</td><td>${pesos(u.gastos)}</td><td>${pesos(u.precio_venta ?? u.precio_venta_objetivo)}</td><td>${margen(u) == null ? '—' : `<span class="badge ${margen(u) >= 0 ? 'ok' : 'bad'}">${pesos(margen(u))}</span>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Todavía no hay seminuevos.</div>'}`;
  $('unB').onclick = async (e) => { if (await llamar('mv_unidad_guardar', { p_id: null, p: { agencia: $('unA').value, modelo: $('unM').value, anio: $('unY').value } }, e.target)) vSeminuevos(); };
  filas('unr', (id) => abrirUnidad(P, id));
}
function abrirUnidad(P, id) {
  const u = P.find(x => x.id === id), num = 'min="0" inputmode="numeric"';
  const cerrar = cajon(esc([u.marca, u.modelo, u.anio].filter(Boolean).join(' ')), `<div class="sec" style="margin-top:14px"><h3>Ficha</h3><div class="fgrid" id="fUni"><label>Etapa<select data-p="etapa">${opciones(UNI, u.etapa)}</select></label>
    ${campo('Marca', 'marca', u.marca)}${campo('Modelo', 'modelo', u.modelo)}${campo('Versión', 'version', u.version)}${campo('Año', 'anio', u.anio, 'number', 'min="1950" max="2100"')}${campo('Kilometraje', 'km', u.km, 'number', num)}${campo('Placas', 'placas', u.placas)}${campo('Fecha de toma', 'fecha_toma', u.fecha_toma, 'date')}
    ${campo('Costo de toma', 'costo_compra', u.costo_compra, 'number', num)}${campo('Precio al que se quiere vender', 'precio_venta_objetivo', u.precio_venta_objetivo, 'number', num)}${campo('Precio de venta real', 'precio_venta', u.precio_venta, 'number', num)}${campo('Comprador', 'comprador', u.comprador)}${campo('Notas', 'notas', u.notas)}</div>
    <div class="row" style="margin:12px 0 0"><button class="btn pri" id="unG">Guardar</button></div></div>
    <div class="sec"><h3>Gastos · ${pesos(u.gastos)}</h3><div class="row" style="margin:0"><input type="text" id="gsC" placeholder="Concepto"><input type="number" id="gsM" min="1" step="0.01" placeholder="Monto"><button class="btn pri" id="gsB">Agregar gasto</button></div>${u.detalle_gastos.map(g => `<div class="sm" style="margin-top:6px">${fD(g.fecha)} · ${esc(g.concepto)} · <b>${pesos(g.monto)}</b></div>`).join('')}</div>
    <div class="sec"><h3>Historia</h3>${historia(u.historia)}</div>`);
  const listo = async (t) => { toast(t); cerrar(); await vSeminuevos(); const n = await llamar('mv_seminuevos_panel', { p_agencia: S.ag || null }); if (n && S.tab === 'seminuevos') abrirUnidad(n, id); };
  $('unG').onclick = async (e) => { if (await llamar('mv_unidad_guardar', { p_id: id, p: leerCampos('#fUni') }, e.target)) listo('Guardado.'); };
  $('gsB').onclick = async (e) => { if (await llamar('mv_unidad_gasto', { p_unidad: id, p_concepto: $('gsC').value, p_monto: +$('gsM').value || null }, e.target)) listo('Gasto agregado.'); };
}
function vModulo() { return { recompra: vRecompra, club: vClub, creditos: vCreditos, seminuevos: vSeminuevos }[S.tab](); }
