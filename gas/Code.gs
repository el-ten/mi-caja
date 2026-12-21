// Mi Caja · servidor de la planilla (Apps Script) · versión 2.9.0
// Archivo generado: no editar a mano. Fuente: js/core.js + tools/gas-adapter.js (repo el-ten/mi-caja).

// Lógica del servidor de Mi Caja. Es la misma en tres lugares:
//  - Code.gs (Apps Script, pegado en la planilla): la arma tools/build.mjs a partir de este archivo;
//  - el simulador del modo demo (js/mock.js);
//  - las pruebas automáticas.
// Por eso no usa módulos del navegador ni de Apps Script: todo lo de afuera llega por "db".
//
// db = {
//   mov(): filas de 01_MOVIMIENTOS (A:R, sin encabezado; fechas como 'aaaa-mm-dd' o número de serie)
//   aju(): filas de 04_APP_AJUSTES (A:G, sin encabezado)
//   inicio(): fila INICIO de 05_APP_INICIO (A:G) o null
//   cuentas(), categorias(): filas de 06 y 07 (sin encabezado)
//   pagos(): lista de formas de pago (03_CONFIGURACION!E1:E7)
//   subcats(): lista de subcategorías (validación de 01_MOVIMIENTOS!F)
//   writeMov(index|null, fila), writeAju(index|null, fila): null = fila nueva al final de los datos
//   getProp(k), setProp(k, v): memoria chica del servidor (para no duplicar ajustes)
//   invMov(), invVal(): filas de 09_INV_MOVIMIENTOS (A:N) y 10_INV_VALORES (A:E); [] si la hoja todavía no existe
//   writeInvMov(index|null, fila), writeInvVal(index|null, fila): crean la hoja si falta
// }

const MC_TYPES = ['Gasto', 'Ingreso', 'Transferencia propia', 'Ajuste', 'Saldo inicial'];
// Versión del programa de la planilla. Subirla cuando cambie algo que la app necesite: la app avisa si la planilla tiene una anterior.
const SERVER_VERSION = 5;
const EDITABLE = MC_TYPES;
const CARD_NAME = 'Tarjeta de crédito';
const SERIE = 'PER-2609';
const SERIE_AJU = 'AJU-2609';
const UUID_RE = /^MC-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Mismas fórmulas que ya tiene la planilla. Con punto y coma: es lo que pide la configuración regional de la planilla (es_ES).
const F_PERIODO = '=DATE(YEAR(INDIRECT("B"&ROW()));MONTH(INDIRECT("B"&ROW()));1)';
const F_IMPORTE = '=ROUND(IF(INDIRECT("I"&ROW())="USD";INDIRECT("J"&ROW())*INDIRECT("K"&ROW());INDIRECT("J"&ROW()));2)';

