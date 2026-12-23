// Reemplaza el PDF de un estado de pago ya publicado al cliente (pedido del Jefe 22-12: cuando aprueba uno nuevo, se reemplaza el de su sección).
// ASIS = {"informe":"id","archivo":"tools/ep/x.pdf","monto":n,"avance":n}. Sin APLICAR=1 solo muestra el informe. Respaldo en informesRespaldo/{id}--{fecha}.
const crypto = require('crypto'), fs = require('fs');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
initializeApp({ projectId: 'pa-mas', storageBucket: 'pa-mas.firebasestorage.app' });
(async () => {
  const a = JSON.parse(process.env.ASIS || '{}'), db = getFirestore(), ref = db.doc('informes/' + a.informe), d = await ref.get();
  if (!d.exists) throw new Error('no existe el informe'); const x = d.data();
  console.log('RE antes ' + JSON.stringify({ obra: x.obra, titulo: x.titulo, fecha: x.fecha, pdf: x.pdf, ep: x.ep, avance: x.avanceGeneral }));
  if (process.env.APLICAR !== '1') return;
  const buf = fs.readFileSync(a.archivo); if (buf.slice(0, 4).toString() !== '%PDF') throw new Error('PDF inválido');
  const id = crypto.randomBytes(12).toString('hex'), token = crypto.randomUUID(), bucket = getStorage().bucket();
  await bucket.file('a/' + id).save(buf, { contentType: 'application/pdf', metadata: { metadata: { firebaseStorageDownloadTokens: token } } });
  const url = 'https://firebasestorage.googleapis.com/v0/b/' + bucket.name + '/o/' + encodeURIComponent('a/' + id) + '?alt=media&token=' + token, ahora = new Date().toISOString();
  await db.doc('blobs/' + id).set({ url, tipo: 'application/pdf', bytes: buf.length, creado: ahora, foto: false });
  await db.doc('informesRespaldo/' + a.informe + '--' + ahora.slice(0, 10)).set(x);
  const upd = { pdf: id, pdfAnterior: x.pdf || null, reemplazado: ahora }; if (a.monto) upd.ep = Object.assign({}, x.ep || {}, { monto: Number(a.monto) }); if (a.avance != null) upd.avanceGeneral = Number(a.avance);
  await ref.update(upd); console.log('RE ok ' + JSON.stringify(upd));
})().catch(e => { console.error(e); process.exit(1); });
