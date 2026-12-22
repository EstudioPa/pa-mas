// Publica al cliente un estado de pago en PDF (PDF_B64) como informe de avance de la obra (pedido del Jefe 22-12).
const crypto = require('crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
initializeApp({ projectId: 'pa-mas', storageBucket: 'pa-mas.firebasestorage.app' });
(async () => {
  const buf = Buffer.from(String(process.env.PDF_B64 || ''), 'base64');
  if (buf.length < 1000 || buf.slice(0, 4).toString() !== '%PDF') throw new Error('PDF inválido');
  const id = crypto.randomBytes(12).toString('hex'), token = crypto.randomUUID(), bucket = getStorage().bucket();
  await bucket.file('a/' + id).save(buf, { contentType: 'application/pdf', metadata: { metadata: { firebaseStorageDownloadTokens: token } } });
  const url = 'https://firebasestorage.googleapis.com/v0/b/' + bucket.name + '/o/' + encodeURIComponent('a/' + id) + '?alt=media&token=' + token;
  const db = getFirestore(), ahora = new Date().toISOString();
  await db.doc('blobs/' + id).set({ url, tipo: 'application/pdf', bytes: buf.length, creado: ahora, foto: false });
  const inf = { obra: process.env.OBRA, fecha: ahora, semana: Number(process.env.SEMANA) || null, titulo: process.env.TITULO, texto: process.env.TEXTO, fotos: [], avanceGeneral: Number(process.env.AVANCE), porCat: null, ep: { n: Number(process.env.EPN) || '', monto: Number(process.env.MONTO) }, pdf: id };
  const ref = db.collection('informes').doc(); await ref.set(inf);
  console.log('PUBLICADO ' + ref.id + ' pdf=' + id + ' bytes=' + buf.length);
})().catch(e => { console.error(e); process.exit(1); });
