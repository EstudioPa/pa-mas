// Estado de pago N° 2 de Casa Montero (pedido 22-12): A.1 70 %, A.2 95 %, fitting y electricidad en 0 %, mano de obra proyectada fija.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const ref = getFirestore().collection('estadosPago').doc('casa-montero'), s = await ref.get();
  const d = s.exists ? s.data() : {}; console.log('ANTES ' + JSON.stringify(d));
  d.proy = Object.assign({}, d.proy || {}, { 'A.1': 70, 'A.2': 95, 'G.1': 0, 'G.2': 0 });
  d.proyM = Object.assign({}, d.proyM || {}, { J: Number(process.env.MO || 4000000) });
  d.rep = (d.rep || []).filter(x => !['A.1','A.2','G.1','G.2'].includes(x)); d.conProy = true; d.actualizado = new Date().toISOString();
  await ref.set(d); console.log('DESPUES ' + JSON.stringify(d));
})().catch(e => { console.error(e); process.exit(1); });
