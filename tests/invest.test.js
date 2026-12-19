import test from 'node:test'; import assert from 'node:assert/strict';
import { fundState, withdrawalSplit, provisionalUnits, lastValue } from '../js/invest.js';
import { createMock, demoSeed, DEMO_TOKEN } from '../js/mock.js';

const F = 'Cocos Pesos Plus';
const mov = (x) => ({ fund: F, status: 'Confirmado', capitalCents: 0, gainCents: 0, ...x });

// Datos iniciales reales del fondo (19/12/2026)
const values = [{ date: '2026-12-19', fund: F, value: 1543.25 }];
const mama = mov({ date: '2026-12-19', holder: 'Mamá', kind: 'Aporte', cents: 123402414, units: 799.627, value: 1543.25 });
const yo = mov({ date: '2026-12-19', holder: 'Yo', kind: 'Aporte', cents: 248000000, units: provisionalUnits(248000000, 1543.25), value: 1543.25, status: 'Pendiente' });

test('datos iniciales: 799,627 × 1.543,25 ≈ $ 1.234.024 y el total da $ 3.714.024', () => {
  const s = fundState([mama, yo], values, F);
  const m = s.holders.find((h) => h.name === 'Mamá'), y = s.holders.find((h) => h.name === 'Yo');
  assert.equal(m.value, 123402437); // $ 1.234.024,37 (la diferencia de $ 0,23 con el aporte es redondeo de Cocos)
  assert.ok(Math.abs(m.value - 123402414) < 100);
  assert.equal(y.units, 1606.998218); assert.equal(y.pendingUnits, 1606.998218);
  assert.equal(y.value, 248000000);
  assert.ok(Math.abs(s.total - 371402414) < 100);
  assert.equal((m.share * 100).toFixed(1), '33.2'); assert.equal((y.share * 100).toFixed(1), '66.8');
  assert.equal(s.pending.length, 1);
});

test('el valor de cuotaparte sube: cada uno gana según sus cuotapartes', () => {
  const s = fundState([mama, yo], [...values, { date: '2026-12-26', fund: F, value: 1560 }], F);
  const m = s.holders.find((h) => h.name === 'Mamá'), y = s.holders.find((h) => h.name === 'Yo');
  assert.equal(lastValue(values.concat({ date: '2026-12-26', fund: F, value: 1560 }), F).value, 1560);
  assert.equal(m.value, Math.round(799.627 * 1560 * 100)); assert.equal(m.gain, m.value - 123402414);
  assert.equal(y.gain, Math.round(1606.998218 * 1560 * 100) - 248000000);
  assert.ok(Math.abs(y.gainPct - (1560 / 1543.25 - 1)) < 1e-6);
});

test('retiro: se separa en ganancia y capital en forma proporcional', () => {
  const vals = [...values, { date: '2026-12-26', fund: F, value: 1560 }];
  const m = fundState([mama, yo], vals, F).holders.find((h) => h.name === 'Mamá');
  const r = withdrawalSplit(m, 10000000, 1560); // retira $ 100.000
  assert.equal(r.gainCents, Math.round(10000000 * m.gain / m.value));
  assert.equal(r.gainCents + r.capitalCents, 10000000);
  assert.equal(r.units, Math.round(100000 / 1560 * 1e6) / 1e6);
  // Después del retiro, la ganancia que le queda se mantiene en la misma proporción
  const after = fundState([mama, yo, mov({ date: '2026-12-26', holder: 'Mamá', kind: 'Retiro', cents: 10000000, units: r.units, value: 1560, ...r })], vals, F).holders.find((h) => h.name === 'Mamá');
  assert.equal(after.net, 123402414 - r.capitalCents);
  assert.ok(Math.abs(after.gain / after.value - m.gain / m.value) < 1e-6);
  assert.throws(() => withdrawalSplit(m, m.value + 10000, 1560), /No alcanza/);
});

test('servidor: guarda aportes, valores y la confirmación de cuotapartes, sin duplicar', () => {
  const m = createMock(demoSeed(new Date('2026-12-19T12:00')), { now: () => new Date('2026-12-19T12:00') });
  const h = (b) => m.handle({ token: DEMO_TOKEN, ...b });
  const id = 'MC-11111111-1111-4111-8111-111111111111';
  const rec = { id, date: '2026-12-19', fund: F, holder: 'Yo', kind: 'Aporte', cents: 248000000, units: 1607.014418, value: 1543.25, status: 'Pendiente', account: 'Banco' };
  let r = h({ action: 'write', ops: [{ id: 'a', t: 'invAdd', rec }, { id: 'b', t: 'invAdd', rec }] });
  assert.deepEqual(r.results.map((x) => x.ok), [true, true]); assert.equal(r.results[1].repeated, true);
  const n = h({ action: 'read' }).inv.movs.length;
  r = h({ action: 'write', ops: [{ id: 'c', t: 'invEdit', key: id, rec: { units: 1606.9, status: 'Confirmado', value: 1543.3627 } }] });
  assert.equal(r.results[0].ok, true, r.results[0].error);
  const inv = h({ action: 'read' }).inv;
  const mine = inv.movs.find((x) => x.id === id);
  assert.equal(inv.movs.length, n); assert.deepEqual([mine.units, mine.status], [1606.9, 'Confirmado']);
  r = h({ action: 'write', ops: [{ id: 'd', t: 'invValue', rec: { id: 'MC-22222222-2222-4222-8222-222222222222', date: '2026-12-21', fund: F, value: 1545.1 } }] });
  assert.equal(r.results[0].ok, true);
  assert.equal(lastValue(h({ action: 'read' }).inv.values, F).value, 1545.1);
  // Validaciones
  const bad = h({ action: 'write', ops: [{ id: 'e', t: 'invAdd', rec: { ...rec, id: 'MC-33333333-3333-4333-8333-333333333333', kind: 'Retiro', capitalCents: 1, gainCents: 1 } }] });
  assert.equal(bad.results[0].ok, false);
});

test('disponible: pasar plata al fondo lo baja y retirarla lo sube; la parte del otro titular no cuenta', () => {
  const m = createMock(demoSeed(new Date('2026-12-19T12:00')), { now: () => new Date('2026-12-19T12:00') });
  const h = (b) => m.handle({ token: DEMO_TOKEN, ...b });
  const cash0 = h({ action: 'read' }).summary.cash;
  const t = (id, from, to, cents) => ({ id, t: 'add', rec: { id, type: 'Transferencia propia', date: '2026-12-19', account: from, destination: to, currency: 'ARS', originalCents: cents, cents, description: 'x' } });
  h({ action: 'write', ops: [t('MC-44444444-4444-4444-8444-444444444444', 'Banco', 'Cocos', 5000000)] });
  assert.equal(h({ action: 'read' }).summary.cash, cash0 - 5000000);
  h({ action: 'write', ops: [t('MC-55555555-5555-4555-8555-555555555555', 'Cocos', 'Banco', 2000000)] });
  const s = h({ action: 'read' }).summary;
  assert.equal(s.cash, cash0 - 3000000); assert.equal(s.expense, h({ action: 'read' }).summary.expense);
});
