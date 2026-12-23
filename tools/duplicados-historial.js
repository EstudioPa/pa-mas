// Busca gastos/ingresos con origen 'planilla' que ya están en el historial del Excel (misma obra, fecha, monto). Sin APLICAR solo lista.
// APLICAR=1 y ASIS=["sh-..."]: respalda en gastosRespaldo/{id} (o ingresosRespaldo) y borra solo esos ids. Pedido 23-12.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => { const db = getFirestore(), quitar = JSON.parse(process.env.ASIS || '[]'), aplicar = process.env.APLICAR === '1';
  for (const col of ['gastos', 'ingresos']) { const s = await db.collection(col).where('origen', '==', 'planilla').get();
    for (const d of s.docs) { const x = d.data(), h = (await db.doc('historial/' + x.obra + '--' + String(x.fecha).slice(0, 7)).get()).data() || {};
      const otros = (await db.collection(col).where('obra', '==', x.obra).where('fecha', '==', x.fecha).get()).docs.filter(o => o.id !== d.id && Math.round(Number(o.data().monto)) === Math.round(Number(x.monto)));
      const enH = (col === 'ingresos' ? h.i : h.g || []).filter(l => l.f === x.fecha && Math.round(Number(l.m)) === Math.round(Number(x.monto)));
      console.log('DH ' + col + '/' + d.id + ' ' + x.obra + ' ' + x.fecha + ' ' + x.monto + ' ' + (x.descripcion || x.nota) + ' | historial:' + enH.length + ' app:' + otros.length);
      if (aplicar && quitar.includes(d.id)) { await db.doc(col + 'Respaldo/' + d.id).set(Object.assign({}, x, { borradoEn: new Date().toISOString(), motivo: 'duplicado del historial del Excel' })); await d.ref.delete(); console.log('DH borrado ' + d.id + ' (respaldo en ' + col + 'Respaldo)'); } } }
})().catch(e => { console.error(e); process.exit(1); });
