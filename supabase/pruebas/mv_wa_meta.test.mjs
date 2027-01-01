// node --experimental-strip-types --test supabase/pruebas/mv_wa_meta.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { activarReceptor, conectarConMeta, ErrorConexion, sigueConectado } from '../functions/mv-wa-conectar/meta.ts';
import { leer } from '../functions/mv-webhook-agencias/leer.ts';
const A = { appId: '1633798228550303', appSecret: 's3creto', wabaPropia: '2086537705340299' };
const W = '111111111', P = '222222222';
const base = () => ({
  canje: { access_token: 'TOK' },
  revision: { data: { is_valid: true, app_id: A.appId, expires_at: 1900000000, scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'], granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: [W] }] } },
  numeros: { data: [{ id: P, display_phone_number: '+52 55 1234 5678', verified_name: 'Agencia', is_on_biz_app: true }] },
});
const correr = (r, d = { code: 'C', waba: W, phone: P }) => { const urls = [];
  const f = async (u) => { urls.push(String(u)); const k = /access_token\?/.test(u) ? 'canje' : /debug_token/.test(u) ? 'revision' : 'numeros'; const j = r[k]; return new Response(JSON.stringify(j), { status: j.error ? 400 : 200 }); };
  return conectarConMeta(d, { ...A, f }).then((c) => ({ c, urls })); };
const falla = (r, d, re) => assert.rejects(correr(r, d), (e) => e instanceof ErrorConexion && re.test(e.message) && !/TOK|s3creto/.test(e.message));

test('conecta y devuelve lo que Meta confirma', async () => { const { c, urls } = await correr(base());
  assert.equal(c.phone, P); assert.equal(c.coexistencia, true); assert.equal(c.expira, '2030-03-17T17:46:40.000Z'); assert.match(urls[2], /appsecret_proof=[0-9a-f]{64}/); });
test('deduce la cuenta y el número si el navegador no los manda', async () => { const { c } = await correr(base(), { code: 'C' }); assert.equal(c.waba, W); assert.equal(c.phone, P); });
test('token sin vencimiento', async () => { const r = base(); r.revision.data.expires_at = 0; assert.equal((await correr(r)).c.expira, null); });
test('número nuevo queda sin coexistencia', async () => { const r = base(); r.numeros.data[0].is_on_biz_app = false; assert.equal((await correr(r)).c.coexistencia, false); });
test('código vencido', () => { const r = base(); r.canje = { error: { code: 100 } }; return falla(r, undefined, /venció/); });
test('token de otra app', () => { const r = base(); r.revision.data.app_id = '9'; return falla(r, undefined, /no es válida/); });
test('faltó un permiso', () => { const r = base(); r.revision.data.scopes = ['whatsapp_business_management']; return falla(r, undefined, /permiso/); });
test('cuenta que no compartieron', () => falla(base(), { code: 'C', waba: '333333333', phone: P }, /no fue compartida/));
test('cuenta central de Alabol', () => { const r = base(); r.revision.data.granular_scopes[0].target_ids = [A.wabaPropia]; return falla(r, { code: 'C' }, /cuenta de Alabol/); });
test('número de otra cuenta', () => falla(base(), { code: 'C', waba: W, phone: '444444444' }, /qué número/));
test('identificador malicioso no llega a la dirección', async () => { const { urls } = await correr(base(), { code: 'C', waba: '../me', phone: P }); assert.ok(!urls.some((u) => u.includes('../'))); });

const act = async (resp, c = {}, a = {}) => { const ll = [];
  const f = async (u, o) => { ll.push([String(u), JSON.parse(o.body)]); const r = resp[ll.length - 1]; if (r === 'red') throw new Error('x'); return new Response(JSON.stringify(r === 200 ? { success: true } : { error: { code: 1 } }), { status: r }); };
  return { r: await activarReceptor({ waba: W, phone: P, token: 'TOK', pedir_historial: true, ...c }, { appSecret: 's', url: 'https://x/functions/v1/mv-webhook-agencias', wabaPropia: A.wabaPropia, f, ...a }), ll }; };
test('activa con dirección propia y luego pide el historial', async () => { const { r, ll } = await act([200, 200]);
  assert.deepEqual(r, { suscrito: true, historial: 'pedido' }); assert.match(ll[0][0], /111111111\/subscribed_apps/); assert.match(ll[0][1].override_callback_uri, /mv-webhook-agencias$/); assert.match(ll[0][1].verify_token, /^[0-9a-f]{64}$/); assert.deepEqual(ll[1][1], { messaging_product: 'whatsapp', sync_type: 'history' }); });
test('sin permiso no pide historial', async () => { const { r, ll } = await act([200], { pedir_historial: false }); assert.equal(ll.length, 1); assert.equal(r.historial, 'no'); });
test('nunca suscribe la cuenta central ni usa el receptor central', async () => {
  assert.equal((await act([], { waba: A.wabaPropia })).ll.length, 0); assert.equal((await act([], {}, { url: 'https://x/functions/v1/mv-webhook-meta' })).ll.length, 0); });
test('si falla la suscripción no pide historial', async () => { const { r, ll } = await act([400]); assert.equal(r.suscrito, false); assert.equal(ll.length, 1); });
test('historial rechazado se puede repetir; sin respuesta se da por pedido', async () => { assert.equal((await act([200, 400])).r.historial, 'fallo'); assert.equal((await act([200, 'red'])).r.historial, 'pedido'); });

const meta = { display_phone_number: '5215511112222', phone_number_id: P };
const aviso = (field, value) => ({ object: 'whatsapp_business_account', entry: [{ id: W, changes: [{ field, value: { metadata: meta, ...value } }] }] });
const M = (from, id, x = {}) => ({ from, id, timestamp: '1798700000', type: 'text', text: { body: 'SECRETO' }, ...x });
test('mensaje del cliente y respuesta desde la app', () => {
  const a = leer(aviso('messages', { contacts: [{ profile: { name: 'SECRETO' } }], messages: [M('5215599998888', 'a'), M('5215599998888', 'b', { type: 'reaction' }), M('5215599998888', 'g', { group_id: 'x' })] }));
  assert.deepEqual(a, [{ waba: W, phone: P, historial: false, mensajes: [{ id: 'a', telefono: '525599998888', direccion: 'entrante', tipo: 'text', ts: 1798700000 }] }]);
  const e = leer(aviso('smb_message_echoes', { message_echoes: [M('5215511112222', 'c', { to: '5215599998888' })] }));
  assert.equal(e[0].mensajes[0].direccion, 'saliente'); assert.equal(e[0].mensajes[0].telefono, '525599998888'); });
test('historial: sentido, avance y sin contenido', () => {
  const h = leer(aviso('history', { history: [{ metadata: { phase: 1, chunk_order: 2, progress: 55 }, threads: [{ id: '5215599998888', messages: [M('5215599998888', 'a'), M('525511112222', 'b')] }] }] }));
  assert.deepEqual(h[0].mensajes.map((m) => m.direccion), ['entrante', 'saliente']); assert.equal(h[0].progreso, 55); assert.ok(!JSON.stringify(h).includes('SECRETO')); });
test('historial no compartido', () => { const h = leer(aviso('history', { history: [{ errors: [{ code: 2593109 }] }] })); assert.equal(h[0].rechazado, true); });
test('avisos raros no rompen', () => { for (const x of [null, {}, { object: 'page' }, aviso('messages', { messages: 'x' }), aviso('history', { history: [null, { threads: [{}] }] }), aviso('messages', { messages: [M('', 'z'), M('52', 'z', { timestamp: 'x' })] })]) assert.doesNotThrow(() => leer(x)); });

test('sigue conectado: solo cambia con una respuesta clara', async () => {
  const ver = (j, st = 200) => sigueConectado(P, 'TOK', { appSecret: 's', f: async () => { if (j === 'red') throw new Error('x'); return new Response(typeof j === 'string' ? j : JSON.stringify(j), { status: st }); } });
  assert.equal(await ver({ is_on_biz_app: true, platform_type: 'CLOUD_API' }), true);
  assert.equal(await ver({ is_on_biz_app: true, platform_type: 'NOT_APPLICABLE' }), false); assert.equal(await ver({ is_on_biz_app: false, platform_type: 'CLOUD_API' }), false);
  for (const e of [{ code: 190 }, { code: 100, error_subcode: 33 }, { code: 200 }]) assert.equal(await ver({ error: e }, 400), false);
  for (const e of [{ code: 2 }, { code: 4 }, { code: 100 }]) assert.equal(await ver({ error: e }, 400), null);
  assert.equal(await ver('red'), null); assert.equal(await ver('<html>', 502), null); assert.equal(await ver({ id: P }), null); });
