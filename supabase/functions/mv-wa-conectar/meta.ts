// Canje y comprobación de una conexión de Embedded Signup. Sin dependencias, para poder probarlo.
export const GRAPH = "https://graph.facebook.com/v26.0";
const PERMISOS = ["whatsapp_business_management", "whatsapp_business_messaging"];

export class ErrorConexion extends Error {}

export type Conexion = {
  waba: string; phone: string; telefono: string | null; nombre: string | null;
  coexistencia: boolean; token: string; expira: string | null;
};
type Datos = { code: string; waba?: string; phone?: string };
type Ajustes = { appId: string; appSecret: string; wabaPropia: string; f?: typeof fetch };

const id = (v: unknown) => /^[0-9]{5,30}$/.test(String(v ?? "")) ? String(v) : "";

async function prueba(token: string, secreto: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const m = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(token)));
  return Array.from(m, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function conectarConMeta(d: Datos, a: Ajustes): Promise<Conexion> {
  const f = a.f ?? fetch;
  // Los mensajes de error de Meta van al registro sin URL, código ni token.
  const pedir = async (paso: string, url: string, token?: string) => {
    let r: Response;
    try {
      r = await f(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(12000) });
    } catch {
      throw new ErrorConexion("Meta no respondió. Inténtalo de nuevo.");
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) {
      console.error("meta", paso, r.status, j.error?.code ?? "", j.error?.error_subcode ?? "", j.error?.fbtrace_id ?? "");
      throw new ErrorConexion(paso === "canje"
        ? "La autorización de Meta venció. Presiona el botón otra vez."
        : "Meta no dejó leer la cuenta de WhatsApp. Inténtalo de nuevo y acepta todos los permisos.");
    }
    return j;
  };

  // 1. Canje. El código dura 30 segundos, por eso va primero.
  const canje = await pedir("canje", `${GRAPH}/oauth/access_token?` +
    new URLSearchParams({ client_id: a.appId, client_secret: a.appSecret, code: d.code }));
  const token = String(canje.access_token ?? "");
  if (!token) throw new ErrorConexion("Meta no entregó la autorización. Inténtalo de nuevo.");

  // 2. ¿El token es de nuestra app, sigue vigente y qué cuentas compartieron?
  const info = (await pedir("revision", `${GRAPH}/debug_token?` + new URLSearchParams({ input_token: token }), `${a.appId}|${a.appSecret}`)).data ?? {};
  if (!info.is_valid || String(info.app_id) !== a.appId) throw new ErrorConexion("La autorización no es válida para Alabol.");
  const permisos: any[] = info.granular_scopes ?? [];
  if (PERMISOS.some((p) => !(info.scopes ?? []).includes(p) && !permisos.some((x) => x.scope === p))) {
    throw new ErrorConexion("Faltó aceptar un permiso de WhatsApp. Inténtalo de nuevo y acepta todos.");
  }
  const cuentas: string[] = (permisos.find((x) => x.scope === PERMISOS[0])?.target_ids ?? []).map(String);

  // 3. La cuenta que dice el navegador debe estar entre las que Meta confirma.
  const waba = id(d.waba) || (cuentas.length === 1 ? id(cuentas[0]) : "");
  if (!waba) throw new ErrorConexion("No supimos qué cuenta de WhatsApp conectar. Repite el proceso y elige una sola.");
  if (waba === a.wabaPropia) throw new ErrorConexion("Esa es la cuenta de Alabol. Elige la de la agencia.");
  if (cuentas.length && !cuentas.includes(waba)) throw new ErrorConexion("Esa cuenta de WhatsApp no fue compartida con Alabol.");

  // 4. Con el token de la agencia: ¿ese número pertenece a esa cuenta?
  const firma = await prueba(token, a.appSecret);
  const campos = "id,display_phone_number,verified_name,is_on_biz_app,platform_type";
  const numeros: any[] = (await pedir("numeros", `${GRAPH}/${waba}/phone_numbers?` +
    new URLSearchParams({ fields: campos, limit: "100", appsecret_proof: firma }), token)).data ?? [];
  const pedido = id(d.phone);
  const n = pedido ? numeros.find((x) => String(x.id) === pedido) : numeros.length === 1 ? numeros[0] : null;
  if (!n) {
    throw new ErrorConexion(numeros.length
      ? "No supimos qué número conectar. Repite el proceso y elige uno solo."
      : "La cuenta quedó sin número. Repite el proceso y agrega el número de trabajo.");
  }

  const exp = Number(info.expires_at ?? 0);
  return {
    waba, phone: String(n.id), telefono: n.display_phone_number ?? null, nombre: n.verified_name ?? null,
    coexistencia: n.is_on_biz_app === true, token, expira: exp > 0 ? new Date(exp * 1000).toISOString() : null,
  };
}

// Dirige los avisos de ESTA cuenta al receptor de agencias (nunca al del número central) y pide el historial si hay permiso.
// Devuelve qué falló para poder deshacerlo. Sin respuesta de Meta, el historial se da por pedido: solo se permite una vez.
export async function activarReceptor(
  c: { waba: string; phone: string; token: string; pedir_historial: boolean },
  a: { appSecret: string; url: string; wabaPropia: string; f?: typeof fetch },
): Promise<{ suscrito: boolean; historial: "no" | "pedido" | "fallo" }> {
  if (c.waba === a.wabaPropia || !a.url.endsWith("/mv-webhook-agencias")) return { suscrito: false, historial: "no" };
  const f = a.f ?? fetch, firma = await prueba(c.token, a.appSecret);
  const enviar = async (paso: string, ruta: string, body: unknown): Promise<boolean | null> => {
    try {
      const r = await f(`${GRAPH}/${ruta}?appsecret_proof=${firma}`, {
        method: "POST", headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && !j.error) return true;
      console.error("meta", paso, r.status, j.error?.code ?? "", j.error?.fbtrace_id ?? "");
      return r.status >= 500 ? null : false;
    } catch { return null; }
  };
  if (!(await enviar("suscribir", `${c.waba}/subscribed_apps`, { override_callback_uri: a.url, verify_token: await prueba("mv-webhook-agencias", a.appSecret) }))) return { suscrito: false, historial: "no" };
  if (!c.pedir_historial) return { suscrito: true, historial: "no" };
  const h = await enviar("historial", `${c.phone}/smb_app_data`, { messaging_product: "whatsapp", sync_type: "history" });
  return { suscrito: true, historial: h === false ? "fallo" : "pedido" };
}

// ¿El número sigue conectado? true o false solo si Meta lo dice con claridad; null si falló la consulta (no se cambia nada).
export async function sigueConectado(phone: string, token: string, a: { appSecret: string; f?: typeof fetch }): Promise<boolean | null> {
  try {
    const q = new URLSearchParams({ fields: "is_on_biz_app,platform_type", appsecret_proof: await prueba(token, a.appSecret) });
    const r = await (a.f ?? fetch)(`${GRAPH}/${phone}?${q}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    if (j.error) {
      const c = Number(j.error.code), sinAcceso = c === 190 || c === 10 || c === 200 || (c === 100 && Number(j.error.error_subcode) === 33);
      console.error("meta", "sigue", r.status, c, j.error.error_subcode ?? "", j.error.fbtrace_id ?? "");
      return sinAcceso ? false : null;
    }
    if (!r.ok || typeof j.is_on_biz_app !== "boolean" || !j.platform_type) return null;
    return j.is_on_biz_app && j.platform_type === "CLOUD_API";
  } catch { return null; }
}
