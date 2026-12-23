// Muestra (solo lectura) las líneas de historial/{obra--AAAA-MM} y los gastos de esa obra y mes. ASIS = "obra--AAAA-MM".
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => { const id = process.env.ASIS, db = getFirestore(), [obra, mes] = id.split('--'); const h = await db.doc('historial/' + id).get(); const x = h.data() || {};
  (x.g || []).forEach((l, i) => console.log('VH g' + i + ' ' + JSON.stringify(l))); (x.i || []).forEach((l, i) => console.log('VH i' + i + ' ' + JSON.stringify(l)));
  const g = await db.collection('gastos').where('obra', '==', obra).get(); g.docs.filter(d => String(d.data().fecha || '').startsWith(mes)).forEach(d => { const y = d.data(); console.log('VH doc ' + d.id + ' ' + JSON.stringify({ f: y.fecha, m: y.monto, c: y.categoria, d: y.descripcion, ma: y.maestro, pp: y.porPagar, o: y.origen, cr: y.creadoEn })); });
})().catch(e => { console.error(e); process.exit(1); });
