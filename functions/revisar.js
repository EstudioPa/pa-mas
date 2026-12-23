// Agentes de PA+: junta los datos de Firestore y aplica las reglas de agentes.js (que se copia desde public/ al publicar).
const path = require('path'), fs = require('fs');
const copia = path.join(__dirname, 'agentes.js');
const A = require(fs.existsSync(copia) ? copia : path.join(__dirname, '..', 'public', 'agentes.js'));

async function juntar(db, hoy, hora, feriados){
  const lun = A.lunesDe(hoy), col = c => db.collection(c).get();
  const [obras, proyectos, partidas, tareas, gas, historial, maestros, manual, dias, hist, corr, libro, informes, pendientes] = await Promise.all([
    col('obras'), col('proyectos'), col('partidas'), col('tareas'), col('gastos'), col('historial'), col('maestros'),
    db.collection('asistenciaManual').where('fecha', '>=', lun).get(), db.collectionGroup('dias').where('fecha', '>=', lun).get(),
    col('asistenciaHist'), db.collection('horasCorregidas').where('fecha', '>=', lun).get(), col('libro'), col('informes'), col('pendientes')]);
  const mapa = s => Object.fromEntries(s.docs.map(d => [d.id, d.data()])), lista = s => s.docs.map(d => Object.assign({}, d.data(), { id: d.id }));
  const marcas = {}; dias.docs.forEach(d => { if (d.ref.parent.parent.parent.id === 'asistencia') (marcas[d.ref.parent.parent.id] = marcas[d.ref.parent.parent.id] || []).push(d.data()); });
  // historial = gastos del Excel, agrupados por mes (mismo id que usa la app en expandirHist)
  const antiguos = []; historial.docs.forEach(h => { const x = h.data(); (x.g || []).forEach((l, k) => antiguos.push({ id: 'h~' + h.id + '~' + k, obra: x.obra, fecha: l.f || '', nFactura: l.n || '', descripcion: l.d || '', monto: Number(l.m) || 0, proveedor: l.p || '', categoria: l.c || '', maestro: l.ma || '' })); });
  return { hoy, hora, feriados, obras: mapa(obras), proyectos: mapa(proyectos), partidas: mapa(partidas), tareas: lista(tareas), gastos: lista(gas).concat(antiguos), maestros: lista(maestros), manual: lista(manual), marcas, hist: lista(hist), horasCorregidas: mapa(corr), libro: lista(libro), informes: lista(informes), pendientes: lista(pendientes) };
}

// Corre en los turnos de las 8:00 y 18:00. agentes/estado = { vistos, avisados, turnos }: qué ya se dio por bueno, qué ya se avisó.
async function revisarAgentes({ db, hoy, hora, feriados, enviar }){
  if (!A.turno(hoy, hora, feriados).length) return [];
  const ref = db.doc('agentes/estado'), est = (await ref.get()).data() || {}, d = await juntar(db, hoy, hora, feriados);
  const marca = hoy + (hora < 12 ? '-8' : '-18'), av = A.avisos(d, A.revisar(d, est.vistos), est.avisados).filter(a => (est.turnos || {})[a.agente] !== marca);
  if (!av.length) return [];
  const s = await db.collection('avisos').where('rol', '==', 'jefe').get(), tokens = s.docs.map(x => x.data().token), ahora = new Date().toISOString();
  for (const a of av) {
    // Sin ids no se manda «avisados»: un mapa vacío con merge borraría lo ya avisado.
    await ref.set(Object.assign({ turnos: { [a.agente]: marca } }, a.ids ? { avisados: Object.fromEntries(a.ids.map(i => [i, ahora])) } : {}), { merge: true });
    await enviar(tokens, a.titulo, a.texto);
  }
  return av;
}
module.exports = { juntar, revisarAgentes, A };
