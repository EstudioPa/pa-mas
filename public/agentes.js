/* PA+ · Agentes. Las reglas de los 4 agentes viven solo aquí y las usan los dos lados:
     - la app (index.html), para mostrar al momento lo que hay que revisar;
     - functions/revisar.js, para avisar al celular aunque nadie abra la app (firebase.json copia este archivo al publicar).
   Son reglas fijas, sin servicio de IA: no tienen costo por uso. Solo avisan y proponen: no pagan, no borran ni publican. */
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.PAAgentes = fabrica(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = v => Number(v) || 0;
  const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const clave = (...p) => p.map(x => plano(x).replace(/ /g, '_')).join('--').slice(0, 200);
  const clp = n => '$' + String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const pct = n => String(Math.round(n)) + ' %';
  const sumaDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const diaSem = f => new Date(f + 'T12:00:00Z').getUTCDay();
  const difDias = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
  const lunesDe = f => sumaDias(f, -((diaSem(f) + 6) % 7));
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const corta = f => f.slice(8, 10) + '-' + f.slice(5, 7);
  const diaTxt = f => DIAS[diaSem(f)] + ' ' + Number(f.slice(8, 10));
  const cap = s => { const t = String(s || '').trim(), may = (t.match(/[A-ZÁÉÍÓÚÑ]/g) || []).length, x = may > t.replace(/[^a-záéíóúñ]/gi, '').length / 2 ? t.toLowerCase() : t; return x.charAt(0).toUpperCase() + x.slice(1); };
  const unir = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
  const CATS = { A: 'Preparación de terreno', B: 'Obra gruesa', C: 'Paramentos y techumbre', D: 'Revestimientos', E: 'Baños y muebles', F: 'Ventanas', G: 'Instalaciones', H: 'Terminaciones', I: 'Otros e insumos', J: 'Mano de obra', K: 'Extra clientes' };
  const enMarcha = d => Object.keys(Object.assign({}, d.obras, d.proyectos)).filter(k => !((d.proyectos || {})[k] || {}).terminada);
  const nomObra = (d, k) => ((d.proyectos || {})[k] || {}).nombre || ((d.obras || {})[k] || {}).nombre || k;
  const listaPar = (d, k) => ((d.partidas || {})[k] || {}).lista || [];
  const cerrada = x => !!(x && (x.cerrada || x.estado === 'terminada'));
  const esPrueba = m => /^piwi\b/i.test(String(m.nombre || '').trim());
  const habil = (f, fer) => { const w = diaSem(f); return w >= 1 && w <= 5 && !(fer && fer.has(f)); };

  // ---------- 1. Pago de maestros: días de esta semana que faltan para poder pagar ----------
  // Mismos criterios que Maestros › Pago semanal (codigosAnio y diaPago en index.html).
  function pago(d) {
    const lun = lunesDe(d.hoy), por = {};
    for (const m of d.maestros || []) {
      if (m.baja || esPrueba(m)) continue;
      const desde = m.reingreso || m.ingreso || '', marcas = m.userId ? (d.marcas || {})[m.userId] || [] : [];
      const falta = (f, que) => { por[f] = por[f] || {}; (por[f][que] = por[f][que] || []).push(m.nombre); };
      for (let i = 0; i < 5; i++) {
        const f = sumaDias(lun, i); if (f > d.hoy) break; if (f < desde) continue;
        const cor = (d.horasCorregidas || {})[f + '--' + m.id]; if (cor && cor.entrada && cor.salida) continue;
        const man = (d.manual || []).filter(r => r.maestro === m.id && r.fecha === f).map(r => r.codigo || (r.presente ? '✓' : r.ausente ? 'X' : '')).filter(Boolean);
        const ms = marcas.filter(r => r.fecha === f && r.entrada), hist = (((d.hist || []).find(h => h.maestro === m.id && String(h.anio) === f.slice(0, 4)) || {}).dias || {})[f.slice(5)];
        const abierta = ms.some(r => !r.salida), hoyAun = f === d.hoy && d.hora < 18;
        if (hoyAun) continue; // la jornada de hoy todavía no termina
        if (ms.length) { if (abierta && !man.includes('✓')) falta(f, 'sin salida'); continue; }
        const cod = man[man.length - 1] || hist || '';
        if (cod === 'MD') falta(f, 'medio día sin horas');
        else if (!cod && habil(f, d.feriados)) falta(f, 'sin marcar');
      }
    }
    return Object.keys(por).sort().map(f => { const q = Object.keys(por[f]), quienes = [].concat(...q.map(x => por[f][x]));
      return { id: clave('pago', f), agente: 'pago', nivel: 'alto', dia: f, quienes, titulo: cap(diaTxt(f)) + ': asistencia incompleta de ' + (quienes.length === 1 ? quienes[0] : quienes.length + ' maestros'), detalle: q.map(x => cap(x) + ': ' + por[f][x].join(', ')).join(' · ') + '.', ir: { a: por[f]['sin marcar'] ? 'asistencia' : 'pago', fecha: f } }; });
  }

  // ---------- 2. Control de gastos: presupuesto y cobros raros ----------
  function gastos(d) {
    const out = [], act = new Set(enMarcha(d)), gs = (d.gastos || []).filter(g => num(g.monto) > 0);
    const nivel = r => r > 1.0001 ? 100 : r >= 0.8 ? 80 : 0;
    const topa = (k, id, nombre, gastado, tope, ir, que) => { const r = gastado / tope, n = nivel(r); if (!n) return;
      out.push({ id: clave('tope', k, id, que, String(n)), agente: 'gastos', nivel: n === 100 ? 'alto' : 'medio', obra: k, ir,
        titulo: nombre + (que === 'mano de obra' ? (n === 100 ? ': se pagó más mano de obra que la presupuestada' : ': ya se pagó el ' + pct(Math.floor(r * 100)) + ' de la mano de obra') : n === 100 ? ' se pasó de su presupuesto' : ' va en ' + pct(Math.floor(r * 100)) + ' de su presupuesto'),
        detalle: nomObra(d, k) + ' · ' + que + ': ' + clp(gastado) + ' de ' + clp(tope) + (n === 100 ? ', ' + clp(gastado - tope) + ' de más' : ', quedan ' + clp(tope - gastado)) }); };
    for (const k of act) {
      const mios = gs.filter(g => g.obra === k && !g.porPagar), pre = ((d.obras || {})[k] || {}).presupuesto || {}, suma = f => mios.filter(f).reduce((a, g) => a + num(g.monto), 0);
      for (const c of Object.keys(CATS)) if (c !== 'K' && num(pre[c])) topa(k, c, c + '. ' + CATS[c], suma(g => g.categoria === c), num(pre[c]), { a: 'cat', cat: c }, c === 'J' ? 'pagado' : 'gastado');
      for (const p of listaPar(d, k)) { if (cerrada(p)) continue; const c = String(p.codigo).charAt(0), nom = p.codigo + ' ' + cap(p.nombre), ir = { a: 'cat', cat: c };
        if (num(p.base)) topa(k, p.codigo, nom, suma(g => g.partida === p.codigo && g.categoria !== 'J'), num(p.base), ir, 'materiales');
        if (num(p.valorMO)) topa(k, p.codigo, nom, suma(g => g.partida === p.codigo && g.categoria === 'J'), num(p.valorMO), ir, 'mano de obra'); }
    }
    // Mismo monto el mismo día en dos obras distintas es un gasto repartido (bencina, baño químico): no se avisa, salvo que repita el N° de factura.
    // Cobros raros: solo lo cargado o fechado en los últimos 30 días, comparado con todo lo anterior.
    const lim = sumaDias(d.hoy, -30), quien = g => plano(g.categoria === 'J' ? g.maestro || g.proveedor : g.proveedor), nf = g => String(g.nFactura || '').replace(/\D/g, '').replace(/^0+/, '');
    const rec = gs.filter(g => act.has(g.obra) && (String(g.fecha) >= lim || String(g.creadoEn || '').slice(0, 10) >= lim));
    const txt = g => (g.proveedor || g.maestro || g.descripcion || 'Gasto') + ' ' + clp(g.monto), vistosPar = new Set();
    const porQuien = {}; for (const g of gs) { const q = quien(g); if (q) (porQuien[q] = porQuien[q] || []).push(g); }
    for (const g of rec) {
      const q = quien(g), ir = { a: 'gasto', id: g.id };
      if (g.fecha > sumaDias(d.hoy, 1) && !g.porPagar) out.push({ id: clave('futuro', g.id, g.fecha), agente: 'gastos', nivel: 'medio', obra: g.obra, ir, titulo: txt(g) + ' tiene una fecha que aún no llega', detalle: nomObra(d, g.obra) + ' · fecha anotada: ' + corta(g.fecha) + '-' + g.fecha.slice(0, 4) + '. ¿Está bien escrita?' });
      if (!q) continue;
      for (const o of porQuien[q]) { if (o === g || o.id === g.id || (g.facturaId && g.facturaId === o.facturaId)) continue;
        const mismaF = nf(g) && nf(g) === nf(o) && num(g.monto) === num(o.monto), sinF = g.obra === o.obra && !(nf(g) && nf(o)) && num(g.monto) === num(o.monto) && num(g.monto) >= 5000 && g.fecha && o.fecha && Math.abs(difDias(g.fecha, o.fecha)) <= (g.categoria === 'J' ? 0 : 1);
        if (!mismaF && !sinF) continue; const par = [g.id, o.id].sort().join('|'); if (vistosPar.has(par)) continue; vistosPar.add(par);
        out.push({ id: clave('repetido', par), agente: 'gastos', nivel: 'alto', obra: g.obra, ir, titulo: txt(g) + ' puede estar repetido', detalle: (mismaF ? 'Misma factura N° ' + g.nFactura : 'Mismo proveedor y monto') + ': ' + [g, o].map(x => corta(String(x.fecha)) + ' en ' + nomObra(d, x.obra)).join(' y ') + '.' }); }
      if (g.categoria === 'J' || num(g.monto) < 300000) continue;
      const ant = porQuien[q].filter(o => o !== g && o.id !== g.id && String(o.fecha) <= String(g.fecha)).map(o => num(o.monto)).sort((a, b) => a - b); if (ant.length < 5) continue;
      const max = ant[ant.length - 1], med = ant[Math.floor(ant.length / 2)];
      if (num(g.monto) > max * 1.5 && num(g.monto) > med * 4) out.push({ id: clave('alto', g.id, String(g.monto)), agente: 'gastos', nivel: 'medio', obra: g.obra, ir, titulo: txt(g) + ' es mucho más de lo normal', detalle: nomObra(d, g.obra) + ' · ' + corta(String(g.fecha)) + '. Lo más alto que le habían pagado a ese proveedor es ' + clp(max) + '.' });
    }
    return out;
  }

  // ---------- 3. Avance de obra: Gantt contra lo hecho, y qué comprar ----------
  const LARGA = 40; // partidas de casi toda la obra (generalidades, insumos): no tienen un atraso que medir
  function gantt(d, k) {
    const ini = ((d.proyectos || {})[k] || {}).inicio; if (!ini) return [];
    const par = {}; listaPar(d, k).forEach(p => { par[p.codigo] = p; });
    return (d.tareas || []).filter(t => t.obra === k && num(t.durSem) > 0 && num(t.durSem) < LARGA).map(t => {
      const desde = sumaDias(ini, Math.round((num(t.inicioSem) - 1) * 7)), hasta = sumaDias(ini, Math.round((num(t.inicioSem) - 1 + num(t.durSem)) * 7) - 1);
      const p = par[t.codigo], av = cerrada(p) ? 100 : Math.min(100, num(t.avance)), dur = difDias(desde, hasta) + 1;
      return { t, p, desde, hasta, av, esp: Math.max(0, Math.min(1, (difDias(desde, d.hoy) + 1) / dur)) * 100, nom: t.codigo + ' ' + cap(t.nombre), reporte: !!t.actualizadoEn };
    }).sort((a, b) => a.desde.localeCompare(b.desde) || num(a.t.orden) - num(b.t.orden));
  }
  function avance(d) {
    const out = [];
    for (const k of enMarcha(d)) {
      const g = gantt(d, k), nom = nomObra(d, k), sinRep = [], ir = x => ({ a: 'tarea', id: x.t.id });
      for (const x of g) {
        if (x.av >= 100 || x.desde > d.hoy) continue;
        if (x.hasta < d.hoy) out.push({ id: clave('atraso', x.t.id), agente: 'avance', nivel: 'alto', obra: k, ir: ir(x), titulo: x.nom + ' debía terminar el ' + corta(x.hasta), detalle: nom + ' · ' + (x.reporte ? 'va en ' + pct(x.av) + '.' : 'nadie ha anotado avance. Si ya está lista, anótala en 100 %.') });
        else if (!x.reporte && !x.av) { if (x.esp >= 25) sinRep.push(x); }
        else if (x.av + 15 < x.esp) out.push({ id: clave('lento', x.t.id), agente: 'avance', nivel: 'medio', obra: k, ir: ir(x), titulo: x.nom + ' viene atrasada', detalle: nom + ' · va en ' + pct(x.av) + ' y según la Gantt debería ir en ' + pct(x.esp) + '. Termina el ' + corta(x.hasta) + '.' });
      }
      if (sinRep.length) out.push({ id: clave('sinreporte', k), agente: 'avance', nivel: 'medio', obra: k, ir: { a: 'gantt' }, titulo: (sinRep.length === 1 ? '1 partida en curso' : sinRep.length + ' partidas en curso') + ' sin avance anotado', detalle: nom + ' · ' + sinRep.map(x => x.nom).join(', ') + '. Sin eso no se puede saber si van a tiempo.' });
      const mios = (d.gastos || []).filter(q => q.obra === k && q.categoria !== 'J');
      for (const x of g) { const falta = difDias(d.hoy, x.desde); if (falta <= 0 || falta > 21 || x.av > 0 || !x.p || !num(x.p.base)) continue;
        const suma = f => mios.filter(f).reduce((a, q) => a + num(q.monto), 0), ya = suma(q => q.partida === x.t.codigo); if (ya >= num(x.p.base) * 0.5) continue;
        const c = String(x.t.codigo).charAt(0), sueltas = suma(q => q.categoria === c && !q.partida);
        out.push({ id: clave('comprar', x.t.id), agente: 'avance', nivel: 'info', obra: k, ir: { a: 'cat', cat: c }, titulo: 'Comprar para ' + x.nom + ': parte el ' + corta(x.desde), detalle: nom + (falta === 1 ? ' · falta 1 día' : ' · faltan ' + falta + ' días') + '. Materiales presupuestados: ' + clp(x.p.base) + '. Facturas de esta partida: ' + clp(ya) + (sueltas ? ' (hay ' + clp(sueltas) + ' en ' + CATS[c] + ' sin partida asignada, puede ser parte de esto)' : '') + '.' }); }
    }
    return out;
  }

  // ---------- 4. Borrador del informe semanal al cliente (sin montos: lo lee el cliente) ----------
  const FALTA = '[Completar'; // la app no deja publicar mientras quede esta marca
  function borrador(d, k) {
    const g = gantt(d, k), hace7 = sumaDias(d.hoy, -7), en14 = sumaDias(d.hoy, 14), sin = x => cap(x.t.nombre), bloque = (t, l) => l.length ? t + '\n' + l.map(x => '- ' + x).join('\n') : '';
    const hecho = g.filter(x => x.av > 0 && String(x.t.actualizadoEn || '').slice(0, 10) >= hace7);
    const curso = g.filter(x => x.av < 100 && x.desde <= d.hoy && !hecho.includes(x)), viene = g.filter(x => x.av < 100 && x.desde > d.hoy && x.desde <= en14);
    const libro = (d.libro || []).filter(e => e.obra === k && String(e.fecha || '').slice(0, 10) >= hace7).map(e => 'N° ' + e.numero + ': ' + e.asunto);
    const pend = (d.pendientes || []).filter(p => p.obra === k && !p.listo).map(p => p.titulo + (p.limite ? ' (antes del ' + corta(p.limite) + ')' : ''));
    return [hecho.length ? bloque('Esta semana:', hecho.map(x => sin(x) + (x.av >= 100 ? ': terminado' : ': ' + pct(x.av) + ' de avance'))) : 'Esta semana:\n- ' + FALTA + ': qué se hizo esta semana]',
      bloque('En curso, según el programa:', curso.map(sin)), bloque('Lo que viene:', viene.map(x => sin(x) + ', desde el ' + corta(x.desde))), bloque('Anotado en el libro de obra:', libro), bloque('Necesitamos de ustedes:', pend)].filter(Boolean).join('\n\n');
  }
  function informe(d) {
    return enMarcha(d).filter(k => gantt(d, k).length).map(k => {
      const ult = (d.informes || []).filter(i => i.obra === k).map(i => String(i.fecha).slice(0, 10)).sort().pop();
      if (ult && difDias(ult, d.hoy) < 5) return null; const falta = borrador(d, k).includes(FALTA);
      return { id: clave('informe', k, lunesDe(d.hoy)), agente: 'informe', nivel: 'info', obra: k, ir: { a: 'informe' }, titulo: 'Borrador del informe de ' + nomObra(d, k), detalle: (ult ? 'El último informe es del ' + corta(ult) + '. ' : 'Todavía no hay informes publicados. ') + (falta ? 'Falta que completes qué se hizo esta semana, porque nadie anotó avance.' : 'Léelo, cámbiale lo que quieras y publícalo tú.') };
    }).filter(Boolean);
  }

  const AGENTES = [
    { k: 'pago', nombre: 'Pago de maestros', cuando: 'Jueves a las 18:00, y el viernes a las 8:00 si falta algo', bien: 'No falta ningún día por marcar esta semana.' },
    { k: 'gastos', nombre: 'Control de gastos', cuando: 'Días hábiles a las 8:00, si aparece algo nuevo', bien: 'Ninguna partida cerca de su tope y ningún cobro raro.' },
    { k: 'avance', nombre: 'Avance de obra', cuando: 'El primer día hábil de la semana a las 8:00', bien: 'Nada atrasado ni por comprar en las próximas 3 semanas.' },
    { k: 'informe', nombre: 'Informe al cliente', cuando: 'El último día hábil de la semana a las 18:00', bien: 'El cliente ya tiene un informe reciente.' }];
  // «Está bien»: en gastos queda resuelto; en avance vuelve a aparecer a los 7 días si sigue igual.
  const visto = (it, vistos, hoy) => { const v = (vistos || {})[it.id]; return !!v && (it.agente !== 'avance' || difDias(String(v).slice(0, 10), hoy) < 7); };
  function revisar(d, vistos) { const r = { pago: pago(d), gastos: gastos(d), avance: avance(d), informe: informe(d) }; for (const k in r) r[k] = r[k].filter(it => !visto(it, vistos, d.hoy)); return r; }

  // Qué agentes avisan en este turno (8:00 o 18:00). Si el viernes es feriado, el pago se revisa también el día antes del último día hábil.
  function turno(hoy, hora, fer) {
    const lun = lunesDe(hoy), sem = [0, 1, 2, 3, 4].map(i => sumaDias(lun, i)).filter(f => habil(f, fer)), pri = sem[0], ult = sem[sem.length - 1], pen = sem[sem.length - 2], q = [];
    if (hora < 12) { if (hoy === ult) q.push('pagoFalta'); if (habil(hoy, fer)) q.push('gastos'); if (hoy === pri) q.push('avance'); }
    else { if (diaSem(hoy) === 4 || hoy === pen) q.push('pago'); if (hoy === ult) q.push('informe'); }
    return q;
  }
  const lista = (its, n) => its.slice(0, n).map(x => x.titulo).join(' · ') + (its.length > n ? ' · y ' + (its.length - n) + ' más' : '');
  // «martes 22 (8 maestros) · miércoles 23 (Byron Forrich)»: agrupado por día, para que quepa en la notificación.
  const porDia = its => its.map(x => diaTxt(x.dia) + ' (' + (x.quienes.length > 3 ? x.quienes.length + ' maestros' : x.quienes.join(', ')) + ')').join(' · ');
  // Avisos al celular de este turno. avisados = gastos ya avisados, para no repetir.
  function avisos(d, r, avisados) {
    const out = [], q = turno(d.hoy, d.hora, d.feriados), T = 'PA+ · Agente de ';
    if (q.includes('pago')) out.push({ agente: 'pago', titulo: T + 'pago', texto: r.pago.length ? 'Antes de pagar falta completar: ' + porDia(r.pago) : 'La asistencia de la semana está completa. Solo queda revisar y pagar.' });
    if (q.includes('pagoFalta') && r.pago.length) out.push({ agente: 'pago', titulo: T + 'pago', texto: 'Para pagar esta semana todavía falta completar: ' + porDia(r.pago) });
    if (q.includes('gastos')) { const n = r.gastos.filter(x => !(avisados || {})[x.id]); if (n.length) out.push({ agente: 'gastos', titulo: T + 'gastos', texto: lista(n, 3), ids: n.map(x => x.id) }); }
    if (q.includes('avance')) { const at = r.avance.filter(x => x.nivel !== 'info'), co = r.avance.filter(x => x.nivel === 'info'); if (at.length || co.length) out.push({ agente: 'avance', titulo: T + 'avance', texto: [lista(at, 2), lista(co, 2)].filter(Boolean).join(' · ') }); }
    if (q.includes('informe') && r.informe.length) out.push({ agente: 'informe', titulo: T + 'informes', texto: lista(r.informe, 3) + '. Ábrelo para revisarlo y publicarlo.' });
    return out;
  }
  return { AGENTES, FALTA, revisar, borrador, avisos, turno, lunesDe };
});
