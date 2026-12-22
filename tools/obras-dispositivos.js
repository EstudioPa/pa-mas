// Privacidad entre obras: anota en dispositivos/{uid}.obras las obras de cada celular (cliente: proyectos.clienteIds; maestro: asignaciones).
// Sin APLICAR=si solo muestra lo que haría. Respaldo del doc antes de escribir en dispositivosRespaldo/{uid}--obras.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), aplicar = process.env.APLICAR === 'si';
  const proy = await db.collection('proyectos').get(), asig = await db.collection('asignaciones').get(), disp = await db.collection('dispositivos').get();
  const obras = {};
  proy.docs.forEach(p => (p.data().clienteIds || []).forEach(u => { (obras[u] = obras[u] || new Set()).add(p.id); }));
  asig.docs.forEach(a => (a.data().obras || []).forEach(o => { (obras[a.id] = obras[a.id] || new Set()).add(o); }));
  for (const d of disp.docs) {
    const x = d.data(), antes = x.obras || [], nuevo = [...new Set([...antes, ...(obras[d.id] || [])])].sort();
    const cambia = nuevo.join('|') !== [...antes].sort().join('|');
    console.log('OD ' + JSON.stringify({ uid: d.id.slice(0, 6), rol: x.rol, nombre: x.nombre, activo: x.activo, antes, nuevo, cambia }));
    if (cambia && aplicar) { await db.doc('dispositivosRespaldo/' + d.id + '--obras').set(x); await db.doc('dispositivos/' + d.id).update({ obras: nuevo }); }
  }
  console.log('OD fin aplicar=' + aplicar);
})().catch(e => { console.error(e); process.exit(1); });
