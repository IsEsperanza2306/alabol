// Conecta el WhatsApp de una agencia: canjea el código de Embedded Signup y guarda la conexión.
// Después dirige sus avisos a mv-webhook-agencias. NO registra números y NO envía mensajes. verify_jwt = true.
// Nunca suscribir sin esa dirección: mv-webhook-meta no distingue números y mezclaría a los clientes de la agencia con los de Alabol.
import { createClient } from "npm:@supabase/supabase-js@2";
import { activarReceptor, conectarConMeta, ErrorConexion, sigueConectado } from "./meta.ts";

const ORIGEN = "https://alabolcar.com.mx";
const APP_ID = "1633798228550303";
const WABA_ALABOL = "2086537705340299";
const VERSION_TEXTO = "2026-12-31"; // Cambiarla junto con el texto de motor/conectar/index.html
const cors = {
  "Access-Control-Allow-Origin": ORIGEN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const secreto = Deno.env.get("WA_ALABOL_APP_SECRET") ?? "";
  const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const uc = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false },
  });
  const { data: u } = await uc.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (!u?.user) return json({ error: "Entra a tu portal para continuar." }, 401);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Solicitud inválida" }, 400); }

  // El identificador de la configuración de Meta no es secreto: vive en mv_config. Sin él, la conexión está apagada.
  const { data: cfg } = await sb.from("mv_config").select("valor").eq("clave", "wa_config_id").maybeSingle();
  const configId = /^[0-9]{5,30}$/.test(String(cfg?.valor ?? "")) ? String(cfg!.valor) : "";
  if (b?.accion === "ajustes") return json({ app_id: APP_ID, config_id: configId, listo: Boolean(secreto && configId) });
  if (!["conectar", "activar", "revisar"].includes(b?.accion)) return json({ error: "Solicitud inválida" }, 400);
  if (!secreto || !configId) return json({ error: "La conexión todavía no está activada." }, 503);

  const agencia = String(b.agencia ?? "");
  const { data: mias, error: eMias } = await uc.rpc("mv_wa_mis_agencias");

  if (b.accion === "revisar") {
    if (eMias) return json({ error: "No se pudo revisar la conexión." }, 500);
    const { data: cs, error } = await sb.rpc("mv_wa_por_revisar", { p_agencias: mias ?? [] });
    if (error) { console.error("revisar", error.code); return json({ error: "No se pudo revisar la conexión." }, 500); }
    await Promise.all((cs ?? []).map(async (c: any) => {
      const activa = await sigueConectado(c.phone, c.token, { appSecret: secreto });
      if (activa !== null) await sb.rpc("mv_wa_revisada", { p_conexion: c.id, p_conectada_at: c.conectada_at, p_activa: activa });
    }));
    return json({ revisadas: (cs ?? []).length });
  }
  if (eMias || !(mias ?? []).includes(agencia)) return json({ error: "Solo la gerencia de la agencia puede conectar su WhatsApp." }, 403);

  if (b.accion === "activar") {
    const conexion = String(b.conexion ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(conexion)) return json({ error: "Solicitud inválida" }, 400);
    const { data: c, error } = await sb.rpc("mv_wa_activar", { p_conexion: conexion, p_agencia: agencia });
    if (error || !c?.token) return json({ error: "Ese número todavía no se puede activar." }, 409);
    const r = await activarReceptor(c, { appSecret: secreto, url: `${url}/functions/v1/mv-webhook-agencias`, wabaPropia: WABA_ALABOL });
    const sinHistorial = c.pedir_historial && (!r.suscrito || r.historial === "fallo");
    if (!r.suscrito || sinHistorial) await sb.rpc("mv_wa_activar_fallo", { p_conexion: conexion, p_suscripcion: !r.suscrito, p_historial: sinHistorial });
    if (!r.suscrito) return json({ error: "El número quedó conectado, pero Meta no activó la medición. Presiona Reintentar." }, 502);
    return json({ historial: r.historial });
  }

  const nombre = String(b.nombre ?? "").trim(), cargo = String(b.cargo ?? "").trim();
  if (b.acepto !== true || nombre.length < 3 || cargo.length < 3) return json({ error: "Falta tu nombre, tu cargo o aceptar la autorización." }, 400);
  const code = String(b.code ?? "");
  if (!code || code.length > 2000) return json({ error: "Meta no entregó la autorización. Inténtalo de nuevo." }, 400);

  try {
    const c = await conectarConMeta({ code, waba: b.waba_id, phone: b.phone_number_id }, { appId: APP_ID, appSecret: secreto, wabaPropia: WABA_ALABOL });
    const { error: eAut } = await sb.rpc("mv_wa_autorizar", {
      p_agencia: agencia, p_historial: b.historial === true, p_nombre: nombre, p_cargo: cargo, p_version: VERSION_TEXTO, p_usuario: u.user.id,
    });
    if (eAut) { console.error("autorizar", eAut.code); return json({ error: "No se pudo guardar la autorización. Inténtalo de nuevo." }, 500); }
    const { data: idConexion, error } = await sb.rpc("mv_wa_guardar", {
      p_agencia: agencia, p_waba: c.waba, p_phone: c.phone,
      p_business: /^[0-9]{5,30}$/.test(String(b.business_id ?? "")) ? String(b.business_id) : null,
      p_telefono: c.telefono, p_nombre: c.nombre, p_coexistencia: c.coexistencia,
      p_token: c.token, p_expira: c.expira, p_usuario: u.user.id,
    });
    if (error) {
      if (/OTRA_AGENCIA/.test(error.message)) return json({ error: "Ese WhatsApp ya está conectado a otra agencia." }, 409);
      console.error("guardar", error.code);
      return json({ error: "Meta autorizó, pero no se pudo guardar la conexión. Inténtalo de nuevo." }, 500);
    }
    return json({ id: idConexion, telefono: c.telefono, nombre: c.nombre, estado: c.coexistencia ? "conectada" : "falta_registro" });
  } catch (e) {
    if (e instanceof ErrorConexion) return json({ error: e.message }, 400);
    console.error("conectar", (e as Error).name);
    return json({ error: "No se pudo conectar. Inténtalo de nuevo." }, 500);
  }
});
