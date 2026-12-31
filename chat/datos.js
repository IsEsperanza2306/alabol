/* Datos reales (Supabase). Usa las mismas funciones y permisos del portal: cada asesor ve solo sus clientes. */
window.API = (() => {
  const sb = supabase.createClient('https://rgnunjngtsgqgvplawfr.supabase.co', 'sb_publishable_G6asVlNL8PHZamCS6r1_lQ_VeV-wsL3', { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); return { data, error: error && error.message }; };
  const API = {
    yo: null,
    async sesion() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return false;
      if (!API.yo) {
        try { await sb.rpc('mv_reclamar_invitacion'); } catch (e) {}
        const a = await sb.from('mv_asesores').select('nombre').eq('user_id', data.session.user.id).eq('activo', true).limit(1);
        const adm = await sb.rpc('mv_soy_admin');
        API.yo = a.data?.[0] || (adm.data ? { nombre: 'Administrador', admin: true } : null);
      }
      return true;
    },
    async entrar(u, p) {
      if (u.includes('@')) { const { error } = await sb.auth.signInWithPassword({ email: u, password: p }); return error && 'No se pudo entrar. Revisa tus datos.'; }
      const { data, error } = await sb.functions.invoke('mv-pin-login', { body: { usuario: u, pin: p } });
      if (error) { try { return (await error.context.json()).error; } catch (e) { return 'No se pudo entrar. Revisa tu conexión.'; } }
      const r = await sb.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
      return r.error && r.error.message;
    },
    async google() {
      // Google regresa sin el #cliente: se guarda para abrir el mismo chat al volver
      try { localStorage.setItem('chat:volver', location.hash.slice(1)); } catch (e) {}
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
      return error && 'Google no está disponible.';
    },
    async salir() { await sb.auth.signOut(); API.yo = null; },
    async lista() { const r = await rpc('mv_atencion', { p_agencia: null, p_dias: 30 }); return { data: r.data?.conversaciones || [], error: r.error }; },
    async cliente(id) {
      const { data, error } = await sb.from('mv_leads').select('id,folio,nombre,modelo,version,color,pago,cuando,prueba,etapa').eq('id', id).maybeSingle();
      return { data, error: error ? error.message : data ? null : 'sin permiso' };
    },
    conversacion: (id) => rpc('mv_conversacion', { p_lead: id }),
    responder: (id, texto, llave) => rpc('mv_responder', { p_lead: id, p_texto: texto, p_llave: llave }),
    etapa: (id, etapa, motivo) => rpc('mv_mover_etapa', { p_lead: id, p_etapa: etapa, p_motivo: motivo }),
    async retomarDatos(id) { const r = await rpc('mv_retomar_datos', { p_lead: id }); return r.error ? null : r.data; },
    retomar: (id, llave) => rpc('mv_retomar', { p_lead: id, p_llave: llave })
  };
  return API;
})();
