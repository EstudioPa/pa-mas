// PA+ · tareas automáticas en Firebase.
//  - avisoNueve: lunes a viernes 9:00 (Santiago), avisa al maestro que no ha marcado y al Jefe con la lista.
//  - limpiarFotos: cada noche borra las FOTOS de más de 2 años (nunca los PDF ni los planos; los datos se quedan).
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onRequest } = require('firebase-functions/v2/https');
const { getAuth } = require('firebase-admin/auth');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();
const db = getFirestore();
const TZ = 'America/Santiago';

// Feriados de Chile: ese día no se avisa a las 9 (actualizar cada año).
const FERIADOS = new Set(['2026-12-08','2026-12-25','2027-01-01','2027-03-26','2027-03-27','2027-05-01','2027-05-21','2027-06-21','2027-06-28','2027-07-16','2027-08-15','2027-09-17','2027-09-18','2027-09-19','2027-10-11','2027-10-31','2027-11-01','2027-12-08','2027-12-25']);
const hoySantiago = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

async function enviar(tokens, title, body){
  const t = [...new Set(tokens.filter(Boolean))]; if (!t.length) return;
  const r = await getMessaging().sendEachForMulticast({ tokens: t, notification: { title, body }, webpush: { fcmOptions: { link: '/' }, notification: { icon: '/icons/icon-192-v4.png' } } });
  // Borra direcciones de avisos que ya no sirven (app desinstalada, etc.).
  const malos = []; r.responses.forEach((x, i) => { if (!x.success && /registration-token-not-registered|invalid-argument/.test((x.error && x.error.code) || '')) malos.push(t[i]); });
  if (malos.length) { const s = await db.collection('avisos').where('token', 'in', malos.slice(0, 30)).get(); await Promise.all(s.docs.map(d => d.ref.delete())); }
}

// Pedido de material nuevo: cada minuto revisa los pedidos recientes sin avisar y avisa a todos los celulares de los Jefes.
// (Va por horario y no como disparador de Firestore porque ese necesita permisos de Eventarc que la cuenta de publicación no tiene.)
// Comunicados del Jefe: aviso a los celulares de los maestros (todos, o solo los asignados a la obra elegida).
async function avisarComunicados(desde){
  const [s1, s2] = await Promise.all([db.collection('comunicados').where('creadoEn', '>=', desde).get(), db.collection('comunicados').where('creadoServidor', '>=', new Date(Date.now() - 30 * 60000)).get()]);
  const vistos = new Set(), nuevos = [...s1.docs, ...s2.docs].filter(d => !vistos.has(d.id) && vistos.add(d.id) && !d.data().avisado); if (!nuevos.length) return;
  const [av, maes] = await Promise.all([db.collection('avisos').where('rol', '==', 'maestro').get(), db.collection('maestros').get()]);
  const obrasDe = {}; maes.docs.forEach(d => { obrasDe[d.id] = d.data().obras || []; });
  for (const d of nuevos) {
    const c = d.data(), tk = av.docs.map(x => x.data()).filter(a => !c.obra || (obrasDe[a.maestroId] || []).includes(c.obra)).map(a => a.token);
    await d.ref.set({ avisado: new Date().toISOString(), avisadoA: tk.length }, { merge: true });
    await enviar(tk, 'PA+ · Comunicado', String(c.texto || '').slice(0, 300));
  }
}

// Aviso a los Jefes cuando alguien pide acceso (maestro, cliente o contador), una vez por solicitud.
async function avisarSolicitudes(){
  const s = await db.collection('solicitudes').get(), nuevas = s.docs.filter(d => !d.data().avisadoJefes); if (!nuevas.length) return;
  const av = await db.collection('avisos').where('rol', '==', 'jefe').get(), tokens = av.docs.map(d => d.data().token);
  for (const d of nuevas) { const x = d.data(), tipo = x.tipo === 'contador' ? 'contador' : x.tipo === 'maestro' ? 'maestro' : 'cliente';
    await d.ref.set({ avisadoJefes: new Date().toISOString() }, { merge: true });
    await enviar(tokens, 'PA+ · Solicitud de acceso', (x.nombre || 'Alguien') + ' pidió acceso como ' + tipo + '. Apruébalo en ' + (tipo === 'cliente' ? 'el Libro de la obra.' : 'Maestros.')); }
}
exports.avisoPedido = onSchedule({ schedule: 'every 1 minutes', timeZone: TZ, region: 'us-central1' }, async () => {
  const desde = new Date(Date.now() - 30 * 60000).toISOString();
  await avisarComunicados(desde);
  await avisarSolicitudes();
  // creadoServidor = hora en que llegó al servidor (un pedido hecho sin señal llega después); creadoEn queda para los antiguos.
  const [s1, s2] = await Promise.all([db.collection('pedidos').where('creadoEn', '>=', desde).get(), db.collection('pedidos').where('creadoServidor', '>=', new Date(Date.now() - 30 * 60000)).get()]);
  const vistos = new Set(), nuevos = [...s1.docs, ...s2.docs].filter(d => !vistos.has(d.id) && vistos.add(d.id) && !d.data().avisadoJefes); if (!nuevos.length) return;
  const av = await db.collection('avisos').where('rol', '==', 'jefe').get(), tokens = av.docs.map(d => d.data().token);
  for (const d of nuevos) {
    const p = d.data(), proy = p.obra ? await db.doc('proyectos/' + p.obra).get() : null;
    const obra = (proy && proy.exists && proy.data().nombre) || p.obra || '';
    const cuerpo = (p.urgente ? 'URGENTE · ' : '') + (p.material || 'Material') + (p.cantidad ? ' (' + p.cantidad + ')' : '') + (obra ? ' · ' + obra : '') + (p.creadoPorNombre ? ' · ' + p.creadoPorNombre : '');
    await d.ref.set({ avisadoJefes: new Date().toISOString() }, { merge: true });
    await enviar(tokens, 'PA+ · Pedido de material', cuerpo);
  }
});

