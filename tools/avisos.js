// Lista los celulares registrados para avisos (sin mostrar la dirección) y los últimos pedidos.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(); console.log('AV inicio');
  const a = await db.collection('avisos').get(); console.log('AV total', a.size);
  for (const d of a.docs) { const x = d.data(); console.log('AV ' + JSON.stringify({ uid: d.id.slice(0, 6), rol: x.rol, maestroId: x.maestroId, actualizado: x.actualizado, token: !!x.token, aparato: x.aparato })); }
  const disp = await db.collection('dispositivos').get();
  for (const d of disp.docs) { const x = d.data(); console.log('DI ' + JSON.stringify({ uid: d.id.slice(0, 6), activo: x.activo, rol: x.rol, maestroId: x.maestroId, nombre: x.nombre })); }
  const p = await db.collection('pedidos').orderBy('creadoEn', 'desc').limit(5).get();
  for (const d of p.docs) { const x = d.data(); console.log('PE ' + JSON.stringify({ id: d.id, obra: x.obra, material: x.material, creadoEn: x.creadoEn, estado: x.estado, avisado: x.avisadoJefes, nombre: x.creadoPorNombre })); }
})().catch(e => { console.error(e); process.exit(1); });