function coreText(v) { return v == null ? '' : String(v).trim(); }
function coreBool(v) { return v === true || /^(true|verdadero|sí|si|1)$/i.test(coreText(v)); }
function coreNum(v) {
  if (typeof v === 'number') return v;
  let s = coreText(v).replace(/[$\s]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
function coreCents(v) { const n = coreNum(v); return Number.isFinite(n) ? Math.round(n * 100) : NaN; }

// Fechas: la planilla guarda números de serie (días desde 30/12/1899).
function coreSerial(iso) { const [y, m, d] = iso.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); }
function coreIso(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
  const s = coreText(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
function coreValidDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return false;
  const d = new Date(iso + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso;
}

// ---------- catálogos ----------
function coreCatalog(db) {
  const all = db.cuentas().filter((r) => coreText(r[0]));
  // Tarjetas: también las desactivadas, para poder corregir consumos viejos de una tarjeta que ya no se usa.
  const creditAll = all.filter((r) => /cr[eé]dito/i.test(coreText(r[1])) || coreText(r[0]) === CARD_NAME).map((r) => coreText(r[0]));
  const day = (v) => { const n = Math.round(coreNum(v)); return n >= 1 && n <= 31 ? n : 0; };
  const accounts = all.filter((r) => r[2] === '' || r[2] == null || coreBool(r[2]))
    .map((r, i) => ({ name: coreText(r[0]), kind: coreText(r[1]), order: coreNum(r[3]) || 100 + i, closeDay: day(r[4]), dueDay: day(r[5]) }))
    .sort((a, b) => a.order - b.order);
  const categories = db.categorias().filter((r) => coreText(r[0]) && (r[5] === '' || r[5] == null || coreBool(r[5])))
    .map((r, i) => ({ name: coreText(r[0]), type: coreText(r[1]) || 'Gasto', frequent: coreBool(r[2]), priority: coreText(r[3]), order: coreNum(r[4]) || 100 + i }))
    .sort((a, b) => a.order - b.order);
  const payments = db.pagos().map(coreText).filter(Boolean);
  const subcats = db.subcats().map(coreText).filter(Boolean);
  return { accounts, categories, payments, subcats, creditAll };
}

// ---------- lectura ----------
function coreMovRecord(r, i) {
  const date = coreIso(r[1]);
  return {
    id: coreText(r[17]) || coreText(r[0]), displayId: coreText(r[0]), row: i + 2, sheet: 'mov',
    date, type: coreText(r[3]), category: coreText(r[4]), subcategory: coreText(r[5]), description: coreText(r[6]),
    account: coreText(r[7]), currency: coreText(r[8]) || 'ARS', originalCents: coreCents(r[9]),
    exchangeRate: coreText(r[10]) ? String(coreNum(r[10])) : null, cents: coreCents(r[11]),
    frequency: coreText(r[12]), priority: coreText(r[13]), payment: coreText(r[14]), notes: coreText(r[15]), destination: coreText(r[16]),
  };
}
function coreAjuRecord(r, i, uuids) {
  const id = coreText(r[0]);
  return {
    id: uuids[id] || id, displayId: id, row: i + 2, sheet: 'aju', date: coreIso(r[1]), type: 'Ajuste', account: coreText(r[2]), direction: coreText(r[3]),
    cents: coreCents(r[4]), originalCents: coreCents(r[4]), currency: 'ARS', exchangeRate: null, description: coreText(r[5]), notes: coreText(r[6]),
    category: '', subcategory: '', payment: '', frequency: '', priority: '', destination: '',
  };
}
function coreAjuUuids(db) { try { return JSON.parse(db.getProp('aju_uuids') || '{}'); } catch (e) { return {}; } }

function coreRead(db) {
  const avisos = [];
  const seen = new Set();
  const rows = [];
  db.mov().forEach((r, i) => {
    if (!coreText(r[0])) return;
    const rec = coreMovRecord(r, i);
    if (!rec.date || !Number.isFinite(rec.cents)) { avisos.push(`Fila ${i + 2} de 01_MOVIMIENTOS (${rec.displayId}): fecha o importe ilegible; no se muestra.`); return; }
    if (seen.has(rec.id)) { avisos.push(`El ID ${rec.id} está repetido en 01_MOVIMIENTOS (fila ${i + 2}); se muestra solo la primera.`); return; }
    seen.add(rec.id); rows.push(rec);
  });
  const ajuUuids = coreAjuUuidsById(db);
  db.aju().forEach((r, i) => {
    if (!coreText(r[0])) return;
    const rec = coreAjuRecord(r, i, ajuUuids);
    if (!rec.date || !Number.isFinite(rec.cents)) { avisos.push(`Fila ${i + 2} de 04_APP_AJUSTES: fecha o importe ilegible; no se muestra.`); return; }
    if (seen.has(rec.id)) { avisos.push(`El ID ${rec.id} está repetido en 04_APP_AJUSTES; se muestra solo la primera.`); return; }
    seen.add(rec.id); rows.push(rec);
  });
  const ini = db.inicio();
  let summary = null;
  if (ini && [ini[2], ini[3], ini[4]].every((v) => Number.isFinite(coreNum(v)))) {
    summary = { month: coreIso(ini[1]).slice(0, 7), cash: coreCents(ini[2]), income: coreCents(ini[3]), expense: coreCents(ini[4]), adjustments: coreCents(ini[5]) || 0, result: coreCents(ini[6]) || 0 };
  } else avisos.push('No se pudo leer el resumen de 05_APP_INICIO (fila INICIO).');
  const inv = coreInvRead(db, avisos);
  return { ok: true, rows, summary, catalog: coreCatalog(db), inv, avisos, serverVersion: SERVER_VERSION, serverTime: new Date().toISOString() };
}
// uuid -> id visible guardado por el servidor, invertido (id visible -> uuid)
function coreAjuUuidsById(db) { const m = coreAjuUuids(db), out = {}; for (const k in m) out[m[k]] = k; return out; }

// ---------- inversiones (fondos con cuotapartes) ----------
// 09_INV_MOVIMIENTOS: ID · Fecha · Fondo · Titular · Tipo (Aporte/Retiro) · Monto · Valor cuotaparte · Cuotapartes · Estado
//                     · Capital del retiro · Ganancia del retiro · Cuenta Mi Caja · Observaciones · ID interno
// 10_INV_VALORES:     Fecha · Fondo · Valor cuotaparte · Observaciones · ID interno
const INV_KINDS = ['Aporte', 'Retiro'], INV_STATES = ['Confirmado', 'Pendiente'], SERIE_INV = 'INV';
const coreRound6 = (n) => Math.round(n * 1e6) / 1e6;
function coreInvRecord(r, i) {
  return {
    id: coreText(r[13]) || coreText(r[0]), displayId: coreText(r[0]), date: coreIso(r[1]), fund: coreText(r[2]), holder: coreText(r[3]), kind: coreText(r[4]),
    cents: coreCents(r[5]), value: coreNum(r[6]), units: coreNum(r[7]), status: coreText(r[8]) || 'Confirmado',
    capitalCents: coreCents(r[9]) || 0, gainCents: coreCents(r[10]) || 0, account: coreText(r[11]), notes: coreText(r[12]), row: i + 2,
  };
}
function coreValRecord(r, i) { return { id: coreText(r[4]) || `VAL-${i + 2}`, date: coreIso(r[0]), fund: coreText(r[1]), value: coreNum(r[2]), notes: coreText(r[3]), row: i + 2 }; }
function coreInvRead(db, avisos) {
  const movs = [], values = [];
  (db.invMov ? db.invMov() : []).forEach((r, i) => {
    if (!coreText(r[0])) return;
    const m = coreInvRecord(r, i);
    if (!m.date || !Number.isFinite(m.cents) || !Number.isFinite(m.units)) { avisos.push(`Fila ${i + 2} de 09_INV_MOVIMIENTOS: fecha, monto o cuotapartes ilegibles; no se muestra.`); return; }
    movs.push(m);
  });
  (db.invVal ? db.invVal() : []).forEach((r, i) => {
    if (!coreText(r[0]) && !coreText(r[2])) return;
    const v = coreValRecord(r, i);
    if (!v.date || !(v.value > 0)) { avisos.push(`Fila ${i + 2} de 10_INV_VALORES: fecha o valor ilegible; no se muestra.`); return; }
    values.push(v);
  });
  return { movs, values };
}
function coreInvNormalize(rec) {
  const fail = (m) => { throw new Error(m); };
  if (!rec || typeof rec !== 'object') fail('Registro vacío.');
  if (!UUID_RE.test(rec.id || '')) fail('ID interno inválido.');
  if (!coreValidDate(rec.date)) fail('Fecha inválida.');
  const t = (k, max, req) => { const v = coreText(rec[k]); if (v.length > max) fail(`Texto demasiado largo en ${k}.`); if (req && !v) fail(`Falta ${req}.`); return v; };
  const fund = t('fund', 80, 'el fondo'), holder = t('holder', 40, 'el titular');
  if (!INV_KINDS.includes(rec.kind)) fail('Tipo de movimiento de inversión inválido.');
  if (!Number.isSafeInteger(rec.cents) || rec.cents <= 0 || rec.cents > 100000000000) fail('Monto inválido.');
  const units = Number(rec.units), value = Number(rec.value);
  if (!(units > 0) || units > 1e9) fail('Cuotapartes inválidas.');
  if (!(value > 0) || value > 1e9) fail('Valor de cuotaparte inválido.');
  const status = rec.status || 'Confirmado';
  if (!INV_STATES.includes(status)) fail('Estado inválido.');
  let capitalCents = 0, gainCents = 0;
  if (rec.kind === 'Retiro') {
    capitalCents = Number(rec.capitalCents); gainCents = Number(rec.gainCents);
    if (!Number.isSafeInteger(capitalCents) || !Number.isSafeInteger(gainCents) || capitalCents + gainCents !== rec.cents) fail('Ganancia y capital del retiro no suman el monto.');
  }
  return { id: rec.id, date: rec.date, fund, holder, kind: rec.kind, cents: rec.cents, value: coreRound6(value), units: coreRound6(units), status, capitalCents, gainCents, account: t('account', 60), notes: t('notes', 500) };
}
function coreValNormalize(rec) {
  if (!rec || !UUID_RE.test(rec.id || '')) throw new Error('ID interno inválido.');
  if (!coreValidDate(rec.date)) throw new Error('Fecha inválida.');
  const fund = coreText(rec.fund), value = Number(rec.value);
  if (!fund || fund.length > 80) throw new Error('Falta el fondo.');
  if (!(value > 0) || value > 1e9) throw new Error('Valor de cuotaparte inválido.');
  const notes = coreText(rec.notes); if (notes.length > 500) throw new Error('Observación demasiado larga.');
  return { id: rec.id, date: rec.date, fund, value: coreRound6(value), notes };
}
function coreInvRow(m, displayId) {
  return [displayId, coreSerial(m.date), m.fund, m.holder, m.kind, m.cents / 100, m.value, m.units, m.status,
    m.kind === 'Retiro' ? m.capitalCents / 100 : '', m.kind === 'Retiro' ? m.gainCents / 100 : '', m.account, m.notes, m.id];
}
const coreInvFp = (m) => JSON.stringify([m.date, m.fund, m.holder, m.kind, m.cents, coreRound6(m.value), coreRound6(m.units), m.status, m.capitalCents, m.gainCents, m.account, m.notes]);
function coreInvAdd(db, op) {
  const m = coreInvNormalize(op.rec), list = db.invMov();
  const i = list.findIndex((r) => coreText(r[13]) === m.id);
  if (i >= 0) {
    const cur = coreInvRecord(list[i], i);
    if (coreInvFp(cur) !== coreInvFp(m)) db.writeInvMov(i, coreInvRow(m, cur.displayId));
    return { id: op.id, ok: true, assigned: cur.displayId, repeated: true };
  }
  const displayId = coreNextId(list, SERIE_INV);
  db.writeInvMov(null, coreInvRow(m, displayId));
  return { id: op.id, ok: true, assigned: displayId };
}
// Corrección (por ejemplo, confirmar las cuotapartes reales de un aporte pendiente).
function coreInvEdit(db, op) {
  const key = coreText(op.key), list = db.invMov();
  const i = list.findIndex((r) => coreText(r[13]) === key || coreText(r[0]) === key);
  if (i < 0) throw new Error('Ese movimiento de inversión ya no está en la planilla.');
  const cur = coreInvRecord(list[i], i);
  const m = coreInvNormalize({ ...cur, ...op.rec, id: UUID_RE.test(cur.id) ? cur.id : (op.rec && op.rec.id) });
  if (coreInvFp(cur) !== coreInvFp(m)) db.writeInvMov(i, coreInvRow(m, cur.displayId));
  return { id: op.id, ok: true, assigned: cur.displayId };
}
function coreInvValue(db, op) {
  const v = coreValNormalize(op.rec), list = db.invVal();
  const i = list.findIndex((r) => coreText(r[4]) === v.id);
  const row = [coreSerial(v.date), v.fund, v.value, v.notes, v.id];
  if (i >= 0) { db.writeInvVal(i, row); return { id: op.id, ok: true, repeated: true }; }
  db.writeInvVal(null, row);
  return { id: op.id, ok: true };
}

// ---------- validación ----------
function coreNormalize(rec, cat, opts) {
  const isEdit = !!(opts && opts.edit);
  const fail = (m) => { throw new Error(m); };
  if (!rec || typeof rec !== 'object') fail('Registro vacío.');
  if (!MC_TYPES.includes(rec.type)) fail('Tipo de movimiento no admitido.');
  if (!isEdit && !UUID_RE.test(rec.id || '')) fail('ID interno inválido.');
  const accNames = cat.accounts.map((a) => a.name);
  const credit = cat.creditAll || cat.accounts.filter((a) => /cr[eé]dito/i.test(a.kind) || a.name === CARD_NAME).map((a) => a.name);
  const account = coreText(rec.account);
  if (!accNames.includes(account) && !(isEdit && account === coreText(opts.prev && opts.prev.account))) fail(`La cuenta "${account}" no está activa en 06_APP_CUENTAS.`);
  if (!coreValidDate(rec.date)) fail('Fecha inválida.');
  const currency = rec.type === 'Gasto' || rec.type === 'Ingreso' ? (rec.currency || 'ARS') : 'ARS';
  if (!['ARS', 'USD'].includes(currency)) fail('Moneda no admitida.');
  const originalCents = rec.originalCents;
  if (!Number.isSafeInteger(originalCents) || originalCents <= 0 || originalCents > 100000000000) fail('Importe inválido.');
  let cents = originalCents, exchangeRate = '';
  if (currency === 'USD') {
    const rate = Number(rec.exchangeRate);
    if (!(rate > 0) || !/^\d+(\.\d{1,6})?$/.test(String(rec.exchangeRate))) fail('Tipo de cambio inválido.');
    cents = Math.round(originalCents * rate);
    if (Math.abs(cents - rec.cents) > 1) fail('El importe convertido no coincide con el tipo de cambio.');
    exchangeRate = String(rate);
  }
  const s = (k, max) => { const v = coreText(rec[k]); if (v.length > (max || 240)) fail(`Texto demasiado largo en ${k}.`); return v; };
  const out = {
    id: rec.id, type: rec.type, date: rec.date, account, currency, originalCents, cents, exchangeRate,
    category: s('category'), subcategory: s('subcategory'), description: s('description'), notes: s('notes', 1000),
    payment: s('payment'), frequency: s('frequency'), priority: s('priority'), destination: s('destination'), direction: s('direction'),
  };
  if (out.type === 'Gasto' || out.type === 'Ingreso') {
    const cats = cat.categories.filter((c) => c.type === out.type || c.type === 'Ambos').map((c) => c.name);
    if (!cats.includes(out.category) && !(isEdit && out.category === coreText(opts.prev && opts.prev.category))) fail(`La categoría "${out.category}" no corresponde a ${out.type}.`);
    if (cat.payments.length && !cat.payments.includes(out.payment)) fail('Forma de pago inválida.');
    if (out.type === 'Gasto') {
      if (credit.includes(account) !== (out.payment === 'Crédito')) fail('Para una compra con tarjeta elegí la cuenta de la tarjeta y forma de pago Crédito.');
      if (!['Fijo', 'Variable'].includes(out.frequency)) fail('Elegí fijo o variable.');
    } else { out.frequency = ''; if (credit.includes(account)) fail('Un ingreso no puede entrar a la tarjeta de crédito.'); }
    if (out.priority && !['Necesario', 'Discrecional', 'No aplica'].includes(out.priority)) fail('Prioridad inválida.');
    out.destination = ''; out.direction = '';
  } else if (out.type === 'Transferencia propia') {
    if (credit.includes(account)) fail('La cuenta de origen no puede ser la tarjeta.');
    if (!accNames.includes(out.destination) || out.destination === account) fail('Elegí una cuenta destino distinta.');
    out.category = ''; out.subcategory = ''; out.frequency = ''; out.priority = 'No aplica'; out.payment = 'Transferencia'; out.direction = '';
  } else if (out.type === 'Saldo inicial') {
    // Lo que había en cada cuenta al empezar a usar Mi Caja (mismo formato que los saldos iniciales históricos).
    if (credit.includes(account)) fail('El saldo inicial va en una cuenta con dinero, no en la tarjeta.');
    out.category = 'Saldo inicial'; out.subcategory = account; out.frequency = ''; out.priority = 'No aplica'; out.payment = 'Otro'; out.destination = ''; out.direction = '';
    if (!out.description) out.description = 'Saldo inicial';
  } else {
    if (!['Faltante', 'Sobrante'].includes(out.direction)) fail('Elegí faltante o sobrante.');
    out.category = ''; out.subcategory = ''; out.frequency = ''; out.priority = ''; out.payment = ''; out.destination = '';
  }
  return out;
}

function coreMovRow(m, displayId, uuid) {
  return [displayId, coreSerial(m.date), F_PERIODO, m.type, m.category, m.subcategory, m.description, m.account, m.currency,
    m.originalCents / 100, m.currency === 'USD' ? Number(m.exchangeRate) : '', F_IMPORTE, m.frequency, m.priority, m.payment, m.notes, m.destination, uuid];
}
function coreAjuRow(m, displayId) { return [displayId, coreSerial(m.date), m.account, m.direction, m.cents / 100, m.description, m.notes]; }

// Huella para comparar un registro de la planilla con lo que el celular cree que había (al corregir).
const FP_KEYS = ['type', 'date', 'account', 'currency', 'originalCents', 'exchangeRate', 'category', 'subcategory', 'description', 'notes', 'payment', 'frequency', 'priority', 'destination', 'direction'];
function coreFingerprint(r) { return JSON.stringify(FP_KEYS.map((k) => (k === 'originalCents' ? Number(r[k]) || 0 : coreText(r[k])))); }

function coreNextId(list, serie) {
  const re = new RegExp('^' + serie + '-(\\d+)$');
  let max = 0;
  for (const r of list) { const m = re.exec(coreText(r[0])); if (m) max = Math.max(max, Number(m[1])); }
  return serie + '-' + String(max + 1).padStart(3, '0');
}

// ---------- escritura ----------
// ops: [{ id, t: 'add', rec } | { id, t: 'edit', key, prev, rec }]
// Cada op tiene su propio resultado: un error en una no frena a las demás.
function coreWrite(db, ops) {
  const cat = coreCatalog(db);
  const results = [];
  for (const op of ops || []) {
    try {
      if (op.t === 'add') results.push(coreAdd(db, cat, op));
      else if (op.t === 'edit') results.push(coreEdit(db, cat, op));
      else if (op.t === 'invAdd') results.push(coreInvAdd(db, op));
      else if (op.t === 'invEdit') results.push(coreInvEdit(db, op));
      else if (op.t === 'invValue') results.push(coreInvValue(db, op));
      else throw new Error('Operación desconocida.');
    } catch (e) { results.push({ id: op.id, ok: false, error: String((e && e.message) || e) }); }
  }
  return { ok: true, results };
}

function coreAdd(db, cat, op) {
  const m = coreNormalize(op.rec, cat);
  if (m.type === 'Ajuste') {
    const map = coreAjuUuids(db);
    const aju = db.aju();
    const known = map[m.id] || (aju.some((r) => coreText(r[0]) === m.id) ? m.id : '');
    if (known) {
      // Ya estaba: si el celular lo corrigió antes de recibir la confirmación, se aplica la corrección.
      const i = aju.findIndex((r) => coreText(r[0]) === known);
      if (i >= 0 && coreFingerprint(coreAjuRecord(aju[i], i, {})) !== coreFingerprint(m)) db.writeAju(i, coreAjuRow(m, known));
      return { id: op.id, ok: true, assigned: known, repeated: true };
    }
    const displayId = coreNextId(aju, SERIE_AJU);
    db.writeAju(null, coreAjuRow(m, displayId));
    map[m.id] = displayId; db.setProp('aju_uuids', JSON.stringify(map));
    return { id: op.id, ok: true, assigned: displayId };
  }
  const mov = db.mov();
  // Sin duplicados: si el celular reenvía algo que ya entró (por ejemplo, se cortó la señal antes de la respuesta), no se carga de nuevo.
  const pi = mov.findIndex((r) => coreText(r[17]) === m.id || coreText(r[0]) === m.id);
  if (pi >= 0) {
    // Ya estaba: si el celular lo corrigió antes de recibir la confirmación, se aplica la corrección (mismo número).
    if (coreFingerprint(coreMovRecord(mov[pi], pi)) !== coreFingerprint(m)) db.writeMov(pi, coreMovRow(m, coreText(mov[pi][0]), m.id));
    return { id: op.id, ok: true, assigned: coreText(mov[pi][0]), repeated: true };
  }
  const displayId = coreNextId(mov, SERIE);
  db.writeMov(null, coreMovRow(m, displayId, m.id));
  return { id: op.id, ok: true, assigned: displayId };
}

function coreEdit(db, cat, op) {
  const key = coreText(op.key);
  if (!key) throw new Error('Falta el registro a corregir.');
  if (op.rec && op.rec.type === 'Ajuste') {
    const aju = db.aju(), ids = coreAjuUuids(db);
    const displayId = ids[key] || key;
    const i = aju.findIndex((r) => coreText(r[0]) === displayId);
    if (i < 0) throw new Error('Ese ajuste ya no está en la planilla.');
    const current = coreAjuRecord(aju[i], i, {});
    const m = coreNormalize({ ...op.rec, id: key }, cat, { edit: true, prev: current });
    if (coreFingerprint(current) === coreFingerprint(m)) return { id: op.id, ok: true, assigned: displayId, repeated: true };
    if (op.prev && coreFingerprint(current) !== coreFingerprint(op.prev)) throw new Error('Ese ajuste cambió en la planilla después de que lo abriste. Actualizá y corregilo de nuevo.');
    db.writeAju(i, coreAjuRow(m, displayId));
    return { id: op.id, ok: true, assigned: displayId };
  }
  const mov = db.mov();
  const i = mov.findIndex((r) => coreText(r[17]) === key || (!coreText(r[17]) && coreText(r[0]) === key) || coreText(r[0]) === key);
  if (i < 0) throw new Error('Ese movimiento ya no está en la planilla.');
  const current = coreMovRecord(mov[i], i);
  if (!EDITABLE.includes(current.type)) throw new Error(`Los movimientos de tipo ${current.type} se corrigen desde la planilla.`);
  if (op.rec.type !== current.type) throw new Error('No se puede cambiar el tipo de un movimiento ya cargado.');
  const m = coreNormalize({ ...op.rec, id: key }, cat, { edit: true, prev: current });
  if (coreFingerprint(current) === coreFingerprint(m)) return { id: op.id, ok: true, assigned: current.displayId, repeated: true };
  if (op.prev && coreFingerprint(current) !== coreFingerprint(op.prev)) throw new Error('Ese movimiento cambió en la planilla después de que lo abriste. Actualizá y corregilo de nuevo.');
  db.writeMov(i, coreMovRow(m, current.displayId, coreText(mov[i][17])));
  return { id: op.id, ok: true, assigned: current.displayId };
}

// ---------- entrada ----------
function coreHandle(db, body, token) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Pedido inválido.', code: 'bad' };
  if (!token || body.token !== token) return { ok: false, error: 'Clave incorrecta.', code: 'auth' };
  if (body.action === 'ping') return { ok: true, app: 'mi-caja', serverVersion: SERVER_VERSION, serverTime: new Date().toISOString() };
  if (body.action === 'read') return coreRead(db);
  if (body.action === 'write') { if (!Array.isArray(body.ops) || body.ops.length > 100) return { ok: false, error: 'Lote inválido.', code: 'bad' }; return coreWrite(db, body.ops); }
  return { ok: false, error: 'Acción desconocida.', code: 'bad' };
}

// ===================== Apps Script (planilla real) =====================
// Pasos (una sola vez): abrir el proyecto "Mi Caja · servidor" en script.google.com (o pegar este archivo en Extensiones → Apps Script), ejecutar "configurar",
// e Implementar → Nueva implementación → Aplicación web (Ejecutar como: yo · Acceso: cualquier persona).

// Solo para la instalación original (proyecto aparte, no pegado dentro de la planilla). Las copias de la
// planilla modelo usan su propio programa desde Extensiones → Apps Script y no necesitan esto.
var MC_PLANILLA = '1QIixkftqfa8VzWSS3EiCBYFAnO_cSU1UcbyhQLHtaLM';
var MC_HOJAS = { mov: '01_MOVIMIENTOS', conf: '03_CONFIGURACION', aju: '04_APP_AJUSTES', ini: '05_APP_INICIO', cue: '06_APP_CUENTAS', cat: '07_APP_CATEGORIAS' };
// Inversiones: hojas opcionales; si no están, se crean solas la primera vez que se guarda algo.
var MC_INV = {
  invMov: { nombre: '09_INV_MOVIMIENTOS', cols: 14, fecha: 1, enc: ['ID', 'Fecha', 'Fondo', 'Titular', 'Tipo', 'Monto', 'Valor cuotaparte', 'Cuotapartes', 'Estado', 'Capital del retiro', 'Ganancia del retiro', 'Cuenta Mi Caja', 'Observaciones', 'ID interno'],
    formatos: { 2: 'dd/MM/yyyy', 6: '"$ " #,##0.00', 7: '"$ " #,##0.000000', 8: '#,##0.000000', 10: '"$ " #,##0.00', 11: '"$ " #,##0.00' } },
  invVal: { nombre: '10_INV_VALORES', cols: 5, fecha: 0, enc: ['Fecha', 'Fondo', 'Valor cuotaparte', 'Observaciones', 'ID interno'], formatos: { 1: 'dd/MM/yyyy', 3: '"$ " #,##0.000000' } },
};

function mcJson(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet() { return ContentService.createTextOutput('Mi Caja: servidor activo. Esta dirección se usa desde la app.'); }

function doPost(e) {
  var body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return mcJson({ ok: false, error: 'Pedido ilegible.', code: 'bad' }); }
  var token = PropertiesService.getScriptProperties().getProperty('MC_TOKEN');
  if (!token) return mcJson({ ok: false, error: 'Falta ejecutar "configurar" en Apps Script.', code: 'config' });
  var lock = null;
  try {
    if (body && body.token === token && body.action === 'write') {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(30000)) return mcJson({ ok: false, error: 'La planilla está ocupada. Se reintenta solo.', code: 'busy' });
    }
    var db = mcDb(body && body.sheet);
    // Al conectar, se comprueba que la planilla se pueda abrir y tenga las hojas de Mi Caja.
    if (body && body.token === token && body.action === 'ping') db.check();
    return mcJson(coreHandle(db, body, token));
  } catch (err) {
    return mcJson({ ok: false, error: String((err && err.message) || err), code: 'server' });
  } finally {
    if (lock) { SpreadsheetApp.flush(); lock.releaseLock(); }
  }
}

// Genera la clave (si no existe) y la muestra en el registro de ejecución.
function configurar() {
  var p = PropertiesService.getScriptProperties();
  var t = p.getProperty('MC_TOKEN');
  if (!t) { t = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); p.setProperty('MC_TOKEN', t); }
  // Si el programa está dentro de la planilla, se prueba leerla. Si es un proyecto aparte, la planilla la indica la app.
  if (SpreadsheetApp.getActiveSpreadsheet()) mcDb().mov();
  console.log('Clave de Mi Caja: ' + t);
  console.log('Ahora: Implementar → Nueva implementación → Aplicación web (Ejecutar como: yo · Acceso: cualquier persona).');
}

