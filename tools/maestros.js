// Solo lectura: fichas de maestros activos (valores, cuenta) y marcas de los últimos 10 días, para revisar el pago semanal.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
(async () => {
  const db = getFirestore(), desde = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10);
  const hora = r => r ? new Date(r.hora).toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false }) : '--';
  for (const d of (await db.collection('maestros').get()).docs) {
    const m = d.data(); console.log(['MAE', d.id, m.nombre, m.baja ? 'BAJA' : 'activo', 'dia=' + (m.valorDia || 0), 'hora=' + (m.valorHora || 0), m.userId ? 'con cuenta' : 'sin cuenta'].join(' | '));
    if (m.userId) for (const a of (await db.collection('asistencia/' + m.userId + '/dias').where('fecha', '>=', desde).get()).docs) { const r = a.data(); console.log('   MARCA', r.fecha, r.obra, hora(r.entrada), 'a', hora(r.salida)); }
  }
  for (const a of (await db.collection('asistenciaManual').where('fecha', '>=', desde).get()).docs) { const r = a.data(); console.log('MANUAL', r.fecha, r.maestro, r.codigo || (r.presente ? '✓' : 'X')); }
})().catch(e => { console.error(e); process.exit(1); });
