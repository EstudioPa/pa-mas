// Corrige asistenciaHist 2026 con la hoja ASISTENCIA de la planilla (ASIS = JSON {maestro: 365 letras}). APLICAR=1 escribe; antes guarda respaldo.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
const COD = { T: '✓', X: 'X', V: 'V', M: 'MD', F: 'F', D: 'DE', R: 'RE', A: 'AD' };
(async () => {
  const db = getFirestore(), asis = JSON.parse(process.env.ASIS), aplicar = process.env.APLICAR === '1';
  for (const [m, s] of Object.entries(asis)) {
    const dias = {}; for (let j = 0; j < 365; j++) { const c = COD[s[j]]; if (!c) continue; const d = new Date(Date.UTC(2026, 0, 1 + j)); dias[d.toISOString().slice(5, 10)] = c; }
    const ref = db.doc('asistenciaHist/' + m + '--2026'), snap = await ref.get(), viejo = snap.exists ? (snap.data().dias || {}) : {};
    const cambios = []; for (const k of [...new Set([...Object.keys(viejo), ...Object.keys(dias)])].sort()) if ((viejo[k] || '') !== (dias[k] || '')) cambios.push(k + ':' + (viejo[k] || '·') + '→' + (dias[k] || '·'));
    console.log('ASIS ' + m + ' ' + (snap.exists ? '' : '(nuevo) ') + cambios.length + ' cambios: ' + cambios.join(' '));
    if (aplicar && cambios.length) {
      if (snap.exists) await db.doc('asistenciaHistRespaldo/' + m + '--2026--20261222').set(snap.data());
      await ref.set(Object.assign({}, snap.exists ? snap.data() : { maestro: m, anio: 2026 }, { dias, corregido: '2026-12-22 desde hoja ASISTENCIA' }));
    }
  }
  console.log('ASIS ' + (aplicar ? 'APLICADO' : 'SOLO REVISIÓN'));
})().catch(e => { console.error(e); process.exit(1); });
