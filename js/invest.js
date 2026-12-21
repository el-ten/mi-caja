// Inversiones con cuotapartes (por ejemplo, un fondo común compartido entre dos titulares).
// Cada titular tiene cuotapartes; lo que vale cada uno sale de multiplicarlas por el último valor de cuotaparte cargado.
// No depende del navegador: la usan la app y las pruebas.

export const DEFAULT_FUND = 'Cocos Pesos Plus';
export const round6 = (n) => Math.round(n * 1e6) / 1e6;

// Cuentas de Mi Caja que son inversiones (06_APP_CUENTAS, Tipo "Inversión"): lo que va ahí sale del disponible.
export function invAccounts(catalog) { return ((catalog && catalog.accounts) || []).filter((a) => /inversi/i.test(a.kind || '')).map((a) => a.name); }

export function lastValue(values, fund) {
  const v = values.filter((x) => x.fund === fund && x.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.order || 0) - (b.order || 0));
  return v[v.length - 1] || null;
}

const dayNum = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
// Valor estimado de hoy: con los dos últimos precios reales se calcula cuánto rinde por día
// y se proyecta desde el último. Prefiere una base de al menos 3 días antes, para que el redondeo pese menos.
// Devuelve null si no hay con qué estimar o si el último precio ya es de hoy.
export function estimateValue(values, fund, todayIso) {
  const v = values.filter((x) => x.fund === fund && x.value > 0).sort((a, b) => a.date.localeCompare(b.date) || (a.order || 0) - (b.order || 0));
  const last = v[v.length - 1];
  if (!last || !todayIso || last.date >= todayIso) return null;
  const older = v.filter((x) => x.date < last.date);
  if (!older.length) return null;
  const base = [...older].reverse().find((x) => dayNum(last.date) - dayNum(x.date) >= 3) || older[older.length - 1];
  const span = dayNum(last.date) - dayNum(base.date), ahead = dayNum(todayIso) - dayNum(last.date);
  const daily = Math.pow(last.value / base.value, 1 / span) - 1;
  if (!Number.isFinite(daily) || Math.abs(daily) > 0.01 || ahead > 60) return null; // datos raros o muy viejos: mejor no inventar
  return { value: round6(last.value * Math.pow(1 + daily, ahead)), date: todayIso, last, base, daily, days: ahead };
}

// Cuotapartes provisorias de un aporte pendiente: monto / último valor.
export function provisionalUnits(cents, value) { return round6(cents / 100 / value); }

// Estado del fondo por titular.
//  units: cuotapartes (incluye las provisorias de aportes pendientes)
//  contributed: lo que puso; capitalOut: la parte de capital de lo que retiró; net = contributed − capitalOut
//  value = units × último valor; gain = value − net
// opts.today: si se pasa, se valúa con el valor estimado de hoy (est) cuando el último precio real es más viejo.
export function fundState(movs, values, fund = DEFAULT_FUND, opts = {}) {
  const last = lastValue(values, fund);
  const est = opts.today ? estimateValue(values, fund, opts.today) : null;
  const price = est ? est.value : last ? last.value : null;
  const map = new Map();
  const get = (name) => {
    if (!map.has(name)) map.set(name, { name, units: 0, pendingUnits: 0, contributed: 0, withdrawn: 0, capitalOut: 0, gainOut: 0, pending: [] });
    return map.get(name);
  };
  const list = movs.filter((m) => m.fund === fund).sort((a, b) => a.date.localeCompare(b.date) || (a.order || 0) - (b.order || 0));
  for (const m of list) {
    const h = get(m.holder);
    if (m.kind === 'Aporte') {
      h.units += m.units; h.contributed += m.cents;
      if (m.status === 'Pendiente') { h.pendingUnits += m.units; h.pending.push(m); }
    } else {
      h.units -= m.units; h.withdrawn += m.cents; h.capitalOut += m.capitalCents; h.gainOut += m.gainCents;
    }
  }
  const holders = [...map.values()].map((h) => {
    const units = round6(h.units), net = h.contributed - h.capitalOut;
    const value = price != null ? Math.round(units * price * 100) : null;
    const gain = value == null ? null : value - net;
    return { ...h, units, pendingUnits: round6(h.pendingUnits), net, value, gain, gainPct: gain != null && net > 0 ? gain / net : null };
  });
  const totalUnits = round6(holders.reduce((t, h) => t + h.units, 0));
  for (const h of holders) h.share = totalUnits > 0 ? h.units / totalUnits : 0;
  holders.sort((a, b) => (a.name === 'Yo' ? -1 : b.name === 'Yo' ? 1 : b.units - a.units));
  const total = price != null ? holders.reduce((t, h) => t + h.value, 0) : null;
  return { fund, last, est, price, holders, totalUnits, total, pending: list.filter((m) => m.kind === 'Aporte' && m.status === 'Pendiente'), movs: list };
}

// Retiro: se restan cuotapartes = monto / valor. La parte de ganancia es proporcional:
// ganancia del retiro = monto × (ganancia actual del titular / valor actual del titular); el resto es capital.
export function withdrawalSplit(holder, cents, value) {
  if (!holder || !(holder.units > 0) || !(holder.value > 0)) throw new Error('Ese titular no tiene cuotapartes para retirar.');
  if (!(value > 0)) throw new Error('Cargá primero el valor de la cuotaparte.');
  if (!(cents > 0)) throw new Error('Poné el monto a retirar.');
  if (cents > holder.value + 1) throw new Error(`No alcanza: lo de ${holder.name} vale hoy ${(holder.value / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })}.`);
  const units = Math.min(round6(cents / 100 / value), holder.units);
  const gainCents = Math.round(cents * holder.gain / holder.value);
  return { units, gainCents, capitalCents: cents - gainCents };
}