// Agenda: 18:00 avisa lo de mañana; 8:00 avisa lo de hoy (con la hora). A los Jefes siempre; a los maestros si para == 'todos'.
exports.avisoAgenda = onSchedule({ schedule: '0 8,18 * * *', timeZone: TZ, region: 'us-central1' }, async () => {
  const hoy = hoySantiago(), hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(new Date()));
  const manana = new Date(hoy + 'T12:00:00Z'); manana.setUTCDate(manana.getUTCDate() + 1);
  const esTarde = hora >= 12, dia = esTarde ? manana.toISOString().slice(0, 10) : hoy, campo = esTarde ? 'avisoDiaAntes' : 'avisoManana';
  const s = await db.collection('agenda').where('fecha', '==', dia).get(); const ev = s.docs.filter(d => !d.data()[campo]); if (!ev.length) return;
  const [av, maes, proys] = await Promise.all([db.collection('avisos').get(), db.collection('maestros').get(), db.collection('proyectos').get()]);
  const obrasDe = {}; maes.docs.forEach(d => { obrasDe[d.id] = d.data().obras || []; });
  const nom = {}; proys.docs.forEach(d => { nom[d.id] = d.data().nombre || d.id; });
  const avs = av.docs.map(d => d.data());
  for (const d of ev) {
    const a = d.data();
    const tk = avs.filter(x => x.rol === 'jefe' || (a.para === 'todos' && x.rol === 'maestro' && (!a.obra || (obrasDe[x.maestroId] || []).includes(a.obra)))).map(x => x.token);
    await d.ref.set({ [campo]: new Date().toISOString() }, { merge: true });
    await enviar(tk, 'PA+ · Agenda ' + (esTarde ? 'de mañana' : 'de hoy'), (a.hora ? a.hora + ' · ' : '') + a.titulo + (a.obra ? ' · ' + (nom[a.obra] || a.obra) : ''));
  }
});

exports.avisoNueve = onSchedule({ schedule: '0 9 * * 1-5', timeZone: TZ, region: 'us-central1' }, async () => {
  const hoy = hoySantiago(), anio = hoy.slice(0, 4), md = hoy.slice(5);
  if (FERIADOS.has(hoy)) return;
  const [maes, proys, dias, manual, hist, avisos] = await Promise.all([
    db.collection('maestros').get(), db.collection('proyectos').get(),
    db.collectionGroup('dias').where('fecha', '==', hoy).get(),
    db.collection('asistenciaManual').where('fecha', '==', hoy).get(),
    db.collection('asistenciaHist').get(), db.collection('avisos').get()
  ]);
  const terminadas = new Set(proys.docs.filter(d => d.data().terminada).map(d => d.id));
  const conEntrada = new Set(dias.docs.filter(d => d.data().entrada).map(d => d.ref.parent.parent.id));
  const manualIds = new Set(manual.docs.filter(d => d.data().presente || d.data().ausente).map(d => d.data().maestro));
  const histHoy = new Set(hist.docs.filter(d => String(d.data().anio) === anio && (d.data().dias || {})[md]).map(d => d.data().maestro));
  const faltan = maes.docs.map(d => Object.assign({ id: d.id }, d.data()))
    .filter(m => !m.baja && (m.obras || []).some(o => !terminadas.has(o)))
    .filter(m => !(m.userId && conEntrada.has(m.userId)) && !manualIds.has(m.id) && !histHoy.has(m.id));
  if (!faltan.length) return;
  const av = avisos.docs.map(d => d.data());
  for (const m of faltan) {
    const tk = av.filter(a => a.maestroId === m.id).map(a => a.token);
    await enviar(tk, 'PA+ · Marca tu entrada', 'Son las 9 y aún no marcas tu entrada. Abre PA+ y toca «Marcar entrada».');
  }
  const nombres = faltan.map(m => m.nombre).join(', ');
  await enviar(av.filter(a => a.rol === 'jefe').map(a => a.token), 'PA+ · Sin marcar a las 9', (faltan.length === 1 ? 'No ha marcado: ' : 'No han marcado: ') + nombres);
});

