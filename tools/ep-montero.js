// Fija el avance al corte de A.1 (70 %) y A.2 (95 %) en el estado de pago de Casa Montero (pedido 22-12).
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const ref = getFirestore().collection('estadosPago').doc('casa-montero'), s = await ref.get();
  const base = { corte: '2027-01-01', n: '2', ant: 10, antTxt: 'Anticipo para cubrir enero', ext: 720000, extTxt: 'Retiro de material del terreno', meta: 98.5, proy: {}, conProy: true };
  const d = s.exists ? s.data() : base; console.log('ANTES ' + JSON.stringify(d));
  for (const k of Object.keys(base)) if (d[k] == null || d[k] === '' || d[k] === 0) d[k] = base[k];
  d.proy = Object.assign({}, d.proy || {}); delete d.proy['A-1']; delete d.proy['A-2']; d.proy['A.1'] = 70; d.proy['A.2'] = 95; d.actualizado = new Date().toISOString();
  await ref.set(d); console.log('DESPUES ' + JSON.stringify(d));
})().catch(e => { console.error(e); process.exit(1); });
