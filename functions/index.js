// PA+ · tareas automáticas en Firebase.
//  - avisoNueve: lunes a viernes 9:00 (Santiago), avisa al maestro que no ha marcado y al Jefe con la lista.
//  - limpiarFotos: cada noche borra las FOTOS de más de 2 años (nunca los PDF ni los planos; los datos se quedan).
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();
const db = getFirestore();
const TZ = 'America/Santiago';

const hoySantiago = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

async function enviar(tokens, title, body){
  const t = [...new Set(tokens.filter(Boolean))]; if (!t.length) return;
  const r = await getMessaging().sendEachForMulticast({ tokens: t, notification: { title, body }, webpush: { fcmOptions: { link: '/' }, notification: { icon: '/icons/icon-192.png' } } });
  // Borra direcciones de avisos que ya no sirven (app desinstalada, etc.).
  const malos = []; r.responses.forEach((x, i) => { if (!x.success && /registration-token-not-registered|invalid-argument/.test((x.error && x.error.code) || '')) malos.push(t[i]); });
  if (malos.length) { const s = await db.collection('avisos').where('token', 'in', malos.slice(0, 30)).get(); await Promise.all(s.docs.map(d => d.ref.delete())); }
}

exports.avisoNueve = onSchedule({ schedule: '0 9 * * 1-5', timeZone: TZ, region: 'southamerica-east1' }, async () => {
  const hoy = hoySantiago(), anio = hoy.slice(0, 4), md = hoy.slice(5);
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

exports.limpiarFotos = onSchedule({ schedule: '30 3 * * *', timeZone: TZ, region: 'southamerica-east1' }, async () => {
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
