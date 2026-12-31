// node --experimental-strip-types --test supabase/pruebas/mv_wa_meta.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { conectarConMeta, ErrorConexion } from '../functions/mv-wa-conectar/meta.ts';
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
