/* Registro corto de quien prueba el portal. Se puede saltar; con #presentar no aparece (para citas). */
const REG_URL = 'https://rgnunjngtsgqgvplawfr.supabase.co/rest/v1/mv_demo_registros';
const REG_KEY = 'sb_publishable_G6asVlNL8PHZamCS6r1_lQ_VeV-wsL3'; // llave publicable: solo permite insertar aquí
const regLee = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const regPon = (k) => { try { localStorage.setItem(k, '1'); } catch (e) {} };
if (location.hash === '#presentar') { window.name = 'presentar'; history.replaceState(null, '', location.pathname); }
const sinRegistro = () => window.name === 'presentar' || regLee('mvdemo');
let regPedido = false, regVistas = 0;
function pedirRegistro(yaQuiere) {
  if (document.querySelector('.reg')) return;
  if (!yaQuiere && (regPedido || sinRegistro())) return;
  if (!yaQuiere && (document.querySelector('.tour') || /INPUT|TEXTAREA/.test(document.activeElement?.tagName))) return void setTimeout(pedirRegistro, 8000);
  regPedido = true;
  const d = document.createElement('div'); d.className = 'reg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Registro');
  d.innerHTML = `<form id="regF"><b>¿Te lo mostramos con tus clientes?</b><p>Déjanos tus datos y te escribimos. Puedes seguir probando sin registrarte.</p>
    <div class="regT" role="radiogroup" aria-label="¿Qué eres?">${[['agencia', 'Agencia'], ['lote', 'Lote de autos'], ['asesor', 'Asesor']].map(([v, t]) => `<label><input type="radio" name="regT" value="${v}" required><span>${t}</span></label>`).join('')}</div>
    <input type="text" id="regN" required minlength="2" maxlength="80" placeholder="Tu nombre" autocomplete="name" aria-label="Tu nombre">
    <input type="tel" id="regW" required placeholder="WhatsApp (10 dígitos)" autocomplete="tel-national" inputmode="numeric" aria-label="WhatsApp a 10 dígitos">
    <input type="text" id="regA" maxlength="120" placeholder="Agencia o lote (opcional)" autocomplete="organization" aria-label="Agencia o lote">
    <div id="regMsg" class="msg bad hide"></div>
    <div class="row" style="margin:0"><button type="button" class="btn" id="regNo">Ahora no</button><span class="sp"></span><button class="btn pri" id="regSi">Enviar</button></div>
    <small>Usamos tus datos solo para contactarte sobre el Motor de ventas. <a href="https://alabolcar.com.mx/aviso-privacidad.html" target="_blank" rel="noopener">Aviso de privacidad</a></small></form>`;
  document.body.append(d);
  const cerrar = () => d.remove();
  $('regNo').onclick = cerrar;
  d.querySelectorAll('[name=regT]').forEach(i => i.onchange = () => $('regA').placeholder = { agencia: 'Nombre de la agencia (opcional)', lote: 'Nombre del lote (opcional)', asesor: 'Dónde vendes (opcional)' }[i.value]);
  $('regF').onsubmit = async (e) => {
    e.preventDefault();
    const w = $('regW').value.replace(/\D/g, '').slice(-10), mal = (t) => { $('regMsg').textContent = t; $('regMsg').classList.remove('hide'); $('regSi').disabled = false; };
    if (w.length !== 10) return mal('Escribe tu WhatsApp a 10 dígitos.');
    $('regSi').disabled = true;
    /* Solo el sitio oficial guarda; en cualquier vista previa no se envía nada. */
    if (!/(^|\.)alabolcar\.com\.mx$/.test(location.hostname)) { cerrar(); return toast('Vista previa: aquí no se guardan datos.'); }
    try {
      const r = await fetch(REG_URL, { method: 'POST', headers: { apikey: REG_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ nombre: $('regN').value.trim(), whatsapp: w, agencia: $('regA').value.trim() || null, tipo: d.querySelector('[name=regT]:checked').value }) });
      if (!r.ok) throw 0;
      regPon('mvdemo'); cerrar(); toast('Gracias. Te escribimos pronto.');
    } catch (x) { mal('No se pudo enviar. Intenta de nuevo.'); }
  };
}
/* Se pide después de explorar: a la tercera pantalla o a los 45 segundos, lo que pase primero. */
if (!sinRegistro()) {
  document.addEventListener('click', (e) => { if (e.target.closest('#nav [data-s], #subnav [data-t], .simev [data-ev]') && ++regVistas === 3) setTimeout(pedirRegistro, 1500); }, true);
  setTimeout(pedirRegistro, 45000);
}
$('dQuiero').onclick = () => pedirRegistro(true);
if (location.hash === '#registro') { history.replaceState(null, '', location.pathname); setTimeout(() => pedirRegistro(true), 400); }
