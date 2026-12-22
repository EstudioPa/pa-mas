// Muestra lo gastado por obra y mes (gastos + historial) para revisar la portada.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), o = {}, add = (obra, f, m, src) => { const k = (obra || 'casa-montero') + ' ' + String(f).slice(0, 7) + ' ' + src; o[k] = (o[k] || 0) + (Number(m) || 0); };
  for (const d of (await db.collection('gastos').get()).docs) { const x = d.data(); add(x.obra, x.fecha, x.monto, 'gastos'); }
  for (const d of (await db.collection('historial').get()).docs) { const h = d.data(); (h.g || []).forEach(l => add(h.obra, l.f, l.m, 'hist')); }
  for (const k of Object.keys(o).sort()) if (/2026-1[12]/.test(k)) console.log('GM ' + k + ' = ' + o[k]);
  const p = (await db.collection('proyectos').get()).docs.map(d => d.id + ':' + (d.data().terminada ? 'terminada' : 'en marcha'));
  console.log('GM proyectos ' + p.join(', '));
})().catch(e => { console.error(e); process.exit(1); });
