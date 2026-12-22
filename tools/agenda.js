// Agrega eventos a la agenda desde el chat con Claude. ASIS = JSON [{titulo, fecha:'AAAA-MM-DD', hora:'HH:MM'|'', para:'jefes'|'todos', obra:''}]. Sin ASIS lista lo próximo.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore();
  if (process.env.ASIS) for (const e of JSON.parse(process.env.ASIS)) {
    if (!e.titulo || !/^\d{4}-\d{2}-\d{2}$/.test(e.fecha || '')) { console.log('AG malo', JSON.stringify(e)); continue; }
    const r = db.collection('agenda').doc(); await r.set({ titulo: String(e.titulo).slice(0, 120), fecha: e.fecha, hora: e.hora || '', para: e.para === 'todos' ? 'todos' : 'jefes', obra: e.obra || '', dicho: 'Agregado por Claude', creadoEn: new Date().toISOString() });
    console.log('AG agregado', r.id, e.fecha, e.hora || '', e.titulo);
  }
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
  const s = await db.collection('agenda').where('fecha', '>=', hoy).get();
  s.docs.map(d => d.data()).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).forEach(a => console.log('AG prox', a.fecha, a.hora, a.para, a.titulo));
})().catch(e => { console.error(e); process.exit(1); });
