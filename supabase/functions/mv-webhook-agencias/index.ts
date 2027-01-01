// Recibe los mensajes de los números de cada agencia. Aparte de mv-webhook-meta, que sigue atendiendo solo al número central.
// No contesta, no crea clientes y no guarda contenido. verify_jwt = false: la seguridad es la firma de Meta.
import { createClient } from "npm:@supabase/supabase-js@2";
import { leer } from "./leer.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SECRETO = Deno.env.get("WA_ALABOL_APP_SECRET") ?? "";

// La misma comprobación sirve para la firma de cada aviso y para el código de verificación, que mv-wa-conectar deriva del secreto.
async function firmaValida(raw: string, h: string): Promise<boolean> {
  const hex = /^sha256=([0-9a-f]{64})$/.exec(h)?.[1];
  if (!SECRETO || !hex) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRETO), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", k, Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16)), new TextEncoder().encode(raw));
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    return q.get("hub.mode") === "subscribe" && await firmaValida("mv-webhook-agencias", "sha256=" + (q.get("hub.verify_token") ?? ""))
      ? new Response(q.get("hub.challenge") ?? "") : new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const raw = await req.text();
  if (!(await firmaValida(raw, req.headers.get("x-hub-signature-256") ?? ""))) return new Response("Unauthorized", { status: 401 });
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response("OK"); }

  for (const l of leer(payload)) {
    // Con error se responde 500 y Meta reintenta; lo ya guardado no se duplica.
    for (let i = 0; i < l.mensajes.length; i += 1000) {
      const { error } = await sb.rpc("mv_wa_recibir", { p_waba: l.waba, p_phone: l.phone, p_mensajes: l.mensajes.slice(i, i + 1000), p_historial: l.historial });
      if (error) { console.error("recibir", error.code); return new Response("error", { status: 500 }); }
    }
    if (l.progreso !== undefined) {
      const { error } = await sb.rpc("mv_wa_historial_avance", { p_waba: l.waba, p_phone: l.phone, p_progreso: l.progreso, p_rechazado: l.rechazado ?? false });
      if (error) { console.error("avance", error.code); return new Response("error", { status: 500 }); }
    }
  }
  return new Response("OK");
});
