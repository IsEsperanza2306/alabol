/* Portal de muestra: datos de ejemplo en memoria. No hay conexión a ninguna base ni se envía nada. */
(() => {
const ahora = Date.now(), MIN = 60000, H = 60 * MIN, D = 24 * H;
const at = (ms) => new Date(ahora - ms).toISOString(), en = (ms) => at(-ms);
const dia = (off) => new Date(ahora + off * D).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
let n = 0; const uid = () => 'demo-' + (++n);
const AG = 'Agencia Ejemplo';
const asesores = [['as1', 'Andrea Ríos'], ['as2', 'Luis Mora'], ['as3', 'Sofía Vega']].map(([id, nombre], i) => ({ id, nombre, slug: id, rol: 'Asesor de ventas', marca: 'Multimarca', agencia: AG, whatsapp: '55 0000 010' + i, telefono: '', activo: true, gerente_whatsapp: '' }));
const L = (i, nombre, asesor_id, modelo, etapa, calor, creado, contacto, x = {}) => ({ id: 'l' + i, folio: 'EJ-' + String(1000 + i), nombre, asesor_id, agencia: AG, whatsapp: '55 0000 00' + String(10 + i), usuario_red: '', modelo, version: '', color: '', red: ['anuncio', 'WhatsApp', 'Instagram', 'Facebook'][i % 4], etapa, calor, created_at: at(creado), primer_contacto_at: contacto == null ? null : at(creado - contacto), ultimo_contacto_at: contacto == null ? null : at(Math.min(creado - contacto, x.ult ?? 5 * H)), ultimo_msg_cliente_at: at(x.msg ?? creado), etapa_cambio_at: at(Math.min(creado, x.cambio ?? 20 * H)), primera_respuesta_seg: contacto == null ? null : contacto / 1000, prueba: ['prueba', 'cotizacion', 'apartado', 'vendido'].includes(etapa), ...x });
const leads = [
  L(1, 'Carla Núñez', 'as1', 'SUV compacta', 'nuevo', 86, 22 * MIN, null),
  L(2, 'Marco Téllez', 'as2', 'Sedán', 'nuevo', 58, 80 * MIN, null),
  L(3, 'Daniela Ortiz', 'as3', 'Pickup', 'nuevo', 40, 6 * MIN, null),
  L(4, 'Jorge Salas', 'as1', 'Sedán', 'contactado', 62, 2 * D, 6 * MIN, { msg: 40 * MIN, ult: 3 * H }),
  L(5, 'Paola Ibarra', 'as2', 'SUV compacta', 'contactado', 45, 6 * D, 25 * MIN, { msg: 6 * D, ult: 5 * D, cambio: 5 * D }),
  L(6, 'Héctor Luna', 'as1', 'Hatchback', 'prueba', 74, 4 * D, 9 * MIN, { msg: 2 * D, ult: 1 * D }),
  L(7, 'Mariana Cruz', 'as3', 'SUV familiar', 'cotizacion', 81, 8 * D, 4 * MIN, { msg: 3 * D, ult: 1 * D }),
  L(8, 'Raúl Peña', 'as2', 'Pickup', 'apartado', 92, 12 * D, 12 * MIN, { msg: 3 * D, ult: 2 * D }),
  L(9, 'Lucía Ramos', 'as1', 'SUV compacta', 'vendido', 95, 25 * D, 5 * MIN, { msg: 20 * D, ult: 18 * D, cambio: 18 * D }),
  L(10, 'Iván Soto', 'as3', 'Sedán', 'vendido', 90, 19 * D, 8 * MIN, { msg: 12 * D, ult: 10 * D, cambio: 10 * D }),
  L(11, 'Nora Díaz', 'as2', 'Hatchback', 'perdido', 20, 15 * D, 2 * H, { msg: 14 * D, ult: 13 * D, cambio: 9 * D, motivo: 'Compró en otro lado' }),
];
const lead = (id) => leads.find(l => l.id === id), nom = (id) => (asesores.find(a => a.id === id) || {}).nombre || '—';
const T = (i, lead_id, titulo, vence) => ({ id: 't' + i, lead_id, asesor_id: lead(lead_id).asesor_id, tipo: 'seguimiento', titulo, vence_at: at(vence), created_at: at(vence + D), hecha_at: null, cancelada_at: null });
const tareas = [T(1, 'l5', 'Retomar: preguntar si sigue interesada', 2 * D), T(2, 'l1', 'Primer contacto', 7 * MIN), T(3, 'l7', 'Dar seguimiento a la cotización', -3 * H), T(4, 'l6', 'Confirmar resultado de la prueba de manejo', -5 * H), T(5, 'l8', 'Pedir documentos del crédito', -1 * D)];
const eventos = [];
const E = (lead_id, tipo, datos, ms, sesion) => eventos.push({ id: uid(), lead_id, asesor_id: lead_id ? lead(lead_id).asesor_id : 'as1', tipo, sesion: sesion || null, datos, created_at: at(ms) });
leads.forEach((l, i) => { const t = ahora - new Date(l.created_at); E(l.id, 'whatsapp_click', {}, t + MIN, 's' + i); E(l.id, 'landing_visita', {}, t + 6 * MIN, 's' + i); E(l.id, 'modelo_visto', { modelo: l.modelo }, t + 3 * MIN, 's' + i); });
for (let i = 20; i < 58; i++) eventos.push({ id: uid(), lead_id: null, asesor_id: asesores[i % 3].id, tipo: 'landing_visita', sesion: 's' + i, datos: {}, created_at: at((i % 25) * D) });
const mensajes = {};
const M = (id, de, texto, ms, estado) => (mensajes[id] = mensajes[id] || []).push({ de, texto, at: at(ms), estado });
M('l1', 'cliente', 'Hola, vi su anuncio. Busco una SUV.', 22 * MIN); M('l1', 'asistente', '¡Hola! Soy el asistente virtual de Andrea. ¿Lo pagarías de contado o a crédito?', 21 * MIN, 'leido'); M('l1', 'cliente', 'A crédito, y tengo un auto 2018 para dar a cuenta.', 19 * MIN); M('l1', 'asistente', 'Anotado. Le paso todo a Andrea para que te confirme.', 18 * MIN, 'leido');
M('l2', 'cliente', '¿Tienen el sedán disponible?', 80 * MIN); M('l2', 'asistente', 'Te lo confirma Luis en un momento. ¿Te gustaría una prueba de manejo?', 79 * MIN, 'entregado'); M('l2', 'cliente', 'Sí, puede ser el sábado.', 75 * MIN);
M('l3', 'cliente', 'Me interesa una pickup para trabajo.', 6 * MIN); M('l3', 'asistente', '¡Claro! ¿Qué tanta carga piensas llevar?', 5 * MIN, 'enviado');
M('l4', 'cliente', 'Buenas tardes, quiero informes.', 2 * D); M('l4', 'asesor', 'Hola Jorge, soy Andrea. Con gusto. ¿Cuándo puedes venir?', 2 * D - 6 * MIN, 'leido'); M('l4', 'cliente', '¿Puedo ir hoy a las 6?', 40 * MIN);
M('l7', 'cliente', 'Gracias, reviso la cotización con mi familia.', 3 * D); M('l7', 'asesor', 'Perfecto, Mariana. Te busco esta semana.', 1 * D, 'leido');
const conv = () => Object.entries(mensajes).map(([id, m]) => { const l = lead(id), u = m[m.length - 1]; let i = m.length; while (i && m[i - 1].de !== 'asesor') i--; const sinResp = m.slice(i).find(x => x.de === 'cliente'); const espera = sinResp && abierto(l) ? sinResp.at : null; return { lead_id: id, folio: l.folio, nombre: l.nombre, modelo: l.modelo, asesor_id: l.asesor_id, asesor: nom(l.asesor_id), ult_texto: u.texto, ult_at: u.at, espera_desde: espera, espera_seg: espera ? Math.round((Date.now() - new Date(espera)) / 1000) : 0, sin_seguimiento: false }; });
const abierto = (l) => !['vendido', 'perdido'].includes(l.etapa);
const med = (v) => { if (!v.length) return null; v = [...v].sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
const atencion = () => ({ conversaciones: conv(), asesores: asesores.map(a => { const ls = leads.filter(l => l.asesor_id === a.id), p = ls.map(l => l.primera_respuesta_seg).filter(Boolean); return { nombre: a.nombre, primera_seg: med(p), siguiente_seg: p.length ? 840 : null, peor_seg: p.length ? Math.max(...p) : null, esperando: conv().filter(c => c.asesor_id === a.id && c.espera_desde).length, sin_seguimiento: ls.filter(l => l.id === 'l5').length, clientes: ls.length, citas: ls.filter(l => l.prueba).length, cotizaciones: ls.filter(l => ['cotizacion', 'apartado', 'vendido'].includes(l.etapa)).length, ventas: ls.filter(l => l.etapa === 'vendido').length }; }) });
const metricas = (asesor) => { const L2 = leads.filter(l => !asesor || l.asesor_id === asesor), c = L2.filter(l => l.primera_respuesta_seg); return { pct_contacto_15min: L2.length ? Math.round(100 * c.filter(l => l.primera_respuesta_seg <= 900).length / L2.length) : null, mediana_primera_respuesta_min: c.length ? Math.round(med(c.map(l => l.primera_respuesta_seg)) / 60) : null, calientes: L2.filter(l => abierto(l) && l.calor >= 70).length, pruebas: L2.filter(l => l.prueba).length, vendidos: L2.filter(l => l.etapa === 'vendido').length }; };
const fila = (l, x = {}) => ({ lead_id: l.id, folio: l.folio, cliente: l.nombre, modelo: l.modelo, asesor: nom(l.asesor_id), ...x });
const dias = (v) => Math.floor((Date.now() - new Date(v)) / D);
const seg = (id) => { const ls = leads.filter(l => l.asesor_id === id && abierto(l)), ts = tareas.filter(t => t.asesor_id === id && !t.hecha_at), c = conv(); const tf = (t, x) => fila(lead(t.lead_id), { titulo: t.titulo, ...x });
  return { arrastrados: ts.filter(t => dias(t.vence_at) >= 1).map(t => tf(t, { dias_atraso: dias(t.vence_at) })), para_hoy: ts.filter(t => new Date(t.vence_at) >= Date.now() - D && dias(t.vence_at) < 1).map(t => tf(t)), sin_contactar: ls.filter(l => !l.primer_contacto_at).map(l => fila(l, { creado: l.created_at })), esperando_respuesta: c.filter(x => x.asesor_id === id && x.espera_desde).map(x => fila(lead(x.lead_id), { desde: x.espera_desde })), sin_seguimiento: ls.filter(l => l.id === 'l5').map(l => fila(l, { dias: 5 })) }; };
const segAgencia = () => { const riesgo = []; const filas = asesores.map(a => { const s = seg(a.id); riesgo.push(...s.arrastrados); return { asesor_id: a.id, nombre: a.nombre, arrastrados: s.arrastrados.length, sin_contactar: s.sin_contactar.length, esperando_respuesta: s.esperando_respuesta.length, sin_seguimiento: s.sin_seguimiento.length, hechas_ayer: a.id === 'as1' ? 3 : 2, para_hoy: s.para_hoy.length }; }); return { asesores: filas, en_riesgo: riesgo }; };
const reporte = (p) => { const f = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }), ls = leads.filter(l => f(l.created_at) >= p.p_desde && f(l.created_at) <= p.p_hasta);
  const res = (v) => { const c = v.filter(l => l.primer_contacto_at); return { leads: v.length, contactados: c.length, sin_contactar: v.filter(l => !l.primer_contacto_at && abierto(l)).length, mediana_resp_min: c.length ? Math.round(med(c.map(l => l.primera_respuesta_seg)) / 60) : null, pruebas: v.filter(l => l.prueba).length, vendidos: v.filter(l => l.etapa === 'vendido').length, perdidos: v.filter(l => l.etapa === 'perdido').length, valor_vendido: v.filter(l => l.etapa === 'vendido').length * 350000 }; };
  const r = res(ls), cuenta = (k) => [...new Set(ls.map(k))].map(x => ({ x, v: ls.filter(l => k(l) === x) }));
  const porDia = []; for (let t = new Date(p.p_desde + 'T12:00:00'); f(t) <= p.p_hasta && porDia.length < 92; t = new Date(+t + D)) porDia.push({ dia: f(t), leads: ls.filter(l => f(l.created_at) === f(t)).length });
  return { agencia: AG, desde: p.p_desde, hasta: p.p_hasta, resumen: { ...r, pct_contacto_15min: metricas().pct_contacto_15min, cotizaciones: ls.filter(l => ['cotizacion', 'apartado', 'vendido'].includes(l.etapa)).length, tasa_cierre: r.leads ? Math.round(100 * r.vendidos / r.leads) : null }, por_dia: porDia, por_asesor: asesores.map(a => ({ asesor: a.nombre, ...res(ls.filter(l => l.asesor_id === a.id)) })), por_red: cuenta(l => l.red).map(o => ({ red: o.x, leads: o.v.length, vendidos: o.v.filter(l => l.etapa === 'vendido').length })), por_campana: [], por_anuncio: [], motivos_perdida: { 'Compró en otro lado': 1 } }; };

const tomas = [{ id: 'tm1', folio: 'AC-0001', lead_id: 'l1', asesor_id: 'as1', anio: 2018, marca: '', modelo: 'Sedán', version: '', km: 74000, estado: 'completa', estado_declarado: 'Un solo dueño, servicios al día. Rayón en la puerta trasera.', created_at: at(18 * MIN), mv_toma_fotos: [], analisis: { modelo: 'Sedán', color: 'gris', confianza: 'media', puntos_a_revisar: [{ zona: 'Puerta trasera derecha', observacion: 'rayón visible', foto: 2, certeza: 'alta' }, { zona: 'Fascia delantera', observacion: 'posible golpe leve', foto: 1, certeza: 'media' }], fotos_faltantes: ['tablero con kilometraje'] } }];
const enc = (m, cal) => ({ motivo: m, estado: 'contestada', calificacion: cal });
const autos = [['av1', 'l9', 18, 'Agencia: entrega', 5], ['av2', 'l10', 10, '', 4]].map(([id, lid, d, , cal], i) => { const l = lead(lid); return { id, lead_id: lid, folio: l.folio, cliente: l.nombre, asesor: nom(l.asesor_id), whatsapp: l.whatsapp, modelo: l.modelo, version: '', anio: 2027, placas: '', fecha_entrega: dia(-d), km_inicial: 10, km_mes: 1200, intervalo_meses: 6, intervalo_km: 10000, garantia_hasta: dia(1090), credito_hasta: dia(1400), proximo: dia(180 - d), acepta_at: at(d * D), baja: false, cita: null, recordatorio: null, encuestas: [enc('entrega', cal)], servicios: [] }; });
const recompra = autos.map((a, i) => ({ lead_id: a.lead_id, folio: a.folio, cliente: a.cliente, asesor: a.asesor, whatsapp: a.whatsapp, modelo: a.modelo, anio: a.anio, fecha_entrega: a.fecha_entrega, cumpleanos: i ? '' : '1990-' + dia(3).slice(5), baja: false, oportunidades: i ? [{ motivo: 'fin_credito', fecha: dia(40), estado: 'interesado' }] : [{ motivo: 'cumpleanos', fecha: dia(3), estado: 'pendiente' }] }));
const club = { config: { bienvenida: 500, por_servicio: 200, por_referido: 1000, referido: 1000, plata: 1000, oro: 3000 }, premios: [{ id: 'p1', nombre: 'Lavado y detallado', puntos: 500, agencia: AG, activo: true }, { id: 'p2', nombre: 'Revisión de cortesía', puntos: 1200, agencia: AG, activo: true }], socios: autos.map((a, i) => ({ lead_id: a.lead_id, folio: a.folio, asesor: a.asesor, cliente: a.cliente, modelo: a.modelo, agencia: AG, ganados: i ? 500 : 1500, saldo: i ? 500 : 1500, movimientos: (i ? [] : [{ fecha: at(6 * D), puntos: 1000, concepto: 'Recomendó a un amigo' }]).concat({ fecha: a.acepta_at, puntos: 500, concepto: 'Bienvenida al estrenar' }) })) };
const creditos = [['cr1', 'l8', 'condicionada', 3], ['cr2', 'l7', 'documentos', 0]].map(([id, lid, etapa, q]) => { const l = lead(lid); return { id, lead_id: lid, cliente: l.nombre, folio: l.folio, asesor: nom(l.asesor_id), institucion: 'Financiera Ejemplo', monto: 320000, enganche: 80000, plazo_meses: 48, mensualidad: 9800, notas: '', etapa, dias_sin_mover: q, documentos: { identificacion: true, domicilio: true, ingresos: etapa !== 'documentos' }, historia: [{ fecha: at((q + 1) * D), texto: 'Solicitud creada' }] }; });
const U = (id, modelo, etapa, d, compra, gastos, venta, x = {}) => ({ id, marca: '', modelo, version: '', anio: 2019, km: 60000, agencia: AG, etapa, dias: d, costo_compra: compra, gastos, precio_venta_objetivo: venta, precio_venta: etapa === 'vendido' ? venta : null, placas: '', vin: '', notas: '', detalle_gastos: gastos ? [{ fecha: dia(-d), concepto: 'Detallado y servicio', monto: gastos }] : [], fecha_toma: dia(-d), comprador: '', historia: [{ fecha: at(d * D), texto: 'Entró al inventario' }], ...x });
const unidades = [U('u1', 'Sedán', 'en_venta', 52, 165000, 6500, 199000), U('u2', 'SUV compacta', 'reacondicionamiento', 9, 230000, 4200, 279000), U('u3', 'Hatchback', 'vendido', 30, 140000, 3000, 172000)];

/* Acciones: cambian solo lo que está en esta pantalla. */
const nota = (l, texto) => eventos.push({ id: uid(), lead_id: l.id, asesor_id: l.asesor_id, tipo: 'nota', sesion: null, datos: { texto }, created_at: at(0) });
const contacto = (l) => { l.ultimo_contacto_at = at(0); if (!l.primer_contacto_at) { l.primer_contacto_at = at(0); l.primera_respuesta_seg = Math.round((Date.now() - new Date(l.created_at)) / 1000); } if (l.etapa === 'nuevo') l.etapa = 'contactado'; };
const avisos = [];
const rpc = {
  mv_soy_admin: () => false, mv_reclamar_invitacion: () => null,
  mv_metricas: (p) => metricas(p.p_asesor),
  mv_atencion: () => atencion(),
  mv_conversacion: (p) => ({ mensajes: mensajes[p.p_lead] || [], puede_responder: true }),
  mv_responder: (p) => { M(p.p_lead, 'asesor', p.p_texto, 0, 'enviado'); contacto(lead(p.p_lead)); setTimeout(() => M(p.p_lead, 'cliente', 'Perfecto, muchas gracias.', 0), 4000); return {}; },
  mv_mover_etapa: (p) => { const l = lead(p.p_lead); if (l.etapa === 'nuevo' && p.p_etapa !== 'nuevo') contacto(l); l.etapa = p.p_etapa; l.etapa_cambio_at = at(0); if (p.p_etapa === 'prueba' || p.p_etapa === 'vendido') l.prueba = true; return { folio: l.folio }; },
  mv_asignar_lead: (p) => { const l = lead(p.p_lead); l.asesor_id = p.p_asesor; tareas.filter(t => t.lead_id === l.id).forEach(t => t.asesor_id = p.p_asesor); nota(l, 'Asignado a ' + nom(p.p_asesor)); return { folio: l.folio, asesor: nom(p.p_asesor) }; },
  mv_registrar_contacto: (p) => { const l = lead(p.p_lead); contacto(l); if (p.p_nota) nota(l, p.p_nota); return {}; },
  mv_crear_asesor: (p) => { if (!String(p.p_nombre).trim()) throw 'Escribe el nombre.'; asesores.push({ id: uid(), nombre: p.p_nombre.trim(), rol: p.p_rol || 'Asesor de ventas', marca: p.p_marca || '', agencia: AG, whatsapp: p.p_whatsapp, activo: true }); return { prefijo: 'EJ' }; },
  mv_seguimiento_agencia: () => segAgencia(), mv_seguimiento_asesor: (p) => seg(p.p_asesor),
  mv_digest_matutino_texto: (p) => { const s = seg(p.p_asesor); return `Buenos días, ${nom(p.p_asesor).split(' ')[0]}.\nPendientes de antes: ${s.arrastrados.length}\nSin contactar: ${s.sin_contactar.length}\nEsperan respuesta: ${s.esperando_respuesta.length}`; },
  mv_reporte: (p) => reporte(p),
  mv_posventa_panel: () => autos,
  mv_auto_guardar: (p) => { const a = autos.find(x => x.id === p.p_auto); Object.assign(a, p.p, { acepta_at: p.p.acepta ? a.acepta_at || at(0) : null }); return { proximo: a.proximo }; },
  mv_servicio_registrar: (p) => { const a = autos.find(x => x.id === p.p_auto); a.servicios.unshift({ tipo: p.p_tipo || 'Servicio', fecha: p.p_fecha || dia(0), km: p.p_km }); a.proximo = dia(180); return { proximo: a.proximo }; },
  mv_recompra_panel: () => recompra,
  mv_cliente_cumple: (p) => { recompra.find(c => c.lead_id === p.p_lead).cumpleanos = p.p_fecha; return {}; },
  mv_recompra_marcar: (p) => { const o = recompra.find(c => c.lead_id === p.p_lead).oportunidades.find(x => x.motivo === p.p_motivo); o.estado = p.p_estado; return {}; },
  mv_club_panel: () => club,
  mv_club_canjear: (p) => { const s = club.socios.find(x => x.lead_id === p.p_lead), pr = club.premios.find(x => x.id === p.p_premio); if (s.saldo < pr.puntos) throw 'No le alcanzan los puntos.'; s.saldo -= pr.puntos; s.movimientos.unshift({ fecha: at(0), puntos: -pr.puntos, concepto: pr.nombre }); return {}; },
  mv_club_referido: (p) => { const s = club.socios.find(x => x.lead_id === p.p_lead); s.saldo += 1000; s.ganados += 1000; s.movimientos.unshift({ fecha: at(0), puntos: 1000, concepto: 'Recomendó a ' + p.p_referido }); return {}; },
  mv_club_premio_guardar: (p) => { const x = club.premios.find(y => y.nombre === p.p_nombre); if (x) { if (p.p_activo === false) club.premios.splice(club.premios.indexOf(x), 1); } else { if (!p.p_nombre || !p.p_puntos) throw 'Falta nombre o puntos.'; club.premios.push({ id: uid(), nombre: p.p_nombre, puntos: p.p_puntos, agencia: AG, activo: true }); } return {}; },
  mv_creditos_panel: () => creditos,
  mv_credito_guardar: (p) => { let c = creditos.find(x => x.id === p.p_id); if (!c) { const l = lead(p.p.lead_id); c = { id: uid(), lead_id: l.id, cliente: l.nombre, folio: l.folio, asesor: nom(l.asesor_id), etapa: 'documentos', documentos: {}, historia: [], dias_sin_mover: 0 }; creditos.unshift(c); } Object.assign(c, p.p, { dias_sin_mover: 0 }); c.historia.unshift({ fecha: at(0), texto: 'Actualizada' }); return {}; },
  mv_seminuevos_panel: () => unidades,
  mv_unidad_guardar: (p) => { let u = unidades.find(x => x.id === p.p_id); if (!u) { if (!p.p.modelo) throw 'Escribe el modelo.'; u = U(uid(), p.p.modelo, 'por_llegar', 0, null, 0, null); unidades.unshift(u); } Object.assign(u, p.p); return {}; },
  mv_unidad_gasto: (p) => { const u = unidades.find(x => x.id === p.p_unidad); if (!p.p_monto) throw 'Escribe el monto.'; u.gastos += p.p_monto; u.detalle_gastos.unshift({ fecha: dia(0), concepto: p.p_concepto || '', monto: p.p_monto }); u.historia.unshift({ fecha: at(0), texto: 'Gasto: ' + (p.p_concepto || '') }); return {}; },
  mv_toma_a_inventario: () => { unidades.unshift(U(uid(), 'Sedán', 'por_llegar', 0, null, 0, null, { anio: 2018 })); return {}; },
};
const tablas = { mv_asesores: asesores, mv_leads: leads, mv_eventos: eventos, mv_envios: avisos, mv_tareas: tareas, mv_tomas: tomas, mv_agencias: [{ id: 'ag1', nombre: AG, estado: 'activa' }], mv_negocio_miembros: [{ agencia: AG }], mv_mensajes: [] };
const copia = (x) => x == null ? x : JSON.parse(JSON.stringify(x));
function consulta(tabla) {
  const filtros = []; let cambio = null, alta = null, tope = 0, orden = null;
  const q = {
    select: () => q, order: (c, o) => { orden = orden || [c, o && o.ascending === false ? -1 : 1]; return q; }, limit: (v) => { tope = v; return q; },
    eq: (c, v) => { if (c !== 'user_id') filtros.push(r => String(r[c]) === String(v)); return q; },
    in: (c, v) => { filtros.push(r => v.includes(r[c])); return q; }, is: (c, v) => { filtros.push(r => (r[c] ?? null) === v); return q; },
    gte: (c, v) => { filtros.push(r => r[c] >= v); return q; }, neq: (c, v) => { filtros.push(r => r[c] !== v); return q; }, or: () => q, ilike: () => q,
    update: (v) => { cambio = v; return q; }, insert: (v) => { alta = v; return q; },
    then: (ok, mal) => {
      let filas = tablas[tabla] || [];
      if (alta) { filas.push({ id: uid(), created_at: at(0), ...alta }); return Promise.resolve({ data: null, error: null }).then(ok, mal); }
      filas = filas.filter(r => filtros.every(f => f(r)));
      if (cambio) filas.forEach(r => Object.assign(r, cambio));
      if (orden) filas = [...filas].sort((a, b) => (a[orden[0]] > b[orden[0]] ? 1 : a[orden[0]] < b[orden[0]] ? -1 : 0) * orden[1]);
      return Promise.resolve({ data: copia(tope ? filas.slice(0, tope) : filas), error: null }).then(ok, mal);
    },
  };
  return q;
}
const rolDemo = location.hash === '#asesor' ? 'asesor' : 'gerente';
if (rolDemo === 'asesor') { tablas.mv_negocio_miembros = []; }
window.supabase = { createClient: () => ({
  from: (t) => t === 'mv_asesores' && rolDemo === 'asesor' ? asesorYo() : consulta(t),
  rpc: async (f, p) => { try { if (!rpc[f]) throw 'No disponible en este portal de muestra.'; return { data: copia(rpc[f](p || {})), error: null }; } catch (e) { return { data: null, error: { message: String(e) } }; } },
  auth: { getSession: async () => ({ data: { session: { user: { id: 'demo', email: rolDemo === 'asesor' ? 'Andrea Ríos' : 'Gerente de ejemplo' } } } }), onAuthStateChange: () => {}, signOut: async () => {} },
  functions: { invoke: async () => ({ data: null, error: { context: { json: async () => ({ error: 'No disponible en este portal de muestra.' }) } } }) },
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) },
}) };
/* El asesor lee su propio registro primero, y luego ve solo lo suyo. */
function asesorYo() { const q = consulta('mv_asesores'); const sel = q.select; q.select = (c) => { if (c === 'id,nombre,activo') { q.eq = () => q; q.limit = () => q; q.then = (ok, mal) => Promise.resolve({ data: [copia(asesores[0])], error: null }).then(ok, mal); } return sel(); }; return q; }
if (rolDemo === 'asesor') { const filtrar = (arr) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i].asesor_id !== 'as1') arr.splice(i, 1); }; [leads, tareas, eventos].forEach(filtrar); Object.keys(mensajes).forEach(k => { if (!lead(k)) delete mensajes[k]; }); asesores.splice(1); [recompra, creditos].forEach(a => { for (let i = a.length - 1; i >= 0; i--) if (!lead(a[i].lead_id)) a.splice(i, 1); }); club.socios = club.socios.filter(s => lead(s.lead_id)); }
window.DEMO_ROL = rolDemo;
let llegadas = 0;
window.llegaCliente = () => {
  if (llegadas) return { id: 'vivo', respuesta: RESPUESTA };
  llegadas++;
  leads.unshift({ ...L(99, 'Fernanda Gil', 'as1', 'SUV compacta', 'nuevo', 88, 2 * MIN, null), id: 'vivo', folio: 'EJ-1099' });
  eventos.push({ id: uid(), lead_id: 'vivo', asesor_id: 'as1', tipo: 'whatsapp_click', sesion: 'vivo', datos: {}, created_at: at(2 * MIN) });
  tareas.push(T(99, 'vivo', 'Primer contacto', 0));
  M('vivo', 'cliente', 'Hola, vi su anuncio. ¿Todavía tienen la SUV?', 2 * MIN);
  M('vivo', 'asistente', '¡Hola! Soy el asistente virtual de Andrea. ¿La buscas de contado o a crédito?', 100000, 'leido');
  M('vivo', 'cliente', 'A crédito. ¿Puedo probarla el sábado?', 40000);
  return { id: 'vivo', respuesta: RESPUESTA };
};
window.DEMO = { mensajes, M, lead, nom,
  noche: () => {
    if (!lead('noche')) {
      leads.unshift({ ...L(98, 'Diego Paz', 'as2', 'Sedán', 'nuevo', 70, 1 * MIN, null), id: 'noche', folio: 'EJ-1098' });
      M('noche', 'cliente', 'Hola, son casi las 12, ¿todavía contestan? Me interesa el sedán.', 50000);
      M('noche', 'asistente', '¡Hola! Soy el asistente virtual de Luis. Sí, dime. ¿Lo buscas de contado o a crédito?', 30000, 'entregado');
    }
    return 'noche';
  },
  sinContestar: () => { const l = lead('l2'); if (!eventos.some(e => e.id === 'sla')) eventos.push({ id: 'sla', lead_id: l.id, asesor_id: l.asesor_id, tipo: 'nota', sesion: null, datos: { texto: 'Aviso al gerente: más de 1 hora sin primer contacto' }, created_at: at(0) }); return l; },
};
const RESPUESTA = 'Hola Fernanda, soy Andrea. Claro que sí, ¿te queda el sábado a las 11 para la prueba de manejo?';
})();
