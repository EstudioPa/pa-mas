// Muestra lo que encuentran los agentes hoy, sin avisar ni escribir nada. ASIS = JSON {hoy, hora} para simular otro turno.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { juntar, A } = require('../functions/revisar.js');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const o = process.env.ASIS ? JSON.parse(process.env.ASIS) : {}, db = getFirestore();
  const hoy = o.hoy || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()), hora = o.hora || 18;
  const est = (await db.doc('agentes/estado').get()).data() || {}, d = await juntar(db, hoy, hora, new Set(o.feriados || ['2026-12-25', '2027-01-01'])), r = A.revisar(d, est.vistos);
  for (const k in r) { console.log('AGT ==', k, r[k].length); r[k].forEach(x => console.log('AGT', x.nivel, '|', x.titulo, '|', x.detalle)); }
  A.avisos(d, r, est.avisados).forEach(a => console.log('AGT AVISO', a.titulo, '|', a.texto));
  console.log('AGT aparatos de Jefes con avisos:', (await db.collection('avisos').where('rol', '==', 'jefe').get()).size);
})().catch(e => { console.error(e); process.exit(1); });