// Si la clave se filtró: genera otra. Después hay que volver a conectar los celulares.
function nuevaClave() { PropertiesService.getScriptProperties().deleteProperty('MC_TOKEN'); configurar(); }

// Saca el ID de un link de Google Sheets (o acepta el ID solo).
function mcSheetId(v) { var m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(String(v || '')); return m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(String(v || '').trim()) ? String(v).trim() : ''); }

function mcDb(sheetHint) {
  // Qué planilla usar: 1) la que contiene este programa (Extensiones → Apps Script);
  // 2) la que manda la app (link de la planilla, cuando el programa es un proyecto aparte); 3) la instalación original.
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss && sheetHint) {
    var id = mcSheetId(sheetHint);
    try { ss = SpreadsheetApp.openById(id); } catch (e) { throw new Error('No pude abrir tu planilla: revisá el link que pegaste en la app.'); }
  }
  if (!ss) {
    try { ss = SpreadsheetApp.openById(MC_PLANILLA); } catch (e) {
      throw new Error('Falta indicar tu planilla: en la app, al conectar, pegá también el link de tu planilla.');
    }
  }
  var tz = ss.getSpreadsheetTimeZone();
  var cache = {};
  function hoja(k) {
    var inv = MC_INV[k], h = ss.getSheetByName(inv ? inv.nombre : MC_HOJAS[k]);
    if (!h && inv) return null;
    if (!h) throw new Error('No encuentro la hoja ' + MC_HOJAS[k]);
    return h;
  }
  function hojaInv(k) {
    var h = hoja(k); if (h) return h;
    var inv = MC_INV[k];
    h = ss.insertSheet(inv.nombre);
    h.getRange(1, 1, 1, inv.cols).setValues([inv.enc]).setFontWeight('bold');
    h.setFrozenRows(1);
    return h;
  }
  function limpiar(v) { return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v; }
  function filas(k, cols) {
    if (cache[k]) return cache[k];
    var h = hoja(k);
    if (!h) { cache[k] = []; return cache[k]; }
    var last = h.getLastRow();
    var data = last >= 2 ? h.getRange(2, 1, last - 1, cols).getValues() : [];
    // se cortan las filas vacías del final (pueden tener formato o desplegables, pero no datos)
    var n = data.length; while (n > 0 && String(data[n - 1][0]).trim() === '') n--;
    cache[k] = data.slice(0, n).map(function (r) { return r.map(limpiar); });
    return cache[k];
  }
  function escribir(k, cols, formatos, index, fila) {
    var lista = filas(k, cols), h = MC_INV[k] ? hojaInv(k) : hoja(k);
    var i = index == null ? lista.length : index;
    var rowNum = i + 2;
    if (rowNum > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), rowNum - h.getMaxRows());
    var rango = h.getRange(rowNum, 1, 1, cols);
    rango.setValues([fila]);
    for (var c in formatos) h.getRange(rowNum, Number(c)).setNumberFormat(formatos[c]);
    var col = MC_INV[k] ? MC_INV[k].fecha : 1; // columna de la fecha
    var guardada = fila.map(function (v, j) { return j === col && typeof v === 'number' ? coreIso(v) : v; });
    if (index == null) lista.push(guardada); else lista[index] = guardada;
  }
  return {
    check: function () { for (var k in MC_HOJAS) hoja(k); },
    mov: function () { return filas('mov', 18); },
    aju: function () { return filas('aju', 7); },
    inicio: function () {
      var d = hoja('ini').getRange(2, 1, Math.max(1, hoja('ini').getLastRow() - 1), 7).getValues().map(function (r) { return r.map(limpiar); });
      for (var i = 0; i < d.length; i++) if (String(d[i][0]) === 'INICIO') return d[i];
      return null;
    },
    cuentas: function () { var h = hoja('cue'); return h.getLastRow() >= 2 ? h.getRange(2, 1, h.getLastRow() - 1, 6).getValues() : []; },
    categorias: function () { var h = hoja('cat'); return h.getLastRow() >= 2 ? h.getRange(2, 1, h.getLastRow() - 1, 6).getValues() : []; },
    pagos: function () { return hoja('conf').getRange('E1:E7').getValues().map(function (r) { return r[0]; }); },
    subcats: function () {
      try {
        var v = hoja('mov').getRange('F2').getDataValidation();
        var c = v && v.getCriteriaValues();
        return c && Array.isArray(c[0]) ? c[0] : [];
      } catch (e) { return []; }
    },
    writeMov: function (index, fila) { escribir('mov', 18, { 2: 'dd/MM/yyyy', 3: 'mmmm yyyy', 10: '#,##0.00', 11: '"$ " #,##0.00', 12: '"$ " #,##0.00' }, index, fila); },
    writeAju: function (index, fila) { escribir('aju', 7, { 2: 'dd/MM/yyyy', 5: '"$ " #,##0.00' }, index, fila); },
    invMov: function () { return filas('invMov', 14); },
    invVal: function () { return filas('invVal', 5); },
    writeInvMov: function (index, fila) { escribir('invMov', 14, MC_INV.invMov.formatos, index, fila); },
    writeInvVal: function (index, fila) { escribir('invVal', 5, MC_INV.invVal.formatos, index, fila); },
    getProp: function (k) { return PropertiesService.getScriptProperties().getProperty('MC_' + k); },
    setProp: function (k, v) { PropertiesService.getScriptProperties().setProperty('MC_' + k, v); },
  };
}
