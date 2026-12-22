// Exporta (solo lectura) los datos de una obra para armar un PDF fuera de la app. ASIS = id de la obra.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), obra = process.env.ASIS || 'casa-montero', out = {};
  for (const c of ['obras', 'proyectos', 'partidas', 'estadosPago']) { const d = await db.doc(c + '/' + obra).get(); out[c] = { [obra]: d.data() || null }; }
  for (const c of ['gastos', 'ingresos', 'tareas']) { const s = await db.collection(c).where('obra', '==', obra).get(); out[c] = {}; s.docs.forEach(d => { out[c][d.id] = d.data(); }); }
  const b = Buffer.from(JSON.stringify(out)).toString('base64');
  for (let i = 0; i < b.length; i += 4000) console.log('EXO ' + b.slice(i, i + 4000));
  console.log('EXO-FIN');
})().catch(e => { console.error(e); process.exit(1); });
