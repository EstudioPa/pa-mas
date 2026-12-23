/* PA+ · capa que reemplaza a Claude: base de datos, archivos, usuarios y descargas con Firebase.
   index.html sigue llamando a window.claude.use('db' | 'assets' | 'user' | 'downloads' | ...). */
(() => {
  'use strict';
  const CFG = window.PA_CONFIG || {};
  const listo = CFG.firebase && CFG.firebase.projectId && CFG.firebase.projectId !== 'PENDIENTE';
  const PA = window.PA = { isPWA: true, rol: null, uid: null, maestroId: null };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Service worker (app instalable + fotos /_blob/) ----------
  let swListo = null;
  if ('serviceWorker' in navigator) swListo = navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).catch(() => null);
  const mapaBlobs = {};
  function enviarMapa(){ if (swListo) swListo.then(r => { const sw = navigator.serviceWorker.controller || (r && r.active); if (sw) sw.postMessage({ tipo: 'blobs', mapa: mapaBlobs }); }); }
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.tipo === 'pideBlobs') enviarMapa(); });

  // ---------- Pantalla de entrada ----------
  const css = `
#paGate{position:fixed;inset:0;z-index:99999;background:#151311;color:#f3efe8;font-family:Montserrat,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;overflow:auto}
#paGate .bx{width:100%;max-width:420px;display:grid;gap:14px;text-align:center}
#paGate img{height:48px;margin:0 auto 8px}
#paGate h1{font-size:26px;margin:0}#paGate p{margin:0;color:#c9c2b6;line-height:1.45}
#paGate button{min-height:60px;border-radius:16px;border:0;font:600 18px Montserrat,system-ui,sans-serif;background:#B59B82;color:#151311;cursor:pointer}
#paGate button.alt{background:#2a2622;color:#f3efe8}#paGate button.lk{background:none;color:#B59B82;min-height:44px;font-size:15px;text-decoration:underline}
#paGate input,#paGate select{min-height:54px;border-radius:14px;border:1px solid #4a443d;background:#1f1c19;color:#f3efe8;font:500 17px Montserrat,system-ui,sans-serif;padding:0 14px}
#paGate video{width:100%;border-radius:16px;background:#000;max-height:50vh;object-fit:cover}
#paGate .st{min-height:22px;color:#e9c46a}`;
  let gate = null;
  function pantalla(html){
    if (!gate) { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); gate = document.createElement('div'); gate.id = 'paGate'; document.body.appendChild(gate); }
    gate.innerHTML = `<div class="bx"><img src="/logo-pa.png?v3" alt="PA+">${html}</div>`;
    return gate;
  }
  function cerrarGate(){ if (gate) { gate.remove(); gate = null; } }

  if (!listo) {
    window.claude = { use: async () => null };
    document.addEventListener('DOMContentLoaded', () => pantalla('<h1>PA+</h1><p>La app todavía no está conectada a su base de datos. Falta completar config.js con los datos del proyecto Firebase.</p>'));
    return;
  }

  firebase.initializeApp(CFG.firebase);
  const auth = firebase.auth(), fs = firebase.firestore(), st = firebase.storage();
  if (CFG.emulador && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); fs.useEmulator('127.0.0.1', 8080); st.useEmulator('127.0.0.1', 9199); }
  try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (_) {}
  try { fs.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch (_) {}
  const esJefeEmail = u => !!(u && u.email && (CFG.jefes || []).map(x => x.toLowerCase()).includes(u.email.toLowerCase()));

  // ---------- Quién es este celular ----------
  let resolverListo; const autorizado = new Promise(r => { resolverListo = r; });
  let quitarEscucha = null;

  auth.getRedirectResult().catch(() => {});
  auth.onAuthStateChanged(async u => {
    if (!u) { try { await auth.signInAnonymously(); } catch (e) { pantalla('<h1>Sin conexión</h1><p>Conéctate a internet la primera vez que abres PA+.</p>'); } return; }
    PA.uid = u.uid;
    if (esJefeEmail(u)) { PA.rol = 'jefe'; await guardarPerfil(u.displayName || u.email); cerrarGate(); resolverListo(); return; }
    if (quitarEscucha) quitarEscucha();
    quitarEscucha = fs.doc('dispositivos/' + u.uid).onSnapshot(s => {
      const d = s.exists ? s.data() : null;
      if (d && d.activo) {
        PA.rol = d.rol || 'maestro'; PA.maestroId = d.maestroId || null; PA.obras = Array.isArray(d.obras) ? d.obras : [];
        if (gate) { // recién autorizado: esperar sus obras y abrir limpio
          pantalla('<h1>¡Listo!</h1><p>Este celular quedó autorizado. Entrando a PA+…</p>');
          const fin = () => location.reload();
          if (PA.rol === 'maestro') { const t = setTimeout(fin, 15000); fs.doc('asignaciones/' + u.uid).onSnapshot(a => { if (a.exists) { clearTimeout(t); setTimeout(fin, 600); } }, () => {}); } else setTimeout(fin, 1200);
          return;
        }
        resolverListo(); return;
      }
      if (d && d.activo === false) { mostrarQuitado(); return; }
      mostrarEntrada();
    }, () => mostrarEntrada());
  });

  async function guardarPerfil(nombre){ try { await fs.doc('perfiles/' + auth.currentUser.uid).set({ name: String(nombre || '').slice(0, 80) }, { merge: true }); } catch (_) {} }

  function mostrarQuitado(){
    pantalla('<h1>Acceso quitado</h1><p>Este celular ya no está autorizado. Pídele al Jefe que lo vuelva a autorizar.</p><button id="paPed">Pedir acceso de nuevo</button>');
    gate.querySelector('#paPed').onclick = mostrarPedir;
  }

  async function mostrarEntrada(){
    let sol = null; try { const s = await fs.doc('solicitudes/' + auth.currentUser.uid).get(); sol = s.exists ? s.data() : null; } catch (_) {}
    if (sol) {
      pantalla(`<h1>Esperando al Jefe</h1><p>Pediste acceso como <b>${esc(sol.nombre || '')}</b>. Cuando el Jefe lo apruebe, PA+ se abre sola.</p><button id="paQr">Escanear código del Jefe</button><button class="lk" id="paOtra">Cambiar mi nombre</button>`);
      gate.querySelector('#paQr').onclick = escanear; gate.querySelector('#paOtra').onclick = mostrarPedir;
      return;
    }
    pantalla(`<h1>Bienvenido a PA+</h1><p>Para usar la app, el Jefe tiene que autorizar este celular.</p>
<button id="paQr">Escanear código del Jefe</button><button class="alt" id="paPed">Pedir acceso</button><button class="lk" id="paJefe">Soy Jefe: entrar con Google</button>`);
    gate.querySelector('#paQr').onclick = escanear; gate.querySelector('#paPed').onclick = mostrarPedir; gate.querySelector('#paJefe').onclick = entrarJefe;
  }

  function mostrarPedir(){
    pantalla(`<h1>Pedir acceso</h1><input id="paNom" placeholder="Tu nombre y apellido" autocomplete="name"><select id="paTipo"><option value="maestro">Soy maestro</option><option value="cliente">Soy cliente</option><option value="contador">Soy el contador</option></select><button id="paEnv">Enviar</button><div class="st" id="paSt"></div><button class="lk" id="paVol">Volver</button>`);
    gate.querySelector('#paVol').onclick = mostrarEntrada;
    gate.querySelector('#paEnv').onclick = async () => {
      const nom = gate.querySelector('#paNom').value.trim(), tipo = gate.querySelector('#paTipo').value;
      if (!nom) { gate.querySelector('#paSt').textContent = 'Escribe tu nombre.'; return; }
      try { await fs.doc('solicitudes/' + auth.currentUser.uid).set({ tipo, nombre: nom.slice(0, 80), fecha: new Date().toISOString(), dispositivo: navigator.userAgent.slice(0, 160) }); await guardarPerfil(nom); mostrarEntrada(); }
      catch (_) { gate.querySelector('#paSt').textContent = 'No se pudo enviar. Revisa tu internet.'; }
    };
  }

  async function entrarJefe(){
    const p = new firebase.auth.GoogleAuthProvider();
    try { await auth.signInWithPopup(p); } catch (e) { try { await auth.signInWithRedirect(p); } catch (_) {} }
  }

  // QR: el Jefe muestra «PA+:INV:<código>», el maestro lo escanea con la cámara dentro de la app.
  async function escanear(){
    pantalla('<h1>Apunta al código</h1><p>Pídele al Jefe que abra tu ficha y toque «Autorizar celular».</p><video id="paVid" playsinline muted></video><div class="st" id="paSt"></div><button class="lk" id="paVol">Volver</button>');
    const vid = gate.querySelector('#paVid'), stEl = gate.querySelector('#paSt'); let stream = null, vivo = true;
    const parar = () => { vivo = false; if (stream) stream.getTracks().forEach(t => t.stop()); };
    gate.querySelector('#paVol').onclick = () => { parar(); mostrarEntrada(); };
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); vid.srcObject = stream; await vid.play(); }
    catch (_) { stEl.textContent = 'No se pudo abrir la cámara. Permite la cámara o usa «Pedir acceso».'; return; }
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
    const paso = async () => {
      if (!vivo) return;
      if (vid.videoWidth) { c.width = vid.videoWidth; c.height = vid.videoHeight; ctx.drawImage(vid, 0, 0); const r = window.jsQR && jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
        if (r && /^PA\+:INV:[A-Za-z0-9]{12,40}$/.test(r.data)) { parar(); stEl.textContent = 'Código leído, autorizando…'; await reclamar(r.data.slice(8)); return; } }
      requestAnimationFrame(paso);
    };
    paso();
  }
  async function reclamar(tok){
    try {
      const inv = await fs.doc('invitaciones/' + tok).get(); if (!inv.exists) throw new Error('no');
      const d = inv.data(); const b = fs.batch(), uid = auth.currentUser.uid;
      b.set(fs.doc('dispositivos/' + uid), { activo: true, rol: d.rol || 'maestro', maestroId: d.maestroId || null, nombre: d.nombre || '', inv: tok, desde: new Date().toISOString(), equipo: navigator.userAgent.slice(0, 160) }, { merge: true });
      b.update(fs.doc('invitaciones/' + tok), { usadoPor: uid, usadoEn: new Date().toISOString() });
      await b.commit(); await guardarPerfil(d.nombre || '');
    } catch (_) { pantalla('<h1>Código vencido</h1><p>Ese código ya se usó o venció (dura 15 minutos). Pídele al Jefe uno nuevo.</p><button id="paQr">Escanear de nuevo</button>'); gate.querySelector('#paQr').onclick = escanear; }
  }

  // ---------- Herramientas para el Jefe (las usa index.html) ----------
  PA.crearInvitacion = async (maestroId, nombre, rol) => {
    const a = new Uint8Array(18); crypto.getRandomValues(a); const tok = Array.from(a, x => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[x % 57]).join('');
    await fs.doc('invitaciones/' + tok).set({ maestroId: maestroId || null, nombre: nombre || '', rol: rol || 'maestro', creadoPor: auth.currentUser.uid, creado: new Date().toISOString(), expira: firebase.firestore.Timestamp.fromMillis(Date.now() + 15 * 60000), usadoPor: null });
    return 'PA+:INV:' + tok;
  };
  // URL directa de un archivo subido (sirve aunque el service worker todavía no controle la página)
  PA.blobUrl = async id => { if (mapaBlobs[id]) return mapaBlobs[id]; try { const d = await fs.doc('blobs/' + id).get(); if (d.exists) { mapaBlobs[id] = d.data().url; return mapaBlobs[id]; } } catch (_) {} return '/_blob/' + encodeURIComponent(id); };
  PA.qrSvg = texto => { const q = qrcode(0, 'M'); q.addData(texto); q.make(); return q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }); };
  PA.quitarAcceso = async uid => { await fs.doc('dispositivos/' + uid).set({ activo: false, quitado: new Date().toISOString() }, { merge: true }); };
  PA.autorizarSolicitud = async (uid, datos) => { await fs.doc('dispositivos/' + uid).set(Object.assign({ activo: true, desde: new Date().toISOString() }, datos), { merge: true }); };

  // Avisos al teléfono (iPhone: solo con PA+ agregada a la pantalla de inicio). Llamar desde un toque.
  PA.activarAvisos = async () => {
    if (!('Notification' in window) || !firebase.messaging || !firebase.messaging.isSupported()) return 'no-soportado';
    const p = await Notification.requestPermission(); if (p !== 'granted') return 'rechazado';
    const reg = swListo ? await swListo : undefined; if (!reg) throw Object.assign(new Error('sin service worker'), { code: 'sin-sw' });
    const tok = await firebase.messaging().getToken({ vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg || undefined });
    if (!tok) return 'error';
    // Un documento por celular/computador (antes era uno por cuenta y el último aparato pisaba al anterior).
    let dev = localStorage.getItem('paDev'); if (!dev) { dev = Math.random().toString(36).slice(2, 12); localStorage.setItem('paDev', dev); }
    await fs.doc('avisos/' + auth.currentUser.uid + '--' + dev).set({ token: tok, rol: PA.rol, maestroId: PA.maestroId || null, uid: auth.currentUser.uid, aparato: (navigator.userAgent || '').slice(0, 160), actualizado: new Date().toISOString() });
    localStorage.setItem('paAvisoOk', tok.slice(-12));
    return 'ok';
  };
  // Con el permiso ya dado, vuelve a guardar la dirección de avisos al abrir (cambia al reinstalar la app).
  PA.avisosRegistrados = () => !!localStorage.getItem('paAvisoOk');
  // Con PA+ abierta en pantalla el aviso no lo muestra el teléfono: llega aquí. Se muestra igual (notificación + franja arriba).
  // Avisos con la app abierta (pedido 22-12): burbuja animada al medio de la pantalla; al tocarla se abre lo que llegó; ✕ la cierra.
  const burbuja = { lista: [], el: null };
  function pintaBurbuja(){
    if (!document.getElementById('paBurCss')) { const st = document.createElement('style'); st.id = 'paBurCss'; st.textContent = '@keyframes paFlota{0%,100%{transform:translate(-50%,-50%) translateY(0)}50%{transform:translate(-50%,-50%) translateY(-14px)}}@keyframes paLate{0%,100%{box-shadow:0 0 0 0 rgba(181,155,130,.7)}70%{box-shadow:0 0 0 18px rgba(181,155,130,0)}}#paBur{position:fixed;left:50%;top:50%;z-index:99998;animation:paFlota 2.6s ease-in-out infinite;font:15px/1.35 Montserrat,system-ui,sans-serif}#paBur .bb{width:78px;height:78px;border-radius:50%;border:0;background:#b59b82;color:#1c1a17;font-size:36px;display:grid;place-items:center;animation:paLate 1.8s infinite;cursor:pointer;position:relative}#paBur .n{position:absolute;top:-4px;right:-4px;background:#c0392b;color:#fff;border-radius:12px;min-width:24px;height:24px;font-size:13px;font-weight:700;display:grid;place-items:center;padding:0 6px}#paBur .x{position:absolute;top:-10px;left:-10px;width:30px;height:30px;border-radius:50%;border:0;background:#1d1b19;color:#fff;font-size:16px;cursor:pointer}#paBur .card{width:min(86vw,360px);background:#1d1b19;color:#fff;border-radius:18px;padding:14px 16px;box-shadow:0 12px 40px rgba(0,0,0,.45)}#paBur .it{display:block;width:100%;text-align:left;background:#2b2824;color:#fff;border:0;border-radius:12px;padding:10px 12px;margin:8px 0 0;font:inherit;cursor:pointer}#paBur .card .x{position:static;float:right;width:auto;height:auto;border-radius:8px;padding:2px 8px}'; document.head.appendChild(st); }
    let el = document.getElementById('paBur'); if (!burbuja.lista.length) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'paBur'; document.body.appendChild(el); el.onclick = e => {
      if (e.target.closest('.x')) { burbuja.lista = []; burbuja.abierta = false; pintaBurbuja(); return; }
      const it = e.target.closest('[data-i]'); if (it) { const a = burbuja.lista[+it.dataset.i]; burbuja.lista = []; burbuja.abierta = false; pintaBurbuja(); window.dispatchEvent(new CustomEvent('pa-aviso', { detail: a })); return; }
      if (e.target.closest('.bb')) { if (burbuja.lista.length === 1) { const a = burbuja.lista[0]; burbuja.lista = []; pintaBurbuja(); window.dispatchEvent(new CustomEvent('pa-aviso', { detail: a })); } else { burbuja.abierta = true; pintaBurbuja(); } } }; }
    el.textContent = '';
    if (burbuja.abierta) { el.style.animation = 'none'; el.style.transform = 'translate(-50%,-50%)'; const c = document.createElement('div'); c.className = 'card'; const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.setAttribute('aria-label', 'Cerrar'); const h = document.createElement('b'); h.textContent = 'Avisos'; c.append(x, h);
      burbuja.lista.forEach((a, i) => { const b = document.createElement('button'); b.className = 'it'; b.dataset.i = i; const t = document.createElement('b'); t.textContent = a.tit; const d = document.createElement('div'); d.textContent = a.txt; b.append(t, d); c.appendChild(b); }); el.appendChild(c); return; }
    el.style.animation = ''; el.style.transform = '';
    const bb = document.createElement('button'); bb.className = 'bb'; bb.setAttribute('aria-label', 'Abrir aviso: ' + burbuja.lista[burbuja.lista.length - 1].tit); bb.textContent = '💬'; const n = document.createElement('span'); n.className = 'n'; n.textContent = burbuja.lista.length; bb.appendChild(n);
    const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.setAttribute('aria-label', 'Cerrar avisos'); el.append(bb, x);
  }
  PA.burbuja = (tit, txt) => { burbuja.lista.push({ tit, txt }); burbuja.abierta = false; pintaBurbuja(); try { navigator.vibrate && navigator.vibrate(200); } catch (_) {} };
  try { if (firebase.messaging && firebase.messaging.isSupported()) firebase.messaging().onMessage(p => {
    const n = p.notification || p.data || {}; PA.burbuja(n.title || 'PA+', n.body || '');
  }); } catch (_) {}
  autorizado.then(() => { try { if ('Notification' in window && Notification.permission === 'granted') PA.activarAvisos().catch(() => {}); } catch (_) {} });
  PA.estadoAvisos = () => ('Notification' in window) ? Notification.permission : 'no-soportado';

  // ---------- Fotos livianas ----------
  async function achicar(blob){
    if (!/^image\/(jpe?g|png|webp|heic|heif)/i.test(blob.type || '')) return blob;
    try {
      const bmp = await createImageBitmap(blob); const lado = 1000, s = Math.min(1, lado / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(b => r(b || blob), 'image/jpeg', 0.5));
    } catch (_) { return blob; }
  }

  // ---------- Lectura de facturas con IA (pedido 22-12): función leerFactura en Firebase (Gemini en Vertex AI, sin claves) ----------
  async function leerLado(blob, lado, q){ if (!/^image\//i.test(blob.type || '')) return blob; try { const bmp = await createImageBitmap(blob), s = Math.min(1, lado / Math.max(bmp.width, bmp.height)); if (s === 1 && blob.size < 3e6) return blob;
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return await new Promise(r => c.toBlob(b => r(b || blob), 'image/jpeg', q)); } catch (_) { return blob; } }
  const a64 = b => new Promise((ok, mal) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = mal; fr.readAsDataURL(b); });
  const nsSample = async (prompt, op) => { op = op || {}; const imgs = [];
    for (const b of (op.images || []).slice(0, 4)) { const x = await leerLado(b, 2000, 0.8); imgs.push({ mime: x.type || 'image/jpeg', data: await a64(x) }); }
    const tk = await auth.currentUser.getIdToken();
    const r = await fetch('/api/leer-factura', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ prompt, imgs }), signal: op.signal });
    if (!r.ok) throw new Error('lectura ' + r.status + ' ' + (await r.text()).slice(0, 200)); const j = await r.json(); return { text: j.text || '' }; };

  // ---------- Lo que index.html pide con claude.use(...) ----------
  const nsUser = {
    id: async () => auth.currentUser ? auth.currentUser.uid : '',
    canEdit: async () => PA.rol === 'jefe',
    profiles: async ids => { const out = {}; await Promise.all((ids || []).slice(0, 100).map(async id => { try { const s = await fs.doc('perfiles/' + id).get(); if (s.exists) out[id] = s.data(); } catch (_) {} })); return out; }
  };
  const nsAssets = {
    // Planos y renders se suben sin achicar (op.original) para que se lean bien.
    upload: async (blob, op) => {
      const b = op && op.original ? blob : await achicar(blob), a = new Uint8Array(12); crypto.getRandomValues(a);
      const id = Array.from(a, x => x.toString(16).padStart(2, '0')).join('');
      const ref = st.ref('a/' + id); await ref.put(b, { contentType: b.type || 'application/octet-stream' });
      const url = await ref.getDownloadURL(), img = /^image\//.test(b.type || '');
      await fs.doc('blobs/' + id).set({ url, tipo: b.type || '', bytes: b.size, creado: new Date().toISOString(), foto: img });
      mapaBlobs[id] = url; enviarMapa();
      return { id, url };
    }
  };
  const nsDownloads = {
    save: async ({ filename, data }) => {
      const f = new File([data], filename, { type: data.type || 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) { try { await navigator.share({ files: [f], title: filename }); return; } catch (_) {} }
      const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
    }
  };


  // ---------- Traer datos de la app anterior (zip: data.json + archivos/<id>.<ext>) ----------
  PA.abrirImportar = function(){
    if (PA.rol !== 'jefe') return;
    let d = document.getElementById('paImp');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'paImp';
      d.style.cssText = 'max-width:480px;width:calc(100% - 32px);border:0;border-radius:16px;padding:20px;font:16px system-ui,sans-serif';
      d.innerHTML = '<h3 style="margin:0 0 8px">Traer datos de la app anterior</h3><p style="margin:0 0 12px;color:#5b5850">Elige el archivo <b>pa-datos.zip</b>. Se copian obras, facturas, abonos, maestros, asistencia, oficina, tareas, planos y renders. Lo que ya cargaste en PA+ no se borra. Se puede repetir sin duplicar.</p><input type="file" id="paImpF" accept=".zip,application/zip" style="margin:6px 0 12px;width:100%"><div id="paImpE" role="status" aria-live="polite" style="min-height:24px;margin-bottom:12px;color:#5b5850"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" id="paImpC" style="height:44px;padding:0 16px;border-radius:10px;border:1px solid #c9c6bc;background:none;font-weight:700">Cerrar</button><button type="button" id="paImpB" style="height:44px;padding:0 16px;border-radius:10px;border:0;background:#8a6c4f;color:#fff;font-weight:700">Traer datos</button></div>';
      document.body.appendChild(d);
      d.querySelector('#paImpC').onclick = () => d.close();
      d.querySelector('#paImpB').onclick = async () => {
        const f = d.querySelector('#paImpF').files[0], e = d.querySelector('#paImpE'), b = d.querySelector('#paImpB');
        if (!f) { e.textContent = 'Primero elige el archivo.'; return; }
        b.disabled = true;
        try { const r = await PA.importar(f, t => { e.textContent = t; }); e.textContent = 'Listo: ' + r.docs + ' registros y ' + r.archivos + ' archivos. La app se recarga…'; setTimeout(() => location.reload(), 2500); }
        catch (err) { e.textContent = 'No se pudo terminar: ' + (err && err.message || err) + '. Puedes intentarlo de nuevo.'; b.disabled = false; }
      };
    }
    d.showModal();
  };
  PA.importar = async function(file, avisar){
    if (PA.rol !== 'jefe') throw new Error('solo el Jefe puede traer datos');
    avisar = avisar || (() => {});
    if (!window.JSZip) await new Promise((ok, mal) => { const sc = document.createElement('script'); sc.src = '/lib/jszip.min.js'; sc.onload = ok; sc.onerror = () => mal(new Error('no cargó el lector de zip')); document.head.appendChild(sc); });
    avisar('Abriendo el archivo…');
    const zip = await JSZip.loadAsync(file), dj = zip.file('data.json');
    if (!dj) throw new Error('el archivo no tiene data.json');
    const data = JSON.parse(await dj.async('string'));
    const permitidas = ['gastos','historial','obras','proyectos','ingresos','maestros','asistenciaHist','asistenciaManual','oficina','partidas','tareas','planos'];
    const ops = [];
    for (const c of Object.keys(data)) { if (!permitidas.includes(c)) continue; for (const id of Object.keys(data[c] || {})) { const v = Object.assign({}, data[c][id]); if (c === 'maestros') delete v.userId; ops.push([c, id, v]); } }
    const texto = JSON.stringify(data.planos || {});
    let hechos = 0;
    for (let i = 0; i < ops.length; i += 300) {
      const bt = fs.batch(); ops.slice(i, i + 300).forEach(([c, id, v]) => bt.set(fs.doc(c + '/' + id), v, { merge: true }));
      await bt.commit(); hechos = Math.min(ops.length, i + 300); avisar('Guardando datos: ' + hechos + ' de ' + ops.length);
    }
    const arch = Object.keys(zip.files).filter(n => /^archivos\/[0-9a-f]+\.[a-z0-9]+$/i.test(n));
    let n = 0;
    for (const nom of arch) {
      const [, id, ext] = nom.match(/^archivos\/([0-9a-f]+)\.([a-z0-9]+)$/i);
      n++; avisar('Subiendo archivos: ' + n + ' de ' + arch.length);
      const ya = await fs.doc('blobs/' + id).get(); if (ya.exists) { mapaBlobs[id] = ya.data().url; continue; }
      const tipo = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext.toLowerCase()] || 'application/octet-stream';
      let blob = new Blob([await zip.file(nom).async('arraybuffer')], { type: tipo });
      const esPlano = texto.includes(id), img = /^image\//.test(tipo);
      if (img && !esPlano) blob = await achicar(blob);
      const ref = st.ref('a/' + id);
      let url;
      try { await ref.put(blob, { contentType: blob.type || tipo }); url = await ref.getDownloadURL(); }
      catch (err) { try { url = await ref.getDownloadURL(); } catch (_) { throw err; } }
      await fs.doc('blobs/' + id).set({ url, tipo: blob.type || tipo, bytes: blob.size, creado: new Date().toISOString(), foto: img && !esPlano });
      mapaBlobs[id] = url;
    }
    enviarMapa();
    return { docs: ops.length, archivos: arch.length };
  };

  autorizado.then(() => { if (/[?&]traer\b/.test(location.search) && PA.rol === 'jefe') setTimeout(PA.abrirImportar, 1500); });
  // Respaldo (22-12): si una foto /_blob/ no carga (celular recién instalado, el service worker aún no la sirve), se pide directo a Storage.
  document.addEventListener('error', e => { const im = e.target; if (!im || im.tagName !== 'IMG' || im.dataset.paRetry) return; const m = String(im.getAttribute('src') || '').match(/^\/_blob\/([^?#]+)/); if (!m) return;
    im.dataset.paRetry = '1'; autorizado.then(() => PA.blobUrl(decodeURIComponent(m[1]))).then(u => { if (u && !u.startsWith('/_blob/')) im.src = u; }).catch(() => {}); }, true);
  autorizado.then(() => {
    fs.collection('blobs').onSnapshot(s => { s.docChanges().forEach(ch => { if (ch.type === 'removed') delete mapaBlobs[ch.doc.id]; else mapaBlobs[ch.doc.id] = ch.doc.data().url; }); enviarMapa(); }, () => {});
  });

  window.claude = {
    use: async nombre => {
      await autorizado;
      switch (nombre) {
        case 'db': return fs;
        case 'user': return nsUser;
        case 'assets': return nsAssets;
        case 'downloads': return nsDownloads;
        case 'sample': return PA.rol === 'jefe' ? nsSample : null;
        default: return null; // dictation: no se usa en PA+
      }
    }
  };
})();
