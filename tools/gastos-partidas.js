// Lista compras de una obra con partida y la carta Gantt; con APLICAR=1 y ASIS={"obra":..,"asig":{gastoId:"A.2",...}} asigna partida (y su categoría), con respaldo.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), a = process.env.ASIS ? JSON.parse(process.env.ASIS) : {}, obra = a.obra || 'casa-montero';
  if (process.env.APLICAR === '1' && a.asig) {
    for (const [id, par] of Object.entries(a.asig)) { const r = db.doc('gastos/' + id), d = await r.get(); if (!d.exists || d.data().obra !== obra) { console.log('GP no existe ' + id); continue; }
      await db.doc('gastosRespaldo/' + id + '--20261222').set(d.data()); await r.update(d.data().categoria === 'J' || d.data().tipo === 'mano_obra' ? { partida: par, categoria: 'J' } : { partida: par, categoria: par.charAt(0) }); console.log('GP ok ' + id + ' ' + par); }
    console.log('GP fin aplicado'); return; }
  const p = await db.doc('partidas/' + obra).get(); for (const x of (p.data() || {}).lista || []) console.log('GP P ' + JSON.stringify({ c: x.codigo, n: x.nombre, base: x.base, mo: x.valorMO }));
  const o = await db.doc('obras/' + obra).get(), pr = await db.doc('proyectos/' + obra).get(); console.log('GP O ' + JSON.stringify({ inicio: (o.data() || {}).inicio, inicioP: (pr.data() || {}).inicio }));
  const t = await db.collection('tareas').where('obra', '==', obra).get(); for (const d of t.docs) { const x = d.data(); console.log('GP T ' + JSON.stringify({ c: x.codigo, i: x.inicioSem, d: x.durSem, av: x.avance })); }
  const g = await db.collection('gastos').where('obra', '==', obra).get();
  for (const d of g.docs) { const x = d.data(); if (x.categoria === 'J') continue; console.log('GP G ' + JSON.stringify({ id: d.id, f: x.fecha, m: x.monto, cat: x.categoria, par: x.partida || '', prov: x.proveedor, det: x.descripcion })); }
})().catch(e => { console.error(e); process.exit(1); });
