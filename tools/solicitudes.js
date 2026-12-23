// Lista las solicitudes de acceso (solo lectura).
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => { const s = await getFirestore().collection('solicitudes').get();
  for (const d of s.docs) { const x = d.data(); console.log('SO ' + JSON.stringify({ uid: d.id.slice(0, 6), tipo: x.tipo, nombre: x.nombre, fecha: x.fecha, obra: x.obra, avisado: x.avisadoJefes })); }
  console.log('SO fin ' + s.size); })().catch(e => { console.error(e); process.exit(1); });
