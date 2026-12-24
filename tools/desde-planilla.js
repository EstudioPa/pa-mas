// Pasa a PA+ lo anotado a mano en la planilla 2027 (pedido 23-12: «anotar en cualquiera de las dos»). Lo usa la tarea «Sincronizar app con planilla».
// ASIS = [{tipo:'gasto'|'pago_maestro'|'abono', obra:'casa-montero', fecha:'AAAA-MM-DD', monto, nFactura?, descripcion, proveedor?, categoria?, maestro?, fila?:'CASA MONTERO!A84'}]
// El id sale de obra+fecha+monto+descripción: si ya existe, no se vuelve a crear (no duplica). Sin APLICAR=1 solo muestra.
const crypto = require('crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'pa-mas' });
async function yaEsta(db, col, x){ const m = Math.round(x.monto), mes = x.fecha.slice(0, 7);
  const q = await db.collection(col).where('obra', '==', x.obra).where('fecha', '==', x.fecha).get(); if (q.docs.some(d => Math.round(Number(d.data().monto)) === m)) return true;
  const h = (await db.doc('historial/' + x.obra + '--' + mes).get()).data() || {}; return (col === 'ingresos' ? h.i : h.g || []).some(l => l.f === x.fecha && Math.round(Number(l.m)) === m); }
(async () => {
  const db = getFirestore(), lista = JSON.parse(process.env.ASIS || '[]'), aplicar = process.env.APLICAR === '1', ahora = new Date().toISOString();
  for (const x of lista) {
    if (!x.obra || !/^\d{4}-\d{2}-\d{2}$/.test(x.fecha || '') || !(Number(x.monto) > 0)) { console.log('DP malo ' + JSON.stringify(x)); continue; }
    const h = crypto.createHash('sha1').update([x.tipo, x.obra, x.fecha, Math.round(x.monto), String(x.descripcion || '').trim().toLowerCase()].join('|')).digest('hex').slice(0, 16);
    const col = x.tipo === 'abono' ? 'ingresos' : 'gastos', ref = db.doc(col + '/sh-' + h);
    if ((await ref.get()).exists) { console.log('DP ya ' + ref.path); continue; }
    // 23-12: también compara con lo que ya existe con otro id (historial del Excel y lo cargado en la app): misma obra, fecha y monto = ya está.
    if (await yaEsta(db, col, x)) { console.log('DP ya (historial o app) ' + x.obra + ' ' + x.fecha + ' ' + x.monto); continue; }
    const d = x.tipo === 'abono' ? { obra: x.obra, fecha: x.fecha, monto: Math.round(x.monto), nota: String(x.descripcion || '').slice(0, 200), creadoEn: ahora, origen: 'planilla', fila: x.fila || '' }
      : { obra: x.obra, fecha: x.fecha, monto: Math.round(x.monto), descripcion: String(x.descripcion || '').slice(0, 200), proveedor: String(x.proveedor || x.maestro || '').slice(0, 80), nFactura: String(x.nFactura || ''),
          categoria: x.tipo === 'pago_maestro' ? 'J' : String(x.categoria || '').slice(0, 1), tipo: x.tipo === 'pago_maestro' ? 'mano_obra' : 'material', creadoEn: ahora, origen: 'planilla', fila: x.fila || '', partida: String(x.partida || ''),
          ...(x.tipo === 'pago_maestro' ? { maestro: String(x.maestro || ''), modoPago: 'dia' } : {}), ...(x.porPagar ? { porPagar: true } : {}) };
    console.log('DP ' + (aplicar ? 'creado ' : 'crearía ') + ref.path + ' ' + JSON.stringify(d));
    if (aplicar) await ref.set(d);
  }
  console.log('DP fin');
})().catch(e => { console.error(e); process.exit(1); });
