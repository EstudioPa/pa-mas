// Manda un aviso de PRUEBA (como un pedido de material) a todos los celulares de los Jefes y muestra el resultado por aparato.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), av = await db.collection('avisos').get();
  const lista = av.docs.map(d => d.data()).filter(x => x.token && (x.rol === 'jefe' || process.env.ASIS === 'todos'));
  console.log('AV aparatos', lista.length, JSON.stringify(lista.map(x => ({ rol: x.rol, aparato: (x.aparato || '').slice(0, 70), actualizado: x.actualizado }))));
  if (!lista.length) return;
  const r = await getMessaging().sendEachForMulticast({ tokens: lista.map(x => x.token), notification: { title: 'PA+ · Pedido de material', body: 'PRUEBA · Cemento (10 sacos) · Casa Montero' }, webpush: { fcmOptions: { link: '/' }, notification: { icon: '/icons/icon-192-v4.png' } } });
  r.responses.forEach((x, i) => console.log('AV envio', i, x.success ? 'OK' : 'ERROR ' + (x.error && x.error.code)));
})().catch(e => { console.error(e); process.exit(1); });
