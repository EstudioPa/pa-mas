// Lista los informes de avance publicados al cliente y, si se le pasan ids, los borra.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore();
  const borrar = String(process.env.BORRAR || '').split(',').map(s => s.trim()).filter(Boolean);
  const s = await db.collection('informes').get();
  const v = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  console.log('INFORMES: ' + v.length);
  for (const i of v) console.log(['INF', i.id, i.obra, i.fecha, JSON.stringify(i.titulo || ''), 'avance=' + i.avanceGeneral, 'ep=' + (i.ep ? i.ep.monto : ''), 'fotos=' + (i.fotos || []).length].join(' | '));
  const pr = (await db.doc('proyectos/casa-montero').get()).data() || {}; console.log('INF clientes casa-montero: ' + (pr.clienteIds || []).length);
  for (const id of borrar) { if (!v.find(x => x.id === id)) { console.log('NO EXISTE ' + id); continue; } await db.collection('informes').doc(id).delete(); console.log('BORRADO ' + id); }
})().catch(e => { console.error(e); process.exit(1); });
