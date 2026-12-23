// Marca gastos como por pagar (no cuentan como gasto) o pagados. ASIS = {"ids":["sh-..."],"porPagar":true}. Pedido 23-12.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => { const a = JSON.parse(process.env.ASIS || '{}'), db = getFirestore();
  for (const id of a.ids || []) { const r = db.doc('gastos/' + id), d = await r.get(); if (!d.exists) { console.log('PP no existe ' + id); continue; }
    await r.update({ porPagar: !!a.porPagar }); console.log('PP ' + id + ' ' + d.data().descripcion + ' ' + d.data().monto + ' porPagar=' + !!a.porPagar); }
})().catch(e => { console.error(e); process.exit(1); });
