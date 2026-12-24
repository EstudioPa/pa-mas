// Cambia título y número de EP de un informe al cliente. ASIS = {"informe":"id","titulo":"Estado de pago N° 1","n":1}. Respaldo en informesRespaldo. Pedido 24-12.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => { const a = JSON.parse(process.env.ASIS || '{}'), db = getFirestore(), ref = db.doc('informes/' + a.informe), d = await ref.get(), x = d.data();
  await db.doc('informesRespaldo/' + a.informe + '--titulo-' + Date.now()).set(x);
  await ref.update({ titulo: a.titulo, 'ep.n': a.n }); console.log('IT ' + x.titulo + ' -> ' + a.titulo);
})().catch(e => { console.error(e); process.exit(1); });
