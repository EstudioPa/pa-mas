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
    gate.innerHTML = `<div class="bx"><img src="/logo-blanco.png" alt="Estudio PA+">${html}</div>`;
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
        PA.rol = d.rol || 'maestro'; PA.maestroId = d.maestroId || null;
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
      b.set(fs.doc('dispositivos/' + uid), { activo: true, rol: d.rol || 'maestro', maestroId: d.maestroId || null, nombre: d.nombre || '', inv: tok, desde: new Date().toISOString(), equipo: navigator.userAgent.slice(0, 160) });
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
  PA.qrSvg = texto => { const q = qrcode(0, 'M'); q.addData(texto); q.make(); return q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }); };
  PA.quitarAcceso = async uid => { await fs.doc('dispositivos/' + uid).set({ activo: false, quitado: new Date().toISOString() }, { merge: true }); };
  PA.autorizarSolicitud = async (uid, datos) => { await fs.doc('dispositivos/' + uid).set(Object.assign({ activo: true, desde: new Date().toISOString() }, datos), { merge: true }); };

  // Avisos al teléfono (iPhone: solo con PA+ agregada a la pantalla de inicio). Llamar desde un toque.
  PA.activarAvisos = async () => {
    if (!('Notification' in window) || !firebase.messaging || !firebase.messaging.isSupported()) return 'no-soportado';
    const p = await Notification.requestPermission(); if (p !== 'granted') return 'rechazado';
    const reg = swListo ? await swListo : undefined;
    const tok = await firebase.messaging().getToken({ vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg || undefined });
    await fs.doc('avisos/' + auth.currentUser.uid).set({ token: tok, rol: PA.rol, maestroId: PA.maestroId || null, actualizado: new Date().toISOString() });
    return 'ok';
  };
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

  // ---------- Lo que index.html pide con claude.use(...) ----------
  const nsUser = {
    id: async () => auth.currentUser ? auth.currentUser.uid : '',
    canEdit: async () => PA.rol === 'jefe',
    profiles: async ids => { const out = {}; await Promise.all((ids || []).slice(0, 100).map(async id => { try { const s = await fs.doc('perfiles/' + id).get(); if (s.exists) out[id] = s.data(); } catch (_) {} })); return out; }
  };
  const nsAssets = {
    upload: async blob => {
      const b = await achicar(blob), a = new Uint8Array(12); crypto.getRandomValues(a);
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
        default: return null; // sample (lectura con IA), dictation: no se usan en PA+
      }
    }
  };
})();
