// Lista el avance real de las tareas (partidas) de una obra. ASIS = id de la obra.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), obra = process.env.ASIS || 'casa-montero';
  const s = await db.collection('tareas').where('obra', '==', obra).get();
  for (const d of s.docs) { const x = d.data(); if (x.avance) console.log('TA ' + JSON.stringify({ codigo: x.codigo, nombre: x.nombre, avance: x.avance, act: x.actualizado || x.actualizadoEn || null })); }
  const e = await db.doc('estadosPago/' + obra).get(); console.log('TA ep ' + JSON.stringify((e.data() || {}).proy || {}));
  console.log('TA fin ' + s.size);
})().catch(e => { console.error(e); process.exit(1); });