exports.limpiarFotos = onSchedule({ schedule: '30 3 * * *', timeZone: TZ, region: 'us-central1' }, async () => {
  const limite = new Date(); limite.setFullYear(limite.getFullYear() - 2);
  const viejas = await db.collection('blobs').where('foto', '==', true).where('creado', '<', limite.toISOString()).limit(400).get();
  if (viejas.empty) return;
  const planos = await db.collection('planos').get(), usados = new Set(planos.docs.map(d => d.data().fileId));
  const bucket = getStorage().bucket();
  for (const d of viejas.docs) {
    if (usados.has(d.id)) continue; // una foto usada como plano no se borra
    try { await bucket.file('a/' + d.id).delete({ ignoreNotFound: true }); await d.ref.delete(); } catch (e) { console.warn('no se pudo borrar', d.id, e.message); }
  }
});

// volcarPlanilla: lunes a sábado 19:15 (Santiago) copia lo que hay en PA+ (facturas, pagos, abonos y
// asistencia de los últimos 45 días) a la pestaña «PA+ datos» de la planilla 2027. Desde ahí la carga
// diaria de las 19:31 lo ordena en la pestaña de cada obra y en ASISTENCIA. La planilla debe estar
// compartida como Editor con la cuenta de servicio de las funciones.
const { GoogleAuth } = require('google-auth-library');
const PLANILLA = '1G4ZJSZeYcqOL-LUL8sp-8E8DO0KL176gllnPLiFmtxk', PESTANA = 'PA+ datos';

async function sheets(metodo, ruta, cuerpo){
  const cli = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }).getClient();
  const r = await cli.request({ url: 'https://sheets.googleapis.com/v4/spreadsheets/' + PLANILLA + ruta, method: metodo, data: cuerpo });
  return r.data;
}

