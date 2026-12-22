// Lista los abonos cargados a mano en Carlos FF021 y, si hay uno solo cargado hoy, lo borra (pedido 22-12), con respaldo.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), s = await db.collection('ingresos').where('obra', '==', 'carlos-ff021').get();
  const v = s.docs.map(d => ({ id: d.id, ...d.data() }));
  for (const x of v) console.log('ABO ' + JSON.stringify(x));
  const hoy = v.filter(x => String(x.creadoEn || '').startsWith('2026-12-22'));
  if (hoy.length === 1) { await db.doc('ingresosBorrados/' + hoy[0].id).set(Object.assign({}, hoy[0], { borrado: new Date().toISOString() })); await db.doc('ingresos/' + hoy[0].id).delete(); console.log('ABO BORRADO ' + hoy[0].id); }
  else console.log('ABO NO SE BORRA: ' + hoy.length + ' de hoy');
})().catch(e => { console.error(e); process.exit(1); });
