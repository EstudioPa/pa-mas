// Ajusta % de partidas del estado de pago: ASIS = JSON {"obra":"casa-montero","proy":{"B.9":44}}. Guarda copia previa en estadosPagoRespaldo.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const q = JSON.parse(process.env.ASIS || '{}'); if (!q.obra || !q.proy) throw new Error('falta obra/proy');
  const db = getFirestore(), ref = db.collection('estadosPago').doc(q.obra), s = await ref.get(), d = s.exists ? s.data() : {};
  await db.collection('estadosPagoRespaldo').doc(q.obra + '--' + Date.now()).set(d); console.log('EP ANTES ' + JSON.stringify(d.proy));
  d.proy = Object.assign({}, d.proy || {}, q.proy); Object.assign(d, q.otros || {}); d.rep = (d.rep || []).filter(x => !(x in q.proy)); d.actualizado = new Date().toISOString();
  await ref.set(d); console.log('EP DESPUES ' + JSON.stringify(d.proy) + ' ' + JSON.stringify(q.otros || {}));
})().catch(e => { console.error(e); process.exit(1); });
