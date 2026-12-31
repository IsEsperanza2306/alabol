// Convierte los avisos de Meta en filas mínimas. El texto, los archivos y los nombres se descartan aquí.
export type Fila = { id: string; telefono: string; direccion: "entrante" | "saliente"; tipo: string; ts: number };
export type Lote = { waba: string; phone: string; historial: boolean; mensajes: Fila[]; progreso?: number; rechazado?: boolean };

const RUIDO = new Set(["reaction", "system", "edit", "revoke", "errors"]);
const tel = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^521(\d{10})$/, "52$1");

function fila(m: any, telefono: unknown, direccion: Fila["direccion"]): Fila | null {
  const ts = Number(m?.timestamp), t = tel(telefono), tipo = String(m?.type ?? "text");
  if (typeof m?.id !== "string" || !m.id || !t || !Number.isInteger(ts) || ts <= 0 || ts > 4102444800 || RUIDO.has(tipo)) return null;
  return { id: m.id.slice(0, 300), telefono: t, direccion, tipo, ts };
}
const limpias = (x: (Fila | null)[]) => x.filter((f): f is Fila => f !== null);
const lista = (v: any): any[] => Array.isArray(v) ? v : [];

export function leer(payload: any): Lote[] {
  const lotes: Lote[] = [];
  if (payload?.object !== "whatsapp_business_account") return lotes;
  for (const e of lista(payload.entry)) for (const ch of lista(e?.changes)) {
    const v = ch?.value ?? {}, base = { waba: String(e.id ?? ""), phone: String(v.metadata?.phone_number_id ?? "") };
    const propio = tel(v.metadata?.display_phone_number);
    if (!base.waba || !base.phone) continue;
    if (ch.field === "messages") {
      const mensajes = limpias(lista(v.messages).filter((m) => !m?.group_id).map((m) => fila(m, m?.from, "entrante")));
      if (mensajes.length) lotes.push({ ...base, historial: false, mensajes });
    } else if (ch.field === "smb_message_echoes") {
      const mensajes = limpias(lista(v.message_echoes).map((m) => fila(m, m?.to, "saliente")));
      if (mensajes.length) lotes.push({ ...base, historial: false, mensajes });
    } else if (ch.field === "history") {
      for (const h of lista(v.history)) {
        const mensajes = lista(h?.threads).flatMap((t) => limpias(lista(t?.messages).map((m) => fila(m, t.id, tel(m?.from) === propio ? "saliente" : "entrante"))));
        const p = Number(h?.metadata?.progress);
        lotes.push({ ...base, historial: true, mensajes, progreso: Number.isFinite(p) ? Math.trunc(p) : 0,
          rechazado: lista(h?.errors).some((x) => Number(x?.code) === 2593109) });
      }
      // Archivos recientes del historial: llegan aparte y solo completan el tipo.
      const sueltos = limpias([...lista(v.messages), ...lista(v.message_echoes)].map((m) =>
        tel(m?.from) === propio ? fila(m, m?.to, "saliente") : fila(m, m?.from, "entrante")));
      if (sueltos.length) lotes.push({ ...base, historial: true, mensajes: sueltos });
    }
  }
  return lotes;
}