async function volcar(){
  const hoy = hoySantiago(), d = new Date(hoy + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 45);
  const desde = d.toISOString().slice(0, 10);
  const [gas, ing, man, dias, maes, proys] = await Promise.all([
    db.collection('gastos').where('fecha', '>=', desde).get(), db.collection('ingresos').where('fecha', '>=', desde).get(),
    db.collection('asistenciaManual').where('fecha', '>=', desde).get(), db.collectionGroup('dias').where('fecha', '>=', desde).get(),
    db.collection('maestros').get(), db.collection('proyectos').get()
  ]);
  const porUid = {}; maes.docs.forEach(m => { const x = m.data(); if (x.userId) porUid[x.userId] = { id: m.id, nombre: x.nombre }; });
  const nomM = {}; maes.docs.forEach(m => { nomM[m.id] = m.data().nombre || m.id; });
  const nomO = {}; proys.docs.forEach(p => { nomO[p.id] = p.data().nombre || p.id; });
  const filas = [['tipo', 'id', 'fecha', 'obra', 'n_factura', 'detalle', 'monto', 'proveedor', 'categoria', 'partida', 'maestro', 'asistencia', 'entrada', 'salida', 'cargado']];
  gas.docs.forEach(g => { const x = g.data(); filas.push([x.categoria === 'J' ? 'pago_maestro' : 'gasto', g.id, x.fecha || '', nomO[x.obra] || x.obra || '', x.nFactura || '', x.descripcion || '', Number(x.monto) || 0, x.proveedor || '', x.categoria || '', x.partida || '', x.maestro ? (nomM[x.maestro] || x.maestro) : '', '', '', '', x.creadoEn || '']); });
  ing.docs.forEach(g => { const x = g.data(); filas.push(['abono', g.id, x.fecha || '', nomO[x.obra] || x.obra || '', '', x.nota || '', Number(x.monto) || 0, '', '', '', '', '', '', '', x.creadoEn || '']); });
  man.docs.forEach(g => { const x = g.data(); if (!x.presente && !x.ausente) return; filas.push(['asistencia', g.id, x.fecha || '', nomO[x.obra] || x.obra || '', '', 'marcado por el Jefe', '', '', '', '', nomM[x.maestro] || x.maestro || '', x.codigo || (x.ausente ? 'X' : '✓'), '', '', x.marcadoEn || '']); });
  dias.docs.forEach(g => { if (g.ref.parent.parent.parent.id !== 'asistencia') return; const x = g.data(), m = porUid[g.ref.parent.parent.id] || {}; filas.push(['asistencia', g.id, x.fecha || '', nomO[x.obra] || x.obra || '', '', 'marcó en su celular', '', '', '', '', m.nombre || x.nombre || '', x.entrada ? '✓' : '', x.entrada ? String(x.entrada.hora || x.entrada.t || x.entrada).slice(0, 25) : '', x.salida ? String(x.salida.hora || x.salida.t || x.salida).slice(0, 25) : '', '']); });
  // Totales de cada obra en curso (todo el historial), para cuadrar con la planilla.
  const [gTodos, iTodos, hist] = await Promise.all([db.collection('gastos').get(), db.collection('ingresos').get(), db.collection('historial').get()]);
  const tot = {}; const t = o => (tot[o] = tot[o] || { mat: 0, mo: 0, ab: 0 });
  gTodos.docs.forEach(g => { const x = g.data(); if (!x.obra) return; t(x.obra)[x.categoria === 'J' ? 'mo' : 'mat'] += Number(x.monto) || 0; });
  iTodos.docs.forEach(g => { const x = g.data(); if (x.obra) t(x.obra).ab += Number(x.monto) || 0; });
  hist.docs.forEach(h => { const x = h.data(), o = x.obra || h.id.split('--')[0]; (x.g || []).forEach(l => { t(o)[l.c === 'J' ? 'mo' : 'mat'] += Number(l.m) || 0; }); (x.i || []).forEach(l => { t(o).ab += Number(l.m) || 0; }); });
  const totales = Object.keys(tot).filter(o => !proys.docs.some(p => p.id === o && p.data().terminada)).sort().map(o => ['total_obra', o, hoy, nomO[o] || o, '', 'materiales | mano de obra | abonos', tot[o].mat, tot[o].mo, '', '', '', '', '', String(tot[o].ab), '']);
  filas.splice(1, filas.length, ...filas.slice(1).sort((a, b) => String(a[2]).localeCompare(String(b[2])) || String(a[0]).localeCompare(String(b[0]))));
  const meta = await sheets('GET', '?fields=sheets.properties.title');
  if (!(meta.sheets || []).some(s => s.properties.title === PESTANA)) await sheets('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title: PESTANA } } }] });
  const rango = encodeURIComponent("'" + PESTANA + "'");
  await sheets('POST', '/values/' + rango + ':clear', {});
  await sheets('PUT', '/values/' + encodeURIComponent("'" + PESTANA + "'!A1") + '?valueInputOption=RAW', { values: [['Copia automática de PA+ · ' + new Date().toLocaleString('es-CL', { timeZone: TZ }) + ' · desde ' + desde + ' · no editar']].concat(filas, [[]], totales) });
  return filas.length - 1;
}

exports.volcarPlanilla = onSchedule({ schedule: '15 19 * * 1-6', timeZone: TZ, region: 'us-central1' }, async () => { console.log('filas', await volcar()); });

// Lectura de facturas con IA (pedido 22-12: «ahora no me está leyendo las facturas solas»). Solo Jefes.
// Gemini en Vertex AI del mismo proyecto: se cobra al proyecto, sin claves. La app la llama por /api/leer-factura (Hosting).
const JEFES = ['jgermain1995@gmail.com', 'sebastiandiaz.arq@gmail.com'];
const MODELO = 'gemini-2.5-flash';
exports.leerFactura = onRequest({ region: 'us-central1', timeoutSeconds: 120, memory: '512MiB', maxInstances: 5 }, async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).send('POST');
    const tk = String(req.get('Authorization') || '').replace(/^Bearer /, ''); let u; try { u = await getAuth().verifyIdToken(tk); } catch (_) { return res.status(401).send('sin sesión'); }
    if (!u.email || !JEFES.includes(String(u.email).toLowerCase()) || !u.email_verified) return res.status(403).send('solo Jefes');
    const { prompt, imgs } = req.body || {}; if (!prompt || !Array.isArray(imgs) || !imgs.length) return res.status(400).send('faltan datos');
    const parts = imgs.slice(0, 4).map(i => ({ inlineData: { mimeType: String(i.mime || 'image/jpeg'), data: String(i.data || '') } })); parts.push({ text: String(prompt).slice(0, 8000) });
    const cli = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
    const url = 'https://us-central1-aiplatform.googleapis.com/v1/projects/' + (process.env.GCLOUD_PROJECT || 'pa-mas') + '/locations/us-central1/publishers/google/models/' + MODELO + ':generateContent';
    const r = await cli.request({ url, method: 'POST', data: { contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 0 } } } });
    const text = (((r.data.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text || '').join('') || '';
    res.json({ text });
  } catch (e) { console.error('leerFactura', e?.response?.data || e); res.status(500).send('no se pudo leer'); }
});
