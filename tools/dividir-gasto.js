// Divide un gasto en varias partes (ej. trato repartido entre maestros). ASIS = {"id":"sh-...","partes":[{"maestro":"Daniel","monto":400000,"descripcion":"..."}]}.
// Las partes deben sumar el monto original. Respaldo del original en gastosRespaldo/{id}. Pedido 24-12.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => { const a = JSON.parse(process.env.ASIS || '{}'), db = getFirestore(), ref = db.doc('gastos/' + a.id), d = await ref.get();
  if (!d.exists) throw new Error('no existe ' + a.id); const x = d.data(), suma = (a.partes || []).reduce((s, p) => s + Number(p.monto), 0);
  if (suma !== Math.round(Number(x.monto))) throw new Error('las partes suman ' + suma + ' y el gasto es ' + x.monto);
  await db.doc('gastosRespaldo/' + a.id).set(Object.assign({}, x, { divididoEn: new Date().toISOString() }));
  for (const [i, p] of a.partes.entries()) { const n = Object.assign({}, x, { monto: Number(p.monto), maestro: p.maestro, proveedor: p.maestro, descripcion: p.descripcion || x.descripcion, divididoDe: a.id });
    await db.doc('gastos/' + a.id + '-' + (i + 1)).set(n); console.log('DG creado ' + a.id + '-' + (i + 1) + ' ' + p.maestro + ' ' + p.monto); }
  await ref.delete(); console.log('DG borrado original ' + a.id + ' (respaldo en gastosRespaldo)');
})().catch(e => { console.error(e); process.exit(1); });
