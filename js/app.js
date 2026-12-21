// Mi Caja: pantallas, carga de movimientos y ajustes. Mismo diseño y motor de sincronización que Don Enrique.
import { store } from './store.js';
import { sync, startAutoSync, isSyncing } from './sync.js';
import { api, ServerError, resetDemo } from './api.js';
import { buildBook, monthSummary, isCredit, EDITABLE_TYPES } from './book.js';
import { formatAmountInput, caretAfterFormat, convertAmount, parseAmount, suggestedCategories, subcategoriesFor, money, centsToInput } from './ledger.js';
import { fundState, withdrawalSplit, provisionalUnits, invAccounts, DEFAULT_FUND } from './invest.js';
import { parseCardNote, cardNote, cardConfig, payMonthFor, dueDate, monthAdd, statements, openStatements, lastRealRate, fixedSuggestions, paymentPlan, isUsdPerception, payable } from './cards.js';
import { makeCode, parseCode, validUrl, sheetId } from './connect.js';
import { icon } from './icons.js';
import { VERSION, VERSION_FECHA } from './version.js';

const LATEST_SERVER = 5; // versión de gas/Code.gs que espera esta app (ver SERVER_VERSION en core.js)

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fdate = (s) => (s ? s.split('-').reverse().join('/') : '');
const shortDate = (s) => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return `${d} ${MES3[m - 1]}${y !== new Date().getFullYear() ? ' ' + y : ''}`; };
// Para el filtro: "Noviembre" si es de este año, "Nov 2025" si es de otro (así entra en el botón).
const monthShort = (ym) => { const [y, m] = ym.split('-').map(Number); const n = MESES[m - 1]; return y === new Date().getFullYear() ? n[0].toUpperCase() + n.slice(1) : `${n[0].toUpperCase() + n.slice(1, 3)} ${y}`; };
const monthName = (ym) => { const [y, m] = ym.split('-'); return `${MESES[Number(m) - 1]} ${y}`; };
// Montos cortos para los recuadros del inicio: $ 71.685 · $ 1,06 M
const money0 = (c) => Math.abs(c) >= 100000000 ? `${c < 0 ? '−' : ''}$ ${(Math.abs(c) / 100000000).toLocaleString('es-AR', { maximumFractionDigits: 2 })} M` : `${c < 0 ? '−' : ''}$ ${Math.round(Math.abs(c) / 100).toLocaleString('es-AR')}`;
const opts = (list, value) => list.map((v) => `<option ${v === value ? 'selected' : ''} value="${esc(v)}">${esc(v)}</option>`).join('');
function dayLabel(s) {
  const t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (s === iso(t)) return 'Hoy'; if (s === iso(y)) return 'Ayer';
  const [yy, m, d] = s.split('-').map(Number); const dt = new Date(yy, m - 1, d);
  return `${DIAS[dt.getDay()][0].toUpperCase() + DIAS[dt.getDay()].slice(1)} ${d} de ${MESES[m - 1]}${yy !== t.getFullYear() ? ' de ' + yy : ''}`;
}

// La moneda del logo (misma forma en el logo, el panel de inicio y la bienvenida). El signo $ está centrado en la moneda.
const S_PATH = 'M286.6 154.6 C279.4 143.8 268.6 138.4 256 138.4 C236.2 138.4 221.8 149.2 221.8 165.4 C221.8 183.4 238 190.6 256 196 C274 201.4 290.2 208.6 290.2 226.6 C290.2 242.8 275.8 253.6 256 253.6 C243.4 253.6 232.6 248.2 225.4 237.4 M256 118.6V138.4M256 253.6V273.4';
function coinShape(id, cx, cy, r) {
  const k = r / 104, t = `translate(${cx - 256 * k} ${cy - 196 * k}) scale(${k})`;
  return `<defs><linearGradient id="${id}-coin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f9d77c"/><stop offset="1" stop-color="#e3921d"/></linearGradient></defs>` +
    `<g transform="${t}"><circle cx="256" cy="196" r="104" fill="url(#${id}-coin)"/><circle cx="256" cy="196" r="84" fill="none" stroke="#b8730f" stroke-width="8" opacity=".5"/>` +
    `<path d="${S_PATH}" fill="none" stroke="#8a5207" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
const coinArt = (id) => `<svg viewBox="140 80 232 232" aria-hidden="true">${coinShape(id, 256, 196, 104)}</svg>`;

const logoSvg = (id, size) => '<svg viewBox="0 0 512 512" width="' + size + '" height="' + size + '" aria-hidden="true"><defs><linearGradient id="' + id + '-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b6a4d"/><stop offset="1" stop-color="#0b3022"/></linearGradient><linearGradient id="' + id + '-box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6efdc"/><stop offset="1" stop-color="#e2d6b8"/></linearGradient><clipPath id="' + id + '-c"><rect width="512" height="512" rx="112"/></clipPath></defs><g clip-path="url(#' + id + '-c)"><rect width="512" height="512" fill="url(#' + id + '-bg)"/><g transform="translate(0 -14)">' + coinShape(id, 256, 196, 104) + '<rect x="104" y="326" width="304" height="124" rx="30" fill="url(#' + id + '-box)"/><rect x="186" y="350" width="140" height="22" rx="11" fill="#0f3d2c"/></g></g></svg>';

let book = buildBook(null, []);
let page = 'home', mode = 'Gasto', draft = {}, editing = null, detailId = null, connectOpen = false;
let filters = { month: '', type: 'Todos', cat: '', q: '' }, showCount = 120, historyY = 0;
// Tarjeta: resumen que se está mirando ({ account, month }), lo que se está escribiendo en "Pagar resumen" y si se ven los fijos.
let cardSel = null, payDraft = {}, fixedOpen = false, returnTo = '', advDraft = {};
let pendingRender = false, busy = false, swWaiting = null, swReady = false;

// ---------- utilidades ----------
let toastTimer;
function toast(msg, tone = '', ms = tone === 'ok' ? 1800 : 3500) { const t = $('#toast'); t.textContent = msg; t.className = `toast show ${tone ? 'toast-' + tone : ''}`; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
function ago(s) {
  if (!s) return 'todavía no';
  const x = Math.max(0, (Date.now() - new Date(s).getTime()) / 1000);
  if (x < 45) return 'recién'; if (x < 3600) return `hace ${Math.round(x / 60)} min`; if (x < 86400) return `hace ${Math.round(x / 3600)} h`;
  return `hace ${Math.round(x / 86400)} días`;
}
const isIn = (r) => r.type === 'Ingreso' || r.type === 'Saldo inicial' || (r.type === 'Ajuste' && r.direction === 'Sobrante');
const sign = (r) => (isIn(r) ? '+' : r.type === 'Transferencia propia' ? '' : '−');
const kind = (r) => (r.type === 'Ingreso' ? ['in', 'crop-fuel-in', 'lit-in'] : r.type === 'Transferencia propia' ? ['swap', 'crop-blue', 'lit-mid'] : r.type === 'Ajuste' ? ['scale', 'crop-silo', isIn(r) ? 'lit-in' : 'lit-out'] : r.type === 'Saldo inicial' ? ['start', 'crop-earth', 'lit-in'] : r.payment === 'Crédito' ? ['card', 'crop-fuel-out', 'lit-out'] : ['out', 'crop-fuel-out', 'lit-out']);
const field = (label, inner) => `<div class="field"><span class="f-label">${label}</span>${inner}</div>`;
const select = (id, name, inner) => `<div class="select-wrap"><select class="input select" id="${id}" name="${name}">${inner}</select>${icon('down', 18)}</div>`;

// ---------- barra superior ----------
function renderSync() {
  const el = $('#sync'), pend = store.pending(), fails = store.failed().length;
  if (!store.config.mode) { el.hidden = true; return; }
  let tone = 'ok', text = 'Al día', ic = 'check';
  const offline = !store.online || (store.sync.state === 'error' && store.sync.offline);
  if (offline) { tone = 'off'; text = pend ? `Sin señal · ${pend}` : 'Sin señal'; ic = 'cloudoff'; }
  else if (store.sync.state === 'syncing') { tone = 'busy'; text = 'Enviando…'; ic = 'refresh'; }
  else if (fails) { tone = 'err'; text = `${fails} con error`; ic = 'alert'; }
  else if (pend) { tone = 'warn'; text = `${pend} sin subir`; ic = 'cloud'; }
  else if (store.sync.state === 'error') { tone = 'err'; text = 'Error al sincronizar'; ic = 'alert'; }
  else if (store.config.mode === 'demo') { tone = 'demo'; text = 'Modo demo'; ic = 'sparkle'; }
  el.hidden = false; el.className = `sync-pill sync-${tone}`;
  el.innerHTML = `${icon(ic, 16, tone === 'busy' ? 'spin' : '')}<span>${text}</span>`;
  el.setAttribute('aria-label', `Estado de sincronización: ${text}`);
}

// ---------- tarjeta de movimiento ----------
function movCard(r) {
  const [ic, crop, lit] = kind(r);
  const sub = r.type === 'Transferencia propia' ? `${r.account} → ${r.destination}` : [r.category || r.type, r.account].filter(Boolean).join(' · ');
  const cn = r.payment === 'Crédito' ? parseCardNote(r.notes) : null;
  const chip = (r.status === 'failed' ? '<span class="chip chip-err">No se pudo enviar</span>' : r.status === 'pending' ? `<span class="chip chip-warn">${r.editOf ? 'Corrección sin subir' : 'Sin subir'}</span>` : '')
    + (cn && cn.estimated && r.currency === 'USD' ? '<span class="chip chip-info">Dólar estimado</span>' : '')
    + (cn && cn.prepaid ? '<span class="chip chip-info">Pagado por adelantado</span>' : '');
  return `<button type="button" class="card tap row-flex mov" data-detail="${esc(r.id)}">
    <span class="crop ${crop}">${icon(ic, 22)}</span>
    <span class="grow"><span class="ct">${esc(r.description || r.subcategory || r.category || r.type)}</span><span class="sub">${esc(sub)}</span>${chip ? `<span class="mov-chips">${chip}</span>` : ''}</span>
    <span class="mov-amt"><b class="lit ${lit}">${sign(r)} ${money(r.cents)}</b><small>${r.currency === 'USD' ? `US$ ${(r.originalCents / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })}` : cn && cn.purchase ? 'compra ' + shortDate(cn.purchase) : shortDate(r.date)}</small></span>
  </button>`;
}
function emptyState(ic, title, text) { return `<div class="empty"><span class="empty-ic">${icon(ic, 30)}</span><h3>${title}</h3><p>${text}</p></div>`; }

// ---------- Inicio ----------
function home() {
  const now = new Date(), month = today().slice(0, 7), s = monthSummary(book, month);
  // Solo se avisa cuando hay algo que resolver. Lo pendiente ya se ve arriba (etiqueta de estado) y en cada movimiento.
  const fails = store.failed().length, mes = MESES[now.getMonth()];
  const note = fails ? ['note-err', 'alert', `${fails} movimiento${fails === 1 ? '' : 's'} no se pudo enviar. Tocá para revisarlo.`]
    : (store.sync.state === 'error' && !store.sync.offline) ? ['note-err', 'alert', 'No se pudo actualizar la planilla. Tocá para ver el detalle.'] : null;
  return `<div class="page">
  <div class="hero">
    <div class="hero-coin">${coinArt('hc')}</div>
    <p class="eyebrow">${DIAS[now.getDay()]} ${now.getDate()} de ${mes}</p>
    <p class="hero-label">Saldo disponible${s.estimated ? ' estimado' : ''}</p>
    <p class="hero-balance">${s.cash == null ? '—' : money(s.cash)}</p>
    <p class="hero-sub">${!s.known ? 'Todavía no hay una copia de la planilla en este celular.' : s.estimated ? 'Incluye lo que falta subir.' : `Según la planilla · ${ago(store.sync.lastSync)}`}</p>
    <div class="hero-stats">
      <button type="button" class="hs" data-hist="Ingreso"><b>${money0(s.income)}</b><span>ingresos del mes</span></button>
      <button type="button" class="hs" data-hist="Gasto"><b>${money0(s.expense)}</b><span>gastos del mes</span></button>
      <div class="hs hs-wide"><span>Resultado del mes${s.adjustments ? ' (con ajustes)' : ''}</span><b>${money0(s.result)}</b></div>
    </div>
  </div>
  ${note ? `<button type="button" class="note ${note[0]} note-btn" data-page="settings">${icon(note[1], 20)}<span>${note[2]}</span>${icon('right', 18)}</button>` : ''}
  <div class="quick">
    <button type="button" class="q" data-new="Gasto"><span class="q-ic q-out">${icon('out', 24)}</span>Gasto</button>
    <button type="button" class="q" data-new="Ingreso"><span class="q-ic q-in">${icon('in', 24)}</span>Ingreso</button>
    <button type="button" class="q" data-new="Transferencia propia"><span class="q-ic q-mid">${icon('swap', 24)}</span>Transferir</button>
    <button type="button" class="q" data-new="Ajuste"><span class="q-ic q-adj">${icon('scale', 24)}</span>Diferencia de caja</button>
  </div>
  ${!book.rows.length && store.snapshot ? `<button type="button" class="note note-btn" data-new="Saldo inicial">${icon('wallet', 20)}<span><b>Primer paso:</b> cargá cuánta plata tenés hoy en cada cuenta.</span>${icon('right', 18)}</button>` : ''}
  ${cardsSection()}
  ${invSection()}
  ${installNudge()}
  <section class="sec"><div class="sec-head"><h2 class="sec-title">Últimos movimientos</h2>${book.rows.length > 6 ? '<button type="button" class="link" data-page="history">Ver todos</button>' : ''}</div>
  <div class="list">${book.rows.filter((r) => (r.date || '') <= today()).slice(0, 6).map(movCard).join('') || emptyState('wallet', 'Sin movimientos', 'Cargá tu primer gasto con los botones de arriba.')}</div></section>
  </div>`;
}
function installNudge() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  let dismissed = false; try { dismissed = localStorage.getItem('mc-install-dismissed') === '1'; } catch {}
  if (!ios || standalone || dismissed) return '';
  return `<div class="nudge">${icon('share', 22)}<div class="grow"><b>Instalá Mi Caja en tu iPhone</b><p>Tocá Compartir y después "Añadir a pantalla de inicio". Así abre a pantalla completa y anda sin señal.</p></div><button class="icon-btn" type="button" id="hideNudge" aria-label="Ocultar">${icon('close', 18)}</button></div>`;
}

// ---------- Tarjetas ----------
const mesDe = (ym) => MESES[Number(ym.slice(5, 7)) - 1] + (ym.slice(0, 4) !== String(new Date().getFullYear()) ? ' ' + ym.slice(0, 4) : '');
const nonCredit = () => book.catalog.accounts.map((a) => a.name).filter((a) => !isCredit(book.catalog, a) && !invAccounts(book.catalog).includes(a));
// Encabezado verde con flecha para volver (igual que las fichas de Don Enrique). back: 'home' o 'card:Cuenta|mes'.
function detailHead(back, title, sub) {
  const attr = back.startsWith('card:') ? `data-card="${esc(back.slice(5))}"` : `data-page="${back}"`;
  return `<div class="detail-head"><button class="icon-btn light" type="button" ${attr} aria-label="Volver">${icon('left', 24)}</button>
    <div class="dh-main"><span class="crop crop-fuel-out">${icon('card', 22)}</span><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div></div>`;
}
function cardsSection() {
  const open = openStatements(book.rows, book.catalog, today());
  const rows = open.map((st) => `<button type="button" class="card tap row-flex mov" data-card="${esc(st.account)}|${st.month}">
    <span class="crop crop-fuel-out">${icon('card', 22)}</span>
    <span class="grow"><span class="ct">${esc(st.account)}</span><span class="sub">${mesDe(st.month)[0].toUpperCase() + mesDe(st.month).slice(1)} · ${st.items.length} ${st.items.length === 1 ? 'consumo' : 'consumos'}</span>${st.estimated ? '<span class="mov-chips"><span class="chip chip-info">Dólar estimado</span></span>' : ''}</span>
    <span class="mov-amt"><b class="lit lit-out">${money(st.total)}</b><small>vence ${shortDate(st.due)}</small></span></button>`);
  // Tarjetas sin resumen abierto pero con gastos fijos para cargar en el próximo
  for (const a of book.catalog.accounts.map((x) => x.name).filter((n) => isCredit(book.catalog, n) && !open.some((s) => s.account === n))) {
    const month = payMonthFor(today(), cardConfig(book.catalog, a)), n = fixedSuggestions(book.rows, book.catalog, a, month).length;
    if (n) rows.push(`<button type="button" class="card tap row-flex mov" data-card="${esc(a)}|${month}"><span class="crop crop-blue">${icon('card', 22)}</span><span class="grow"><span class="ct">${esc(a)}</span><span class="sub">Cargá los ${n} gastos fijos del resumen de ${mesDe(month)}</span></span>${icon('right', 18)}</button>`);
  }
  return rows.length ? `<section class="sec"><div class="sec-head"><h2 class="sec-title">Tarjetas</h2></div><div class="list">${rows.join('')}</div></section>` : '';
}
function currentStatement() {
  const st = statements(book.rows, book.catalog).find((s) => s.account === cardSel.account && s.month === cardSel.month);
  return st || { account: cardSel.account, month: cardSel.month, items: [], payments: [], paid: false, ars: 0, usd: 0, usdArs: 0, total: 0, estimated: false, due: dueDate(cardSel.month, cardConfig(book.catalog, cardSel.account)) };
}
const usdFmt = (c) => `US$ ${(c / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`;
function cardPage() {
  const st = currentStatement(), cfg = cardConfig(book.catalog, st.account);
  const fixed = st.paid ? [] : fixedSuggestions(book.rows, book.catalog, st.account, st.month);
  const all = statements(book.rows, book.catalog).filter((s) => s.account === st.account).map((s) => s.month);
  const months = [...new Set([...all.slice(-3), st.month, monthAdd(all.length ? all[all.length - 1] : st.month, 1)])].sort();
  const paidCents = st.payments.reduce((t, p) => t + p.cents, 0);
  const items = [...st.items].sort((a, b) => (parseCardNote(b.notes).purchase || b.date).localeCompare(parseCardNote(a.notes).purchase || a.date));
  return `<div class="page">
  ${detailHead('home', st.account, `Resumen de ${mesDe(st.month)} · ${st.paid ? `pagado el ${fdate(st.payments[0].date)}` : `vence el ${fdate(st.due)} (aprox.)`}`)}
  <div class="chips">${months.map((m) => `<button type="button" class="opt sm ${m === st.month ? 'on' : ''}" data-card="${esc(st.account)}|${m}">${mesDe(m)}</button>`).join('')}</div>
  <div class="card">
    ${st.ars || !st.usd ? `<div class="kv"><span class="k">Consumos en pesos</span><span class="v">${money(st.ars)}</span></div>` : ''}
    ${st.usd ? `<div class="kv"><span class="k">Consumos en dólares</span><span class="v">${usdFmt(st.usd)} ≈ ${money(st.usdArs)}</span></div>` : ''}
    <div class="kv"><span class="k">${st.estimated ? 'Total estimado' : 'Total'}</span><span class="v strong">${money(st.total)}</span></div>
    ${st.prepaidCents ? `<div class="kv"><span class="k">Adelantado este mes</span><span class="v">${money(st.prepaidCents)}</span></div>` : ''}
    ${st.paid ? `<div class="kv"><span class="k">Pagaste</span><span class="v strong">${money(paidCents)}</span></div>` : st.prepaidCents ? `<div class="kv"><span class="k">Queda por pagar</span><span class="v strong">${money(payable(st).total)}</span></div>` : ''}
    ${st.estimated ? '<p class="hint">Los dólares están a la última cotización que pagaste. Al pagar el resumen ponés la real y se corrigen todos juntos.</p>' : ''}
  </div>
  <div class="btn-col">
    ${!st.paid && payable(st).items.length ? `<button class="btn btn-primary btn-lg btn-block" type="button" data-pay-open>${icon('check', 20)} Pagar resumen</button>` : ''}
    ${!st.paid && payable(st).items.some((r) => r.currency !== 'USD') ? `<button class="btn btn-soft btn-block" type="button" data-advance-open>${icon('clock', 20)} Adelantar un pago</button>` : ''}
    ${fixed.length ? `<button class="btn btn-soft btn-block" type="button" id="toggleFixed">${icon('refresh', 20)} Cargar gastos fijos (${fixed.length})</button>` : ''}
    ${!st.paid ? `<button class="btn btn-ghost btn-block" type="button" data-card-add>${icon('plus', 20)} Agregar un consumo</button>` : ''}
  </div>
  ${fixedOpen && fixed.length ? `<div class="card"><p class="prose"><b>Fijos del resumen anterior.</b> Las cuotas avanzan solas. Si alguno vino con otro importe, después lo corregís.</p>
    ${fixed.map((f, i) => `<label class="check"><input type="checkbox" class="fx" value="${i}" checked><span class="grow">${esc(f.description)}</span><b>${f.currency === 'USD' ? usdFmt(f.originalCents) : money(f.cents)}</b></label>`).join('')}
    <button class="btn btn-primary btn-block" type="button" id="loadFixed">${icon('check', 20)} Cargar los marcados</button></div>` : ''}
  <section class="sec"><h2 class="sec-title">Consumos (${st.items.length})</h2>
  <div class="list">${items.map(movCard).join('') || emptyState('card', 'Sin consumos', 'Todavía no cargaste nada en este resumen.')}</div></section>
  <p class="hint">Día de cierre ${cfg.close} y vencimiento ${cfg.due}: se cambian en la planilla, hoja 06_APP_CUENTAS.</p>
  </div>`;
}
async function loadFixed() {
  const st = currentStatement(), cfg = cardConfig(book.catalog, st.account);
  const list = fixedSuggestions(book.rows, book.catalog, st.account, st.month);
  const picked = [...document.querySelectorAll('.fx:checked')].map((x) => list[Number(x.value)]).filter(Boolean);
  if (!picked.length) { toast('Marcá al menos uno.', 'warn'); return; }
  const rate = lastRealRate(book.rows), date = st.items.length ? st.due : dueDate(st.month, cfg);
  for (const f of picked) {
    let { cents, exchangeRate } = f;
    if (f.currency === 'USD' && rate) ({ cents, exchangeRate } = convertAmount(centsToInput(f.originalCents), 'USD', rate));
    const purchase = f.purchase && f.purchase <= today() ? f.purchase : today();
    await store.enqueue({ t: 'add', rec: {
      id: store.newUuid(), type: 'Gasto', date, account: st.account, currency: f.currency, originalCents: f.originalCents, cents, exchangeRate: f.currency === 'USD' ? exchangeRate : null,
      category: f.category, subcategory: f.subcategory || '', description: f.description, notes: cardNote({ purchase, estimated: f.currency === 'USD', rest: f.rest }),
      payment: 'Crédito', frequency: 'Fijo', priority: f.priority || '', destination: '', direction: '' } });
  }
  fixedOpen = false;
  toast(`${picked.length === 1 ? 'Se cargó 1 gasto fijo' : `Se cargaron ${picked.length} gastos fijos`}. Se envían solos.`, 'ok', 2600);
}

// Pagar el resumen
function payDefaults(st) {
  const from = nonCredit();
  return {
    payFrom: payDraft.payFrom || (from.includes('Banco') ? 'Banco' : from[0]),
    payDate: payDraft.payDate || today(),
    payRate: payDraft.payRate ?? formatAmountInput((lastRealRate(book.rows) || (st.items.find((r) => r.currency === 'USD') || {}).exchangeRate || '').replace('.', ','), 6),
    payAmount: payDraft.payAmount ?? '',
  };
}
function readPay() {
  const st = payable(currentStatement()), d = payDefaults(st);
  let rateCents = () => 0, rate = null;
  if (st.usd) { rate = convertAmount('1', 'USD', d.payRate).exchangeRate; rateCents = (oc) => convertAmount(centsToInput(oc), 'USD', d.payRate).cents; }
  // "Pagué los dólares con dólares": lo que se escribe son los pesos; los dólares se compraron aparte a "rate"
  // y no corresponde la percepción del 30 % (si estaba cargada, se saca de la cuenta).
  const own = !!(st.usd && payDraft.payUsdOwn);
  const perc = own ? st.items.filter(isUsdPerception) : [];
  const rest = { items: st.items.filter((r) => !perc.includes(r)) };
  const items = paymentPlan(rest, rateCents, 0).itemsTotal;
  const usdArs = own ? rateCents(st.usd) : 0;
  const pesos = d.payAmount ? parseAmount(d.payAmount) : null, paid = pesos == null ? null : pesos + usdArs;
  return { st, d, rate, items, paid, pesos, usdArs, own, perc, plan: paymentPlan(rest, rateCents, paid || 0) };
}
function updatePayCalc() {
  const el = $('#payCalc'); if (!el) return;
  let x; try { x = readPay(); } catch (e) { el.innerHTML = `<span>${esc(e.message)}</span>`; return; }
  const lines = [`Consumos cargados${x.st.usd ? ' con esa cotización' : ''}${x.perc.length ? ', sin la percepción del 30 %' : ''}: <b>${money(x.items)}</b>`];
  if (x.own) lines.push(`Dólares: ${usdFmt(x.st.usd)} = <b>${money(x.usdArs)}</b>${x.pesos != null ? ` · Pagaste en total <b>${money(x.paid)}</b>` : ''}`);
  if (x.paid != null) {
    const diff = x.paid - x.items;
    if (diff > 100) lines.push(`Diferencia: <b>${money(diff)}</b>. Se carga como "Impuestos y cargos del resumen" (percepciones, intereses, mantenimiento).`);
    else if (diff < -100) lines.push(`Pagaste <b>${money(-diff)}</b> menos que lo cargado. Revisá los consumos; si fue un pago parcial, lo que falta queda en la tarjeta.`);
    else lines.push('Coincide con lo cargado.');
  } else lines.push('Poné lo que te debitaron en total para ver la diferencia.');
  el.innerHTML = lines.map((l) => `<span>${l}</span>`).join('');
}
function payPage() {
  const st = payable(currentStatement()), d = payDefaults(st), from = nonCredit();
  return `<div class="page">
  ${detailHead(`card:${st.account}|${st.month}`, 'Pagar resumen', `${st.account} · ${mesDe(st.month)} · ${st.items.length} ${st.items.length === 1 ? "consumo" : "consumos"}`)}
  <form id="payForm" class="form" autocomplete="off" novalidate>
    <div class="amount-card">
      <div class="amount-top"><span class="f-label">${st.usd && payDraft.payUsdOwn ? 'Pesos que pagaste (sin contar los dólares)' : 'Total que pagaste, en pesos'}</span></div>
      <div class="amount-line"><span class="amount-cur">$</span><input class="money" id="payAmount" type="text" inputmode="decimal" autocorrect="off" spellcheck="false" placeholder="${esc(formatAmountInput(centsToInput(st.total)))}" value="${esc(d.payAmount)}" aria-label="Total pagado"></div>
      ${st.usd ? `<label class="check"><input type="checkbox" id="payUsdOwn" ${payDraft.payUsdOwn ? 'checked' : ''}><span class="grow">Pagué los dólares con dólares<br><small class="muted">Así no se cobra la percepción del 30 %</small></span></label>
      <div class="amount-rate"><span class="f-label">${payDraft.payUsdOwn ? 'Precio al que compraste los dólares' : 'Cotización del dólar que te cobraron'}</span><input class="input" id="payRate" type="text" inputmode="decimal" autocorrect="off" spellcheck="false" value="${esc(d.payRate)}"><span class="hint">Tenés ${usdFmt(st.usd)} en consumos en dólares.</span></div>` : ''}
    </div>
    <div class="note note-calc" id="payCalc" aria-live="polite"></div>
    ${field('Pagaste desde', select('payFrom', 'payFrom', opts(from, d.payFrom)))}
    ${field('Fecha de pago', `<div class="input pick-wrap"><span class="pick-shown">${d.payDate === today() ? 'Hoy · ' : ''}${shortDate(d.payDate)}</span>${icon('calendar', 20)}<input class="pick-native" type="date" id="payDate" value="${esc(d.payDate)}" max="${today()}" aria-label="Fecha de pago"></div>`)}
    <p class="hint">Al registrar el pago: los consumos pasan a la fecha de pago (cuentan en ese mes), los dólares quedan con la cotización real y se descuenta lo pagado de la cuenta.</p>
    <p class="err" id="payError" role="alert"></p>
    <div class="btn-col">
      <button class="btn btn-primary btn-lg btn-block" id="paySave" type="submit">${icon('check', 20)} Registrar pago</button>
      <button class="btn btn-ghost btn-block" type="button" data-card="${esc(st.account)}|${st.month}">Volver al resumen</button>
    </div>
  </form></div>`;
}
// Adelantar un pago: elegís consumos del resumen (en pesos), se pagan hoy y pasan a contar en este mes.
function advItems() { return payable(currentStatement()).items.filter((r) => r.currency !== 'USD'); }
function advPage() {
  const st = currentStatement(), items = advItems(), from = nonCredit();
  const sel = new Set(advDraft.sel || []), sum = items.filter((r) => sel.has(r.id)).reduce((t, r) => t + r.cents, 0);
  const fromAcc = advDraft.from || (from.includes('Mercado Pago') && /mercado pago/i.test(st.account) ? 'Mercado Pago' : from.includes('Banco') ? 'Banco' : from[0]);
  const date = advDraft.date || today();
  return `<div class="page">
  ${detailHead(`card:${st.account}|${st.month}`, 'Adelantar un pago', `${st.account} · resumen de ${mesDe(st.month)}`)}
  <div class="card"><p class="prose">Marcá lo que pagaste antes del vencimiento. Esos consumos pasan a contar como gasto del día que pagaste y salen del resumen.</p>
    ${items.map((r) => `<label class="check"><input type="checkbox" class="adv" value="${esc(r.id)}" ${sel.has(r.id) ? 'checked' : ''}><span class="grow">${esc(r.description || r.category)}</span><b>${money(r.cents)}</b></label>`).join('')}
    ${payable(st).items.some((r) => r.currency === 'USD') ? '<p class="hint">Los consumos en dólares se pagan con el resumen.</p>' : ''}
  </div>
  <div class="card"><div class="kv"><span class="k">Total a adelantar</span><span class="v strong" id="advSum">${money(sum)}</span></div></div>
  ${field('Pagaste desde', select('advFrom', 'advFrom', opts(from, fromAcc)))}
  ${field('Fecha del pago', `<div class="input pick-wrap"><span class="pick-shown">${date === today() ? 'Hoy · ' : ''}${shortDate(date)}</span>${icon('calendar', 20)}<input class="pick-native" type="date" id="advDate" value="${esc(date)}" max="${today()}" aria-label="Fecha del pago"></div>`)}
  <p class="err" id="advError" role="alert"></p>
  <div class="btn-col"><button class="btn btn-primary btn-lg btn-block" type="button" id="advSave">${icon('check', 20)} Registrar adelanto</button></div>
  </div>`;
}
async function doAdvance() {
  const st = currentStatement(), items = advItems(), sel = new Set(advDraft.sel || []);
  const picked = items.filter((r) => sel.has(r.id));
  if (!picked.length) throw Error('Marcá al menos un consumo.');
  const from = advDraft.from || $('#advFrom').value, date = advDraft.date || today();
  if (date > today()) throw Error('Revisá la fecha.');
  if (picked.some((r) => store.ops.some((o) => o.id === r.opId && o.sent))) throw Error('Se está terminando de enviar un consumo. Probá en unos segundos.');
  for (const r of picked) {
    const cn = parseCardNote(r.notes), ch = { date, notes: cardNote({ ...cn, purchase: cn.purchase || r.date, prepaid: true }) };
    const op = r.opId && store.ops.find((o) => o.id === r.opId);
    if (op) await store.replaceOp(op.id, { rec: { ...op.rec, ...ch } });
    else await store.enqueue({ t: 'edit', key: r.id, prev: r, rec: { ...recOf(r), ...ch } });
  }
  const sum = picked.reduce((t, r) => t + r.cents, 0);
  await store.enqueue({ t: 'add', rec: { id: store.newUuid(), type: 'Transferencia propia', date, account: from, currency: 'ARS', originalCents: sum, cents: sum, exchangeRate: null,
    category: '', subcategory: '', description: `Adelanto de pago ${st.account}`, notes: `Adelanto de: ${picked.map((r) => r.description || r.category).join(', ')} (resumen de ${mesDe(st.month)}).`,
    payment: 'Transferencia', frequency: '', priority: 'No aplica', destination: st.account, direction: '' } });
  advDraft = {}; page = 'saved'; navigate('home');
  toast(`Adelanto registrado: ${money(sum)}. Cuenta como gasto de ${mesDe(date.slice(0, 7))}.`, 'ok', 3000);
}
const REC_KEYS = ['id', 'type', 'date', 'account', 'currency', 'originalCents', 'cents', 'exchangeRate', 'category', 'subcategory', 'description', 'notes', 'payment', 'frequency', 'priority', 'destination', 'direction'];
const recOf = (r) => Object.fromEntries(REC_KEYS.map((k) => [k, r[k] ?? (k === 'exchangeRate' ? null : '')]));
async function doPay() {
  const { st, d, rate, plan, paid } = readPay();
  if (paid == null) throw Error('Poné el total que pagaste.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.payDate) || d.payDate > today()) throw Error('Revisá la fecha de pago.');
  if (st.items.some((r) => store.ops.some((o) => o.id === r.opId && o.sent))) throw Error('Se está terminando de enviar un consumo. Probá en unos segundos.');
  const { own, perc, pesos, usdArs } = readPay();
  if (perc.length > 1 || (perc.length && plan.extra <= 100)) throw Error('Tenés cargada la percepción del 30 %, que no se cobra si pagás los dólares con dólares. Corregí ese consumo antes de registrar el pago.');
  let fixedN = 0;
  for (const { r, cents } of plan.items) {
    const cn = parseCardNote(r.notes);
    const ch = { date: d.payDate, cents, notes: cardNote({ ...cn, purchase: cn.purchase || r.date, estimated: false }) };
    if (r.currency === 'USD') ch.exchangeRate = rate;
    const before = recOf(r), next = { ...before, ...ch };
    if (JSON.stringify(next) === JSON.stringify(before)) continue;
    fixedN++;
    const op = r.opId && store.ops.find((o) => o.id === r.opId);
    if (op) await store.replaceOp(op.id, { rec: { ...op.rec, ...ch } });
    else await store.enqueue({ t: 'edit', key: r.id, prev: r, rec: next });
  }
  if (plan.extra > 100) {
    // Si estaba cargada la percepción del 30 % (no se cobró), ese mismo registro pasa a ser los cargos del resumen.
    if (perc.length) {
      const r = perc[0], before = recOf(r);
      const ch = { date: d.payDate, cents: plan.extra, originalCents: plan.extra, description: `Impuestos y cargos del resumen ${st.account}`,
        notes: `Diferencia del resumen final. Antes era la percepción del 30 % (${money(r.cents)}), que no se cobró porque los dólares se pagaron con dólares.`,
        ...(catList('Gasto').includes('Gastos bancarios') ? { category: 'Gastos bancarios', subcategory: (book.catalog.subcats || []).includes('Comisiones / mantenimiento') ? 'Comisiones / mantenimiento' : '' } : {}) };
      const op = r.opId && store.ops.find((o) => o.id === r.opId);
      if (op) await store.replaceOp(op.id, { rec: { ...op.rec, ...ch } });
      else await store.enqueue({ t: 'edit', key: r.id, prev: r, rec: { ...before, ...ch } });
    } else {
    const cats = catList('Gasto'), category = cats.includes('Gastos bancarios') ? 'Gastos bancarios' : cats.includes('Impuestos') ? 'Impuestos' : 'Otros gastos';
    const subcategory = category === 'Gastos bancarios' && (book.catalog.subcats || []).includes('Comisiones / mantenimiento') ? 'Comisiones / mantenimiento' : '';
    await store.enqueue({ t: 'add', rec: { id: store.newUuid(), type: 'Gasto', date: d.payDate, account: st.account, currency: 'ARS', originalCents: plan.extra, cents: plan.extra, exchangeRate: null,
      category, subcategory, description: `Impuestos y cargos del resumen ${st.account}`, notes: 'Diferencia entre lo pagado y los consumos cargados (percepciones, intereses, mantenimiento).',
      payment: 'Crédito', frequency: 'Variable', priority: 'Necesario', destination: '', direction: '' } });
    }
  }
  await store.enqueue({ t: 'add', rec: { id: store.newUuid(), type: 'Transferencia propia', date: d.payDate, account: d.payFrom, currency: 'ARS', originalCents: paid, cents: paid, exchangeRate: null,
    category: '', subcategory: '', description: `Pago resumen ${st.account} ${mesDe(st.month)}`,
    notes: own ? `Pesos ${money(pesos)} + ${usdFmt(st.usd)} comprados a $ ${String(rate).replace('.', ',')} (${money(usdArs)}). Dólares pagados con dólares: sin percepción del 30 %.` : rate ? `Cotización del dólar: ${String(rate).replace('.', ',')}` : '',
    payment: 'Transferencia', frequency: '', priority: 'No aplica', destination: st.account, direction: '' } });
  payDraft = {}; cardSel = { account: st.account, month: d.payDate.slice(0, 7) };
  page = 'saved'; navigate('home');
  toast(`Pago registrado${rate && st.usd ? ' con el dólar a ' + String(rate).replace('.', ',') : ''}. Se envía solo.`, 'ok', 3000);
}

// ---------- Inversiones (fondo con cuotapartes) ----------
let invMode = 'aporte', invDraft = {}, invConfirmId = null;
const fmtU = (n) => (n == null ? '—' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 6 }));
// Cocos muestra el precio por cuotaparte (1,543255); en otros lados aparece cada 1.000 cuotapartes (1.543,25).
// Si lo que se escribe está ~1.000 veces corrido respecto de lo que ya hay cargado, se pasa a la escala del fondo.
function toFundScale(n, ref) { if (!(n > 0) || !(ref > 0)) return n; const r = n / ref; return r > 300 ? n / 1000 : r < 1 / 300 ? n * 1000 : n; }
const fmtV = (v) => `$ ${Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`;
const fmtPct = (p) => (p == null ? '' : `${Math.abs(p) < 0.00005 ? '' : p > 0 ? '+' : '−'}${Math.abs(p * 100).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`);
const signed = (c) => (c == null ? '—' : `${c >= 0 ? '+' : '−'}${money(Math.abs(c))}`);
// Número con decimales escrito en el celular (1.543,25 · 1543,25 · 799,627).
function parseDec(raw) {
  let s = String(raw || '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
function invFund() { const i = book.inv; return (i.movs[0] && i.movs[0].fund) || (i.values[0] && i.values[0].fund) || DEFAULT_FUND; }
// invState: con el último precio real (para cargar y para retiros). invView: para mostrar, con el valor estimado de hoy.
function invState() { return fundState(book.inv.movs, book.inv.values, invFund()); }
function invView() { return fundState(book.inv.movs, book.inv.values, invFund(), { today: today() }); }
const fmtRate = (d) => `${(d * 100).toLocaleString('es-AR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} % por día (≈ ${((Math.pow(1 + d, 365) - 1) * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} % anual)`;
const invCanWrite = () => store.config.mode === 'demo' || book.inv.available;
const invAccount = () => invAccounts(book.catalog)[0] || '';
const liquidAccounts = () => nonCredit();
function nextBusinessDay(iso) { const d = new Date(iso + 'T12:00:00'); do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); return iso8601(d); }
function iso8601(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

function invSection() {
  const s = invView();
  if (!s.movs.length && !s.last) {
    if (!invCanWrite()) return '';
    return `<section class="sec"><div class="sec-head"><h2 class="sec-title">Inversiones</h2></div><button type="button" class="card tap row-flex mov" data-page="inv"><span class="crop crop-blue">${icon('chart', 22)}</span><span class="grow"><span class="ct">Fondo de inversión</span><span class="sub">Llevá tu fondo con cuotapartes</span></span>${icon('right', 18)}</button></section>`;
  }
  const me = s.holders.find((h) => h.name === 'Yo') || s.holders[0];
  const others = s.holders.filter((h) => h !== me && h.value != null);
  return `<section class="sec"><div class="sec-head"><h2 class="sec-title">Inversiones</h2></div>
  <button type="button" class="card tap row-flex mov" data-page="inv">
    <span class="crop crop-blue">${icon('chart', 22)}</span>
    <span class="grow"><span class="ct">${esc(s.fund)}</span><span class="sub">${me ? `Tu parte · ganancia ${s.est ? 'estimada ' : ''}${signed(me.gain)}${me.gainPct != null ? ` (${fmtPct(me.gainPct)})` : ''}` : 'Sin aportes tuyos'}</span>
    ${others.length ? `<span class="sub">${others.map((h) => `${esc(h.name)}: ${money(h.value)} (aparte)`).join(' · ')}</span>` : ''}
    ${s.pending.length ? '<span class="mov-chips"><span class="chip chip-warn">Aporte por confirmar</span></span>' : ''}</span>
    <span class="mov-amt"><b class="lit">${me && me.value != null ? money(me.value) : '—'}</b><small>${s.est ? 'estimado hoy' : 'no suma al disponible'}</small></span></button></section>`;
}

function invPage() {
  const s = invView(), can = invCanWrite();
  const sub = !s.last ? `${s.fund} · todavía sin valor de cuotaparte` : s.est ? `${s.fund} · cuotaparte estimada hoy ${fmtV(s.est.value)}` : `${s.fund} · cuotaparte ${fmtV(s.last.value)} al ${fdate(s.last.date)}`;
  const tag = s.est ? ' <span class="chip chip-info">Estimado</span>' : '';
  const hist = [...s.movs.map((m) => ({ k: 'm', d: m.date, o: m.order || 0, m })), ...book.inv.values.filter((v) => v.fund === s.fund).map((v) => ({ k: 'v', d: v.date, o: v.order || 0, v }))]
    .sort((a, b) => b.d.localeCompare(a.d) || b.o - a.o);
  const syncChip = (x) => (x.sync === 'failed' ? `<span class="chip chip-err">No se pudo enviar</span>` : x.sync === 'pending' ? '<span class="chip chip-warn">Sin subir</span>' : '');
  return `<div class="page">
  ${invHead('home', 'Inversiones', sub)}
  ${!can ? `<a class="note note-warn note-btn" href="guia.html#actualizar">${icon('alert', 20)}<span>Para guardar inversiones en tu planilla hay que actualizar el programa de la planilla (versión 5). Tocá para ver cómo.</span>${icon('right', 18)}</a>` : ''}
  <div class="card">
    <div class="kv"><span class="k">Valor total del fondo${tag}</span><span class="v strong">${s.total != null ? money(s.total) : '—'}</span></div>
    <div class="kv"><span class="k">Cuotapartes en total</span><span class="v">${fmtU(s.totalUnits)}</span></div>
    ${s.est ? `<p class="hint">Estimado con lo que rindió entre el ${fdate(s.est.base.date)} y el ${fdate(s.est.last.date)}: ${fmtRate(s.est.daily)}. Último precio real: ${fmtV(s.est.last.value)} del ${fdate(s.est.last.date)}. Cargá el de Cocos para que sea exacto (sí o sí antes de un retiro).</p>`
      : s.last && s.last.date < today() ? `<p class="hint">El último valor de cuotaparte es del ${fdate(s.last.date)}. Con dos precios en días distintos la app estima el de hoy; cargá el de Cocos para que sea exacto.</p>` : ''}
  </div>
  ${s.pending.map((m) => `<div class="note note-warn">${icon('clock', 20)}<span class="grow">Aporte de <b>${esc(m.holder)}</b> por confirmar: ${money(m.cents)} · ${fmtU(m.units)} cuotapartes provisorias.</span>${can ? `<button class="btn btn-soft btn-sm" type="button" data-inv-confirm="${esc(m.id)}">Confirmar</button>` : ''}</div>`).join('')}
  ${s.holders.map((h) => `<div class="card">
    <div class="inv-hold-head"><div class="inv-hold-name"><b>${esc(h.name)}</b>${h.name === 'Yo' ? '' : '<small>No suma a tu disponible</small>'}</div><span class="chip chip-info">${(h.share * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} % del fondo</span></div>
    <div class="kv"><span class="k">Puso (neto)</span><span class="v">${money(h.net)}</span></div>
    <div class="kv"><span class="k">Cuotapartes</span><span class="v">${fmtU(h.units)}</span></div>
    <div class="kv"><span class="k">Vale hoy${tag}</span><span class="v strong">${h.value != null ? money(h.value) : '—'}</span></div>
    <div class="kv"><span class="k">Ganó${s.est ? ' (estimado)' : ''}</span><span class="v ${h.gain >= 0 ? 'lit-in' : 'lit-out'}">${signed(h.gain)}${h.gainPct != null ? ` · ${fmtPct(h.gainPct)}` : ''}</span></div>
    ${h.pendingUnits ? `<p class="hint">Incluye ${fmtU(h.pendingUnits)} cuotapartes provisorias (aporte sin confirmar).</p>` : ''}
    ${h.withdrawn ? `<p class="hint">Retiró ${money(h.withdrawn)}: ${money(h.gainOut)} de ganancia y ${money(h.capitalOut)} de capital.</p>` : ''}
  </div>`).join('') || emptyState('piggy', 'Sin movimientos', 'Cargá el valor de la cuotaparte y el primer aporte.')}
  ${can ? `<section class="sec"><div class="tiles tiles-3">
    <button type="button" class="tile tile-gold" data-inv-new="value"><span class="tile-ic">${icon('chart', 26)}</span><b>Valor de cuotaparte</b><small>El de hoy, desde Cocos</small></button>
    <button type="button" class="tile tile-green" data-inv-new="aporte"><span class="tile-ic">${icon('in', 26)}</span><b>Aporte</b><small>Poner plata en el fondo</small></button>
    <button type="button" class="tile tile-earth" data-inv-new="retiro"><span class="tile-ic">${icon('out', 26)}</span><b>Retiro</b><small>Sacar plata (24 h hábiles)</small></button>
  </div></section>` : ''}
  <section class="sec"><h2 class="sec-title">Historial del fondo</h2><div class="list">
    ${hist.map((x) => x.k === 'v' ? `<div class="card row-flex mov"><span class="crop crop-gold">${icon('chart', 20)}</span><span class="grow"><span class="ct">Valor de cuotaparte</span><span class="sub">${fdate(x.v.date)}${x.v.notes ? ' · ' + esc(x.v.notes) : ''}</span>${syncChip(x.v) ? `<span class="mov-chips">${syncChip(x.v)}</span>` : ''}</span><span class="mov-amt"><b>${fmtV(x.v.value)}</b></span></div>`
      : `<div class="card row-flex mov"><span class="crop ${x.m.kind === 'Aporte' ? 'crop-fuel-in' : 'crop-fuel-out'}">${icon(x.m.kind === 'Aporte' ? 'in' : 'out', 20)}</span>
        <span class="grow"><span class="ct">${x.m.kind} · ${esc(x.m.holder)}</span><span class="sub">${fdate(x.m.date)} · ${fmtU(x.m.units)} cp a ${fmtV(x.m.value)}${x.m.displayId ? ' · ' + esc(x.m.displayId) : ''}</span>
        ${x.m.kind === 'Retiro' ? `<span class="sub">Ganancia ${money(x.m.gainCents)} · capital ${money(x.m.capitalCents)}</span>` : ''}
        <span class="mov-chips">${x.m.status === 'Pendiente' ? '<span class="chip chip-warn">Por confirmar</span>' : ''}${syncChip(x.m)}${x.m.account ? `<span class="chip">${x.m.kind === 'Aporte' ? 'Desde' : 'A'} ${esc(x.m.account)}</span>` : ''}</span></span>
        <span class="mov-amt"><b class="lit ${x.m.kind === 'Aporte' ? 'lit-in' : 'lit-out'}">${x.m.kind === 'Aporte' ? '+' : '−'}${money(x.m.cents)}</b></span></div>`).join('') || '<p class="hint">Todavía no hay movimientos.</p>'}
  </div></section>
  <p class="hint">Pasar plata al fondo o sacarla no es gasto ni ingreso: es una transferencia entre tus cuentas (${esc(invAccount() || 'cuenta de inversión')}). La parte de los otros titulares no se suma a tu disponible.</p>
  </div>`;
}
function invHead(back, title, sub) {
  return `<div class="detail-head"><button class="icon-btn light" type="button" data-page="${back}" aria-label="Volver">${icon('left', 24)}</button>
    <div class="dh-main"><span class="crop crop-fuel-out">${icon('chart', 22)}</span><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div></div>`;
}

// Formularios: valor de cuotaparte, aporte, retiro, confirmar cuotapartes
function invHolders(s) { return [...new Set(['Yo', 'Mamá', ...s.holders.map((h) => h.name)])]; }
function invDefaults(s) {
  const d = invDraft, holder = d.holder || 'Yo';
  const accDefault = holder === 'Yo' ? (liquidAccounts().includes('Banco') ? 'Banco' : liquidAccounts()[0]) : '';
  return { holder, date: d.date || today(), amount: d.invAmount || '', units: d.invUnits || '', value: d.invValue || '', status: d.status || 'Pendiente', acc: d.acc !== undefined ? d.acc : accDefault };
}
function invCalc() {
  const s = invState(), d = invDefaults(s), out = { ok: false, lines: [] };
  if (invMode === 'value') {
    const raw = parseDec(d.value), v = s.last ? toFundScale(raw, s.last.value) : raw;
    if (v > 0) { out.ok = true; if (v !== raw) out.lines.push(`Lo tomo como ${fmtV(v)} por cuotaparte (estaba cada 1.000).`); if (s.total != null) out.lines.push(`Con ese valor el fondo vale ${money(Math.round(s.totalUnits * v * 100))}.`); }
    return out;
  }
  if (invMode === 'confirm') {
    const m = s.movs.find((x) => x.id === invConfirmId); if (!m) return out;
    const u = toFundScale(parseDec(d.units), m.units); if (u > 0) { out.ok = true; out.lines.push(`${fmtU(u)} cuotapartes. Precio que surge: ${fmtV(Math.round(m.cents / 100 / u * 1e6) / 1e6)}. Las provisorias eran ${fmtU(m.units)}.`); }
    return out;
  }
  let cents = null; try { cents = d.amount ? parseAmount(d.amount) : null; } catch (e) { out.lines.push(e.message); return out; }
  if (!s.last) { out.lines.push('Cargá primero el valor de la cuotaparte.'); return out; }
  if (s.last.date < d.date) out.lines.push(`Ojo: el último valor de cuotaparte es del ${fdate(s.last.date)}.`);
  if (cents == null) return out;
  if (invMode === 'aporte') {
    if (d.status === 'Confirmado') { const u = parseDec(d.units); if (u > 0) { out.ok = true; out.lines.unshift(`${fmtU(u)} cuotapartes a ${fmtV(Math.round(cents / 100 / u * 1e6) / 1e6)} cada una.`); } else out.lines.unshift('Poné las cuotapartes que te asignó Cocos.'); }
    else { out.ok = true; out.lines.unshift(`${fmtU(provisionalUnits(cents, s.last.value))} cuotapartes provisorias (a ${fmtV(s.last.value)}). Cocos las asigna el día hábil siguiente; después las confirmás.`); }
  } else {
    const h = s.holders.find((x) => x.name === d.holder);
    try {
      const r = withdrawalSplit(h, cents, s.last.value);
      out.ok = true; out.split = r;
      out.lines.unshift(`Se restan ${fmtU(r.units)} cuotapartes.`, `De esos ${money(cents)}: <b>${money(r.gainCents)} son ganancia</b> y <b>${money(r.capitalCents)} capital</b>.`, `A ${esc(d.holder)} le quedan ${money(h.value - cents)}.`);
      out.lines.push(`Acredita en 24 h hábiles (aprox. el ${fdate(nextBusinessDay(d.date))}).`);
    } catch (e) { out.lines.unshift(esc(e.message)); }
  }
  return out;
}
function updateInvCalc() { const el = $('#invCalc'); if (!el) return; const c = invCalc(); el.innerHTML = c.lines.map((l) => `<span>${l}</span>`).join('') || '<span>Completá los datos.</span>'; }
function invFormPage() {
  const s = invState(), d = invDefaults(s);
  const titles = { value: 'Valor de cuotaparte', aporte: 'Aporte al fondo', retiro: 'Retiro del fondo', confirm: 'Confirmar cuotapartes' };
  const dateField = (label) => field(label, `<div class="input pick-wrap"><span class="pick-shown">${d.date === today() ? 'Hoy · ' : ''}${shortDate(d.date)}</span>${icon('calendar', 20)}<input class="pick-native" type="date" id="invDate" value="${esc(d.date)}" max="${today()}" aria-label="${label}"></div>`);
  const holderChips = () => field('Titular', `<div class="chips">${invHolders(s).map((n) => `<button type="button" class="opt ${n === d.holder ? 'on' : ''}" data-inv-holder="${esc(n)}">${esc(n)}</button>`).join('')}</div>`);
  const ia = invAccount(), accs = liquidAccounts();
  const accField = (label) => field(label, `<select class="input" id="invAcc"><option value="" ${d.acc === '' ? 'selected' : ''}>No pasa por mis cuentas</option>${ia ? accs.map((a) => `<option ${a === d.acc ? 'selected' : ''}>${esc(a)}</option>`).join('') : ''}</select>
    <span class="hint">${ia ? (invMode === 'aporte' ? `Se registra como transferencia a "${esc(ia)}": baja tu disponible pero no es un gasto.` : `Se registra como transferencia desde "${esc(ia)}": vuelve a tu disponible, no es un ingreso.`) : 'Para que mueva tu disponible, agregá en la planilla (06_APP_CUENTAS) una cuenta de tipo "Inversión", por ejemplo Cocos.'}</span>`);
  const money_ = (label, id, val) => `<div class="amount-card"><div class="amount-top"><span class="f-label">${label}</span></div><div class="amount-line"><span class="amount-cur">$</span><input class="money" id="${id}" type="text" inputmode="decimal" autocorrect="off" spellcheck="false" placeholder="0" value="${esc(val)}" aria-label="${label}"></div></div>`;
  const dec = (label, id, val, ph) => field(label, `<input class="input" id="${id}" type="text" inputmode="decimal" autocorrect="off" spellcheck="false" placeholder="${ph}" value="${esc(val)}">`);
  let body = '';
  if (invMode === 'value') body = `${dec('Precio de la cuotaparte (como lo muestra Cocos)', 'invValue', d.value, s.last ? String(s.last.value).replace('.', ',') : '1,543255')}<p class="hint">Si lo tenés cada 1.000 cuotapartes (por ejemplo 1.543,25), la app lo convierte sola.</p>${dateField('Fecha del valor')}`;
  else if (invMode === 'confirm') {
    const m = s.movs.find((x) => x.id === invConfirmId);
    body = m ? `<div class="card"><div class="kv"><span class="k">Aporte de ${esc(m.holder)}</span><span class="v">${money(m.cents)}</span></div><div class="kv"><span class="k">Fecha</span><span class="v">${fdate(m.date)}</span></div><div class="kv"><span class="k">Provisorias</span><span class="v">${fmtU(m.units)}</span></div></div>
      ${dec('Cuotapartes que asignó Cocos', 'invUnits', d.units, fmtU(m.units))}` : '<p class="hint">Ese aporte ya no está pendiente.</p>';
  } else if (invMode === 'aporte') {
    body = `${holderChips()}${money_('Monto del aporte', 'invAmount', d.amount)}${dateField('Fecha del aporte')}
      ${field('Cuotapartes', `<div class="seg">${['Pendiente', 'Confirmado'].map((x) => `<button type="button" class="${x === d.status ? 'on' : ''}" data-inv-status="${x}">${x === 'Pendiente' ? 'Las asigna mañana' : 'Ya las sé'}</button>`).join('')}</div>`)}
      ${d.status === 'Confirmado' ? dec('Cuotapartes asignadas', 'invUnits', d.units, '1.606.993,01') : ''}${accField('¿Sale de una cuenta tuya?')}`;
  } else {
    body = `${holderChips()}${money_('Monto a retirar', 'invAmount', d.amount)}${dateField('Fecha del retiro')}${accField('¿Entra a una cuenta tuya?')}`;
  }
  return `<div class="page">
  ${invHead('inv', titles[invMode], s.fund)}
  <div class="form">${body}
    <div class="note note-calc" id="invCalc" aria-live="polite"></div>
    <p class="err" id="invError" role="alert"></p>
    <div class="btn-col"><button class="btn btn-primary btn-lg btn-block" type="button" id="invSave">${icon('check', 20)} Guardar</button>
    <button class="btn btn-ghost btn-block" type="button" data-page="inv">Cancelar</button></div>
  </div></div>`;
}
async function invSave() {
  if (!invCanWrite()) throw Error('Primero hay que actualizar el programa de la planilla (versión 5).');
  const s = invState(), d = invDefaults(s), fund = s.fund, ia = invAccount();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || d.date > today()) throw Error('Revisá la fecha.');
  if (invMode === 'value') {
    let v = parseDec(d.value); if (!(v > 0)) throw Error('Poné el valor de la cuotaparte, como lo muestra Cocos (por ejemplo 1,543255).');
    if (s.last) v = toFundScale(v, s.last.value);
    await store.enqueue({ t: 'invValue', rec: { id: store.newUuid(), date: d.date, fund, value: Math.round(v * 1e6) / 1e6, notes: '' } });
    return 'Valor de cuotaparte guardado. Se recalculó todo.';
  }
  if (invMode === 'confirm') {
    const m = s.movs.find((x) => x.id === invConfirmId); if (!m) throw Error('Ese aporte ya no está pendiente.');
    const u = toFundScale(parseDec(d.units), m.units); if (!(u > 0)) throw Error('Poné las cuotapartes que asignó Cocos.');
    const ch = { units: Math.round(u * 1e6) / 1e6, status: 'Confirmado', value: Math.round(m.cents / 100 / u * 1e6) / 1e6 };
    const op = m.opId && store.ops.find((o) => o.id === m.opId && o.t === 'invAdd');
    if (op && !op.sent) await store.replaceOp(op.id, { rec: { ...op.rec, ...ch } });
    else await store.enqueue({ t: 'invEdit', key: m.id, rec: ch });
    return `Listo: ${fmtU(ch.units)} cuotapartes confirmadas.`;
  }
  const cents = parseAmount(d.amount);
  if (!s.last) throw Error('Cargá primero el valor de la cuotaparte.');
  if (d.acc && !ia) throw Error('Falta una cuenta de tipo "Inversión" en la planilla (06_APP_CUENTAS).');
  const id = store.newUuid();
  if (invMode === 'aporte') {
    let units, value, status = d.status;
    if (status === 'Confirmado') { units = parseDec(d.units); if (!(units > 0)) throw Error('Poné las cuotapartes que asignó Cocos.'); units = Math.round(units * 1e6) / 1e6; value = Math.round(cents / 100 / units * 1e6) / 1e6; }
    else { units = provisionalUnits(cents, s.last.value); value = s.last.value; }
    await store.enqueue({ t: 'invAdd', rec: { id, date: d.date, fund, holder: d.holder, kind: 'Aporte', cents, units, value, status, capitalCents: 0, gainCents: 0, account: d.acc, notes: '' } });
    if (d.acc) await store.enqueue({ t: 'add', rec: { id: store.newUuid(), type: 'Transferencia propia', date: d.date, account: d.acc, destination: ia, currency: 'ARS', originalCents: cents, cents, exchangeRate: null,
      category: '', subcategory: '', description: `Aporte a ${fund}`, notes: `Inversión: aporte de ${d.holder}.`, payment: 'Transferencia', frequency: '', priority: 'No aplica', direction: '' } });
    return status === 'Pendiente' ? 'Aporte guardado. Cuando Cocos asigne las cuotapartes, confirmalas.' : 'Aporte guardado.';
  }
  const h = s.holders.find((x) => x.name === d.holder);
  const r = withdrawalSplit(h, cents, s.last.value);
  await store.enqueue({ t: 'invAdd', rec: { id, date: d.date, fund, holder: d.holder, kind: 'Retiro', cents, units: r.units, value: s.last.value, status: 'Confirmado', capitalCents: r.capitalCents, gainCents: r.gainCents, account: d.acc, notes: `Acredita aprox. el ${fdate(nextBusinessDay(d.date))}` } });
  if (d.acc) await store.enqueue({ t: 'add', rec: { id: store.newUuid(), type: 'Transferencia propia', date: d.date, account: ia, destination: d.acc, currency: 'ARS', originalCents: cents, cents, exchangeRate: null,
    category: '', subcategory: '', description: `Retiro de ${fund}`, notes: `Inversión: retiro de ${d.holder}. Ganancia ${money(r.gainCents)} · capital ${money(r.capitalCents)}.`, payment: 'Transferencia', frequency: '', priority: 'No aplica', direction: '' } });
  return `Retiro guardado: ${money(r.gainCents)} de ganancia y ${money(r.capitalCents)} de capital.`;
}

// ---------- Cargar / corregir ----------
function catList(type) { return book.catalog.categories.filter((c) => c.type === type || c.type === 'Ambos').map((c) => c.name); }
function defaultPayment(a) { if (mode === 'Ingreso') return a === 'Efectivo' ? 'Efectivo' : 'Transferencia'; return isCredit(book.catalog, a) ? 'Crédito' : a === 'Efectivo' ? 'Efectivo' : a === 'Mercado Pago' ? 'QR' : 'Débito'; }
function form() {
  const d = draft, cat = book.catalog;
  const transfer = mode === 'Transferencia propia', adjust = mode === 'Ajuste', start = mode === 'Saldo inicial', withCat = !transfer && !adjust && !start;
  const allAccounts = cat.accounts.map((a) => a.name);
  // Las cuentas de inversión solo aparecen para transferir (la plata entra y sale del fondo con Inversiones).
  const accounts = transfer ? allAccounts : allAccounts.filter((a) => !invAccounts(cat).includes(a));
  const fromAccounts = mode === 'Gasto' ? accounts : accounts.filter((a) => !isCredit(cat, a));
  const account = d.account && (fromAccounts.includes(d.account) || editing) ? d.account : fromAccounts[0];
  const cats = catList(mode);
  if (editing && d.category && !cats.includes(d.category)) cats.unshift(d.category);
  const frequent = cat.categories.filter((c) => c.frequent).map((c) => c.name);
  const category = d.category && cats.includes(d.category) ? d.category : (mode === 'Gasto' ? suggestedCategories(book.rows, cats, today(), 1, frequent)[0] : cats[0]);
  const sub = subcategoriesFor(book.rows, category, cat.subcats || []);
  if (d.subcategory && !sub.used.includes(d.subcategory) && !sub.rest.includes(d.subcategory)) sub.used.unshift(d.subcategory);
  const currency = withCat ? d.currency || 'ARS' : 'ARS', usd = currency === 'USD';
  const credit = isCredit(cat, account);
  const payments = cat.payments.filter((p) => mode !== 'Gasto' || p !== 'Crédito');
  const payment = credit && mode === 'Gasto' ? 'Crédito' : (d.payment && payments.includes(d.payment) ? d.payment : defaultPayment(account));
  const prio = d.priority ?? ((cat.categories.find((c) => c.name === category) || {}).priority || '');
  const date = d.date || today();
  // Compra con tarjeta: en qué resumen entra (mes en que se paga) y cotización estimada si es en dólares.
  const cardMode = credit && mode === 'Gasto', cfg = cardMode ? cardConfig(cat, account) : null;
  const autoM = cardMode ? payMonthFor(date, cfg) : '', payM = cardMode ? d.payMonth || autoM : '';
  const payMonths = cardMode ? [...new Set([autoM, monthAdd(autoM, 1), payM])].sort() : [];
  const rateValue = d.exchangeRate || (cardMode ? lastRealRate(book.rows).replace('.', ',') : '');
  const titles = { Gasto: 'Nuevo gasto', Ingreso: 'Nuevo ingreso', 'Transferencia propia': 'Transferencia entre cuentas', Ajuste: 'Diferencia de caja', 'Saldo inicial': 'Saldo inicial de una cuenta' };
  const dest = d.destination && d.destination !== account ? d.destination : accounts.find((a) => a !== account && isCredit(cat, a)) || accounts.find((a) => a !== account);
  return `<div class="page">
  <div class="page-head"><div><h1>${editing ? 'Corregir' : 'Cargar'}</h1><p>${editing ? (editing.kind === 'synced' ? `${esc(editing.displayId || '')} · conserva su número en la planilla` : 'Todavía no se envió') : titles[mode]}</p></div></div>
  ${start && !editing ? `<div class="note">${icon('wallet', 20)}<span>Cargá cuánta plata tenés hoy en cada cuenta (una carga por cuenta). Es el punto de partida del saldo disponible.</span></div>` : ''}
  ${!editing && !start ? `<div class="seg" role="tablist">${[['Gasto', 'Gasto'], ['Ingreso', 'Ingreso'], ['Transferencia propia', 'Transferir'], ['Ajuste', 'Ajuste']].map(([t, l]) => `<button type="button" role="tab" aria-selected="${mode === t}" data-mode="${t}" class="${mode === t ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
  <form id="entry" class="form" autocomplete="off" novalidate>
    <input type="hidden" name="currency" value="${currency}">
    <div class="amount-card">
      <div class="amount-top"><span class="f-label">Importe ${usd ? 'en dólares' : 'en pesos'}</span>${withCat ? `<div class="seg seg-mini">${['ARS', 'USD'].map((c) => `<button type="button" data-cur="${c}" class="${currency === c ? 'on' : ''}">${c === 'ARS' ? 'Pesos' : 'Dólares'}</button>`).join('')}</div>` : ''}</div>
      <div class="amount-line"><span class="amount-cur">${usd ? 'US$' : '$'}</span><input class="money" id="amount" name="amount" type="text" inputmode="decimal" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="0" value="${esc(formatAmountInput(d.amount ?? ''))}" aria-label="Importe"></div>
      ${usd ? `<div class="amount-rate"><span class="f-label">Tipo de cambio (pesos por dólar)</span><input class="input" id="exchangeRate" name="exchangeRate" type="text" inputmode="decimal" autocorrect="off" spellcheck="false" placeholder="Ej.: 1585" value="${esc(formatAmountInput(rateValue, 6))}"><span class="hint" id="converted" aria-live="polite"></span>${cardMode ? '<span class="hint">Cotización estimada (la última que pagaste). Se corrige sola cuando pagás el resumen.</span>' : ''}</div>` : ''}
    </div>
    ${withCat ? field('Categoría', `${select('category', 'category', opts(cats, category))}${mode === 'Gasto' && !editing ? `<div class="chips sug">${suggestedCategories(book.rows, cats, today(), 4, frequent).map((c) => `<button type="button" class="opt sm ${c === category ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}`) : ''}
    ${withCat ? field('Subcategoría <span class="opt-label">opcional</span>', select('subcategory', 'subcategory', `<option value="">Sin especificar</option>${sub.used.length ? `<optgroup label="Usadas con ${esc(category)}">${opts(sub.used, d.subcategory || '')}</optgroup><optgroup label="Otras">${opts(sub.rest, d.subcategory || '')}</optgroup>` : opts(sub.rest, d.subcategory || '')}`)) : ''}
    ${adjust ? field('Diferencia', `<div class="chips">${['Faltante', 'Sobrante'].map((v) => `<button type="button" class="opt ${(d.direction || 'Faltante') === v ? 'on' : ''}" data-dir="${v}">${v === 'Faltante' ? 'Falta plata' : 'Sobra plata'}</button>`).join('')}</div><input type="hidden" name="direction" value="${esc(d.direction || 'Faltante')}"><span class="hint">Para cuando contás la plata y no coincide con lo registrado. No suma a los gastos.</span>`) : ''}
    ${field(transfer ? 'Desde' : start ? 'Cuenta' : 'Cuenta / medio', select('account', 'account', opts(editing && !fromAccounts.includes(account) ? [account, ...fromAccounts] : fromAccounts, account)))}
    ${transfer ? field('Hacia', `${select('destination', 'destination', opts(accounts.filter((a) => a !== account), dest))}<span class="hint">Pagar el resumen de la tarjeta es una transferencia hacia la tarjeta: baja tu disponible sin sumar otro gasto.</span>`) : ''}
    ${withCat ? (cardMode ? `${field('Entra en el resumen que pagás en', `<div class="chips">${payMonths.map((m) => `<button type="button" class="opt sm ${m === payM ? 'on' : ''}" data-paymonth="${m}">${mesDe(m)}</button>`).join('')}</div><input type="hidden" name="payMonth" value="${payM}"><span class="hint">Vence aprox. el ${fdate(dueDate(payM, cfg))}. Cuenta como gasto de ${mesDe(payM)}, cuando lo pagás; recién ahí baja tu disponible.</span>`)}<input type="hidden" name="payment" value="Crédito">`
      : field('Forma de pago', `<div class="chips">${payments.map((p) => `<button type="button" class="opt sm ${p === payment ? 'on' : ''}" data-pay="${esc(p)}">${esc(p)}</button>`).join('')}</div><input type="hidden" name="payment" value="${esc(payment)}">`)) : ''}
    ${field('Descripción <span class="opt-label">opcional</span>', `<input class="input" name="description" id="description" maxlength="240" placeholder="${start ? 'Saldo inicial' : '¿En qué fue?'}" value="${esc(d.description || '')}">`)}
    <p class="f-section">Datos adicionales</p>
    ${field(cardMode ? 'Fecha de compra' : 'Fecha', `<div class="input pick-wrap"><span class="pick-shown">${date === today() ? 'Hoy · ' : ''}${shortDate(date)}</span>${icon('calendar', 20)}<input class="pick-native" type="date" id="date" name="date" value="${esc(date)}" max="${today()}" aria-label="Fecha"></div>`)}
    ${mode === 'Gasto' ? `<div class="row-2">${field('Fijo / variable', select('frequency', 'frequency', opts(['Variable', 'Fijo'], d.frequency || 'Variable')))}${field('Prioridad', select('priority', 'priority', `<option value="">Sin especificar</option>${opts(['Necesario', 'Discrecional', 'No aplica'], prio)}`))}</div>` : ''}
    ${field('Observaciones <span class="opt-label">opcional</span>', `<textarea class="input" id="notes" name="notes" maxlength="1000" rows="2">${esc(d.notes || '')}</textarea>`)}
    <p class="err" id="formError" role="alert"></p>
    <div class="btn-col">
      <button class="btn btn-primary btn-lg btn-block" id="save" type="submit">${icon('check', 20)} ${editing ? 'Guardar corrección' : 'Guardar'}</button>
      ${editing ? '<button class="btn btn-ghost btn-block" type="button" data-cancel-edit>Cancelar</button>' : ''}
    </div>
    <p class="w-note">Se guarda en el celular al instante y se envía solo a la planilla cuando hay señal.</p>
  </form></div>`;
}
function capture() {
  const f = $('#entry'); if (!f) return;
  draft = { ...draft, ...Object.fromEntries(new FormData(f)) };
  if ($('#priority')) draft.priority = $('#priority').value;
}
function updateConversion() {
  const p = $('#converted'); if (!p) return;
  try { p.textContent = 'Equivale a ' + money(convertAmount($('#amount').value, 'USD', $('#exchangeRate').value).cents); } catch { p.textContent = 'Ingresá importe y cotización para ver el equivalente en pesos.'; }
}
async function save(f) {
  const d = Object.fromEntries(new FormData(f));
  const currency = d.currency || 'ARS';
  const { cents, originalCents, exchangeRate } = convertAmount(d.amount, currency, d.exchangeRate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) throw Error('Revisá la fecha.');
  if (d.date > today()) throw Error('La fecha no puede ser futura.');
  if (mode === 'Transferencia propia' && d.account === d.destination) throw Error('Elegí dos cuentas distintas.');
  let date = d.date, notes = (d.notes || '').trim(), cardMonth = '';
  if (mode === 'Gasto' && isCredit(book.catalog, d.account)) {
    // Va con la fecha de pago del resumen; la de compra queda en Observaciones.
    const cfg = cardConfig(book.catalog, d.account);
    cardMonth = d.payMonth || payMonthFor(d.date, cfg);
    date = draft._origDate && draft._origDate.slice(0, 7) === cardMonth ? draft._origDate : dueDate(cardMonth, cfg);
    const paidAlready = book.rows.some((t) => t.type === 'Transferencia propia' && t.destination === d.account && (t.date || '').startsWith(cardMonth));
    notes = cardNote({ purchase: d.date, estimated: currency === 'USD' && !paidAlready, rest: notes });
  }
  const rec = {
    id: editing ? editing.id : store.newUuid(), type: mode, date, account: d.account, currency, originalCents, cents, exchangeRate,
    category: d.category || '', subcategory: d.subcategory || '', description: (d.description || '').trim(), notes,
    payment: mode === 'Transferencia propia' ? 'Transferencia' : d.payment || '', frequency: mode === 'Gasto' ? d.frequency || 'Variable' : '',
    priority: mode === 'Gasto' ? d.priority || '' : mode === 'Transferencia propia' ? 'No aplica' : '', destination: d.destination || '', direction: d.direction || '',
  };
  if (mode === 'Saldo inicial') Object.assign(rec, { category: 'Saldo inicial', subcategory: d.account, payment: 'Otro', priority: 'No aplica', description: rec.description || 'Saldo inicial' });
  if (!editing) await store.enqueue({ t: 'add', rec });
  else if (editing.kind === 'op') {
    const op = store.ops.find((o) => o.id === editing.opId);
    await store.replaceOp(editing.opId, op && op.t === 'edit' ? { rec: { ...rec, id: op.key } } : { rec });
  } else await store.enqueue({ t: 'edit', key: editing.id, prev: editing.prev, rec });
  const wasEdit = !!editing, back = returnTo;
  if (editing) mode = 'Gasto';
  editing = null; draft = {}; page = 'saved'; returnTo = '';
  navigate(back || 'home');
  toast(wasEdit ? 'Corrección guardada. Se envía sola.' : cardMonth ? `Guardado. Cuenta en los gastos de ${mesDe(cardMonth)}, cuando pagues el resumen.` : 'Guardado. Se envía solo a la planilla.', 'ok', cardMonth ? 3000 : undefined);
}

// ---------- Movimientos ----------
function history() {
  const months = [...new Set(book.rows.map((r) => (r.date || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const q = filters.q.trim().toLowerCase();
  const typeOk = (r) => filters.type === 'Todos' || (filters.type === 'Otros' ? !['Gasto', 'Ingreso'].includes(r.type) : r.type === filters.type);
  const list = book.rows.filter((r) => (!filters.month || (r.date || '').startsWith(filters.month)) && typeOk(r) && (!filters.cat || r.category === filters.cat)
    && (!q || [r.description, r.category, r.subcategory, r.account, r.notes, r.displayId, money(r.cents)].join(' ').toLowerCase().includes(q)));
  const out = list.filter((r) => r.type === 'Gasto').reduce((t, r) => t + r.cents, 0), inn = list.filter((r) => r.type === 'Ingreso').reduce((t, r) => t + r.cents, 0);
  let html = '', lastDay = '';
  for (const r of list.slice(0, showCount)) { if (r.date !== lastDay) { lastDay = r.date; html += `<h3 class="group-title">${dayLabel(r.date)}${r.date > today() ? ' · a pagar con tarjeta' : ''}</h3>`; } html += movCard(r); }
  return `<div class="page">
  <div class="page-head"><div><h1>Movimientos</h1><p>${list.length} ${list.length === 1 ? 'movimiento' : 'movimientos'}${filters.month ? ' en ' + monthName(filters.month) : ''}</p></div></div>
  <div class="seg">${['Todos', 'Gasto', 'Ingreso', 'Otros'].map((t) => `<button type="button" data-ftype="${t}" class="${filters.type === t ? 'on' : ''}">${t === 'Gasto' ? 'Gastos' : t === 'Ingreso' ? 'Ingresos' : t}</button>`).join('')}</div>
  <label class="searchbox">${icon('search', 20)}<input class="input search" id="q" type="search" placeholder="Buscar descripción, categoría, número…" value="${esc(filters.q)}" enterkeyhint="search"></label>
  <div class="filters fit">
    <label class="filter fpill">${icon('calendar', 15)}<span class="ftext">${filters.month ? monthShort(filters.month) : 'Mes'}</span>${icon('down', 14)}<select class="fnative" id="fMonth" aria-label="Mes"><option value="">Todos los meses</option>${months.map((m) => `<option value="${m}" ${m === filters.month ? 'selected' : ''}>${monthShort(m)}</option>`).join('')}</select></label>
    <label class="filter fpill">${icon('filter', 15)}<span class="ftext">${esc(filters.cat || 'Categoría')}</span>${icon('down', 14)}<select class="fnative" id="fCat" aria-label="Categoría"><option value="">Todas las categorías</option>${opts([...new Set(book.rows.map((r) => r.category).filter(Boolean))].sort(), filters.cat)}</select></label>
  </div>
  ${out || inn ? `<div class="totals"><div class="total tot-out"><small>Gastos</small><b>${money(out)}</b></div><div class="total tot-in"><small>Ingresos</small><b>${money(inn)}</b></div></div>` : ''}
  <div class="list">${html || emptyState('search', 'Nada por acá', 'No hay movimientos con esos filtros.')}</div>
  ${list.length > showCount ? '<button class="btn btn-ghost btn-block" id="more" type="button">Mostrar más</button>' : ''}
  </div>`;
}

function detail(r) {
  const [ic, crop, lit] = kind(r);
  const cn = r.payment === 'Crédito' ? parseCardNote(r.notes) : null, future = (r.date || '') > today();
  const rows = [['Número', r.displayId || (r.status === 'synced' ? '' : 'Se asigna al enviar')], ...(cn && cn.purchase ? [['Compra', fdate(cn.purchase)], [future ? 'Se paga (aprox.)' : 'Se pagó', fdate(r.date)]] : [['Fecha', fdate(r.date)]]), ['Tipo', r.type + (r.direction ? ` · ${r.direction}` : '')], ['Categoría', r.category], ['Subcategoría', r.subcategory],
    ['Cuenta', r.account + (r.destination ? ` → ${r.destination}` : '')], ['Forma de pago', r.payment], ['Moneda', r.currency === 'USD' ? `US$ ${(r.originalCents / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })} a ${r.exchangeRate}${cn && cn.estimated ? ' (estimada)' : ''}` : ''],
    ['Fijo / variable', r.frequency], ['Prioridad', r.priority], ['Observaciones', cn ? cn.rest : r.notes]].filter(([, v]) => v);
  const canEdit = EDITABLE_TYPES.includes(r.type);
  return `<div class="overlay in" data-overlay><div class="sheet" role="dialog" aria-modal="true" aria-label="Detalle del movimiento">
    <div class="sheet-head"><h2>${esc(r.description || r.subcategory || r.category || r.type)}</h2><button class="icon-btn" type="button" data-close aria-label="Cerrar">${icon('close', 22)}</button></div>
    <div class="sheet-body">
      <div class="det-top"><span class="crop ${crop}">${icon(ic, 24)}</span><b class="det-amt ${lit}">${sign(r)} ${money(r.cents)}</b></div>
      ${r.status !== 'synced' ? `<div class="note ${r.status === 'failed' ? 'note-err' : 'note-warn'}">${icon(r.status === 'failed' ? 'alert' : 'cloud', 20)}<span>${r.status === 'failed' ? `La planilla no lo aceptó: ${esc(r.error || 'error')}. Corregilo o descartalo.` : r.editOf ? 'La corrección todavía no subió. Se envía sola.' : 'Todavía no subió. Se envía solo cuando hay señal.'}</span></div>` : ''}
      <div class="card flat">${rows.map(([k, v]) => `<div class="kv"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`).join('')}</div>
      ${!canEdit ? '<p class="hint">Este tipo de movimiento se corrige desde la planilla.</p>' : ''}
    </div>
    ${canEdit || r.status !== 'synced' ? `<div class="sheet-foot"><div class="btn-row">
      ${r.status !== 'synced' ? `<button class="btn btn-ghost danger-text" type="button" data-discard="${esc(r.opId)}">${icon('trash', 20)} ${r.editOf ? 'Descartar corrección' : 'Descartar'}</button>` : ''}
      ${canEdit ? `<button class="btn btn-primary" type="button" data-edit="${esc(r.id)}">${icon('edit', 20)} Corregir</button>` : ''}
    </div></div>` : ''}
  </div></div>`;
}
function openEdit(id) {
  const r = book.rows.find((x) => x.id === id); if (!r) return;
  if (store.ops.some((o) => o.id === r.opId && o.sent)) { toast('Se está terminando de enviar. Probá en unos segundos.', 'info'); return; }
  mode = r.type; detailId = null;
  draft = { ...r, amount: centsToInput(r.currency === 'USD' ? r.originalCents : r.cents), exchangeRate: r.exchangeRate ? String(r.exchangeRate).replace('.', ',') : '' };
  if (r.type === 'Gasto' && isCredit(book.catalog, r.account)) {
    const cn = parseCardNote(r.notes);
    Object.assign(draft, { date: cn.purchase || r.date, notes: cn.rest, payMonth: r.date.slice(0, 7), payMonthManual: '1', _origDate: r.date });
  }
  editing = r.opId ? { kind: 'op', opId: r.opId, id: r.id } : { kind: 'synced', id: r.id, displayId: r.displayId, prev: r };
  navigate('form');
}

// ---------- Ajustes ----------
function describeOp(o) {
  const r = o.rec || {};
  if (o.t === 'invValue') return `Inversión: valor de cuotaparte ${r.value} · ${shortDate(r.date)}`;
  if (o.t === 'invAdd') return `Inversión: ${r.kind} de ${r.holder} · ${money(r.cents || 0)} · ${shortDate(r.date)}`;
  if (o.t === 'invEdit') return 'Inversión: confirmación de cuotapartes';
  return `${o.t === 'edit' ? 'Corrección' : r.type || 'Movimiento'}: ${r.description || r.category || ''} · ${money(r.cents || 0)} · ${shortDate(r.date)}`; }
function settings() {
  const m = store.config.mode, pend = store.ops.filter((o) => !o.failed), fails = store.failed();
  const avisos = (store.snapshot && store.snapshot.avisos) || [];
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  return `<div class="page">
  <div class="page-head"><div><h1>Ajustes</h1><p>Conexión, pendientes y atajos</p></div></div>
  <div class="card">
    <div class="conn-row"><span class="dot dot-${m === 'demo' ? 'demo' : store.online ? 'ok' : 'off'}"></span><div class="grow"><b>${m === 'live' ? 'Conectada a tu planilla' : 'Modo demo (datos de ejemplo)'}</b><div class="sub">${store.online ? 'Con señal' : 'Sin señal'} · última sincronización ${ago(store.sync.lastSync)}</div></div></div>
    ${store.sync.error ? `<div class="note ${store.sync.offline ? 'note-warn' : 'note-err'}">${icon('alert', 20)}<span>${esc(store.sync.error)}</span></div>` : ''}
    ${avisos.map((a) => `<div class="note note-warn">${icon('alert', 20)}<span>La planilla avisa: ${esc(a)}</span></div>`).join('')}
    ${m === 'live' && store.snapshot && (store.snapshot.serverVersion || 1) < LATEST_SERVER ? `<a class="note note-btn" href="guia.html#actualizar">${icon('refresh', 20)}<span>Hay una versión nueva del programa de la planilla. No es urgente: actualizalo cuando puedas.</span>${icon('right', 18)}</a>` : ''}
    <button class="btn btn-primary btn-lg btn-block" id="syncNow" type="button" ${isSyncing() ? 'disabled' : ''}>${icon('refresh', 20, isSyncing() ? 'spin' : '')} ${isSyncing() ? 'Sincronizando…' : 'Sincronizar ahora'}</button>
    <p class="hint">Lo que cargás se envía solo: al guardar, al volver la señal y cada vez que abrís la app. En el iPhone no puede enviar con la app cerrada.</p>
  </div>
  ${pend.length || fails.length ? `<section class="sec"><h2 class="sec-title">Sin subir (${pend.length + fails.length})</h2><div class="card">
    ${pend.map((o) => `<div class="op">${icon('cloud', 18)}<span class="grow">${esc(describeOp(o))}</span></div>`).join('')}
    ${fails.map((o) => `<div class="op failed">${icon('alert', 18)}<span class="grow">${esc(describeOp(o))}<small>${esc(o.error || 'Error')}</small></span>${/^inv/.test(o.t) ? '' : `<button class="link" type="button" data-detail="${esc(o.t === 'edit' ? o.key : o.rec.id)}">Ver</button>`}</div>`).join('')}
    ${fails.length ? `<button class="btn btn-soft btn-block" id="retry" type="button">${icon('refresh', 20)} Reintentar los que fallaron</button>` : ''}
    <button class="btn btn-ghost btn-sm" id="export" type="button">${icon('download', 18)} Descargar copia de lo pendiente</button></div></section>` : ''}
  <section class="sec"><h2 class="sec-title">Atajos</h2><div class="tiles">
    <button type="button" class="tile tile-blue" data-new="Transferencia propia"><span class="tile-ic">${icon('swap', 26)}</span><b>Transferir</b><small>Entre cuentas o pagar la tarjeta</small></button>
    <button type="button" class="tile tile-gold" data-new="Ajuste"><span class="tile-ic">${icon('scale', 26)}</span><b>Diferencia de caja</b><small>Faltantes o sobrantes al contar</small></button>
    <button type="button" class="tile tile-green" data-new="Saldo inicial"><span class="tile-ic">${icon('wallet', 26)}</span><b>Saldo inicial</b><small>Lo que había en una cuenta al empezar</small></button>
    <a class="tile tile-earth" href="guia.html"><span class="tile-ic">${icon('share', 26)}</span><b>Pasársela a alguien</b><small>Guía para instalarla desde cero</small></a>
  </div></section>
  <section class="sec"><h2 class="sec-title">Conexión con la planilla</h2><div class="card">
    ${m === 'live' ? `<p class="prose">Para cargar en esta misma planilla desde otro celular, copiá este código y pegalo allá en "Conectar con mi planilla".</p><button class="btn btn-soft btn-block" id="copyCode" type="button">${icon('copy', 20)} Copiar código de conexión</button>` : '<p class="prose">Estás en modo demo. Cuando tengas el servidor instalado en la planilla, conectala acá: lo del modo demo queda aparte.</p>'}
    <details class="adv" ${m !== 'live' ? 'open' : ''}><summary>${m === 'live' ? 'Cambiar conexión' : 'Conectar con mi planilla real'}</summary>${connectForm()}</details>
    ${m === 'demo' ? `<label class="check"><input type="checkbox" id="demoOffline" ${store.demoOffline ? 'checked' : ''}> Simular "sin señal" para probar</label><button class="btn btn-ghost btn-sm" id="demoReset" type="button">${icon('undo', 18)} Volver a los datos de ejemplo</button>` : ''}
  </div></section>
  <section class="sec"><h2 class="sec-title">Uso sin conexión</h2><div class="card">
    <div class="conn-row"><span class="dot dot-${swReady ? 'ok' : 'off'}"></span><div class="grow"><b>${swReady ? 'Lista para usar sin señal' : 'Preparando…'}</b><div class="sub">${swReady ? 'Abre sin conexión y guarda lo que cargues.' : 'Abrila una vez con señal.'}</div></div></div>
    ${!standalone ? '<p class="hint">Para instalarla: en el iPhone, Safari → Compartir → "Añadir a pantalla de inicio". En Android, menú ⋮ → "Instalar app".</p>' : ''}
  </div></section>
  <p class="version">Mi Caja ${VERSION} · ${VERSION_FECHA}<br><button class="link" id="checkUpdate" type="button">Buscar actualización</button></p>
  </div>`;
}
function connectForm() {
  return `<form id="connect" class="form connect-form">
  ${field('Código de conexión', '<textarea class="input mono" id="cCode" rows="2" placeholder="MC1.…" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>')}
  <p class="w-note">o bien</p>
  ${field('Dirección de la aplicación web', '<input class="input" id="cUrl" type="url" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off" spellcheck="false">')}
  ${field('Clave', '<input class="input" id="cTok" type="password" placeholder="La que muestra «configurar»" autocapitalize="off" autocorrect="off" spellcheck="false">')}
  ${field('Link de tu planilla <span class="opt-label">si el programa lo creaste aparte</span>', '<input class="input" id="cSheet" type="url" placeholder="https://docs.google.com/spreadsheets/d/…" autocapitalize="off" autocorrect="off" spellcheck="false">')}
  <button class="btn btn-primary btn-block" type="submit">${icon('cloud', 20)} Conectar</button></form>`;
}
async function connect() {
  let cfg = parseCode($('#cCode').value);
  if (!cfg && $('#cUrl').value.trim()) cfg = { url: $('#cUrl').value.trim(), token: $('#cTok').value.trim(), sheet: '' };
  if (!cfg || !cfg.token) { toast('Pegá el código completo, o la dirección y la clave.', 'warn'); return; }
  const sheetRaw = ($('#cSheet') && $('#cSheet').value.trim()) || '';
  if (sheetRaw) { cfg.sheet = sheetId(sheetRaw); if (!cfg.sheet) { toast('El link de la planilla no es válido. Copialo desde la barra de direcciones de tu planilla.', 'warn', 5000); return; } }
  if (!validUrl(cfg.url)) { toast('La dirección tiene que ser la de Apps Script y terminar en /exec.', 'warn', 5000); return; }
  toast('Probando la conexión…', 'info', 8000);
  try { await api.ping({ url: cfg.url, token: cfg.token, sheet: cfg.sheet || '' }); } catch (e) {
    toast(e instanceof ServerError && e.code === 'auth' ? 'La clave no coincide. Revisala.' : `No pude conectar: ${e.message}`, 'err', 6000); return;
  }
  await store.setConfig({ mode: 'live', url: cfg.url, token: cfg.token, sheet: cfg.sheet || '' });
  page = 'home'; renderNow();
  const r = await sync();
  toast(r.ok ? 'Conectada. Tus datos ya están en el celular.' : r.error, r.ok ? 'ok' : 'warn', 5000);
}

// ---------- Bienvenida ----------
function welcome() {
  return `<div class="welcome-page">
  <div class="w-hero"><div class="w-coin">${coinArt('wc')}</div><div class="w-logo">${logoSvg('wl', 84)}</div><h1>Mi Caja</h1><p>Tus gastos e ingresos, cargados en segundos y guardados en tu planilla. Funciona aunque no haya señal.</p></div>
  <div class="w-body">
    <button class="btn btn-primary btn-lg btn-block" id="openConnect" type="button">${icon('cloud', 20)} Conectar con mi planilla</button>
    <div class="connect-panel" ${connectOpen ? '' : 'hidden'}>${connectForm()}</div>
    <button class="btn btn-ghost btn-lg btn-block" id="demo" type="button">${icon('sparkle', 20)} Probar con datos de ejemplo</button>
    <p class="w-note">Los datos de ejemplo son inventados. No se mezclan con tu planilla real.</p>
    <a class="btn btn-ghost btn-block" href="guia.html">${icon('book', 20)} ¿Primera vez? Cómo instalarla</a>
  </div></div>`;
}

// ---------- navegación y dibujo ----------
function navigate(next) {
  if (page === 'history') historyY = window.scrollY;
  if (page === 'form' && next !== 'form') { returnTo = ''; if (editing) { editing = null; draft = {}; mode = 'Gasto'; } else capture(); }
  page = next; detailId = null;
  renderNow();
  window.scrollTo({ top: next === 'history' ? historyY : 0, left: 0, behavior: 'instant' });
}
function renderNow() {
  book = buildBook(store.snapshot, store.ops);
  renderSync();
  if (!store.config.mode) { document.body.classList.add('welcome'); $('#view').innerHTML = welcome(); $('#overlay').innerHTML = ''; return; }
  document.body.classList.remove('welcome');
  if ((page === 'card' || page === 'pay' || page === 'advance') && !cardSel) page = 'home';
  if (page === 'invform' && invMode === 'confirm' && !invConfirmId) page = 'inv';
  $('#view').innerHTML = page === 'home' ? home() : page === 'form' ? form() : page === 'history' ? history() : page === 'card' ? cardPage() : page === 'pay' ? payPage() : page === 'advance' ? advPage() : page === 'inv' ? invPage() : page === 'invform' ? invFormPage() : settings();
  $('#tabbar').querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.page === page)));
  placeGlider();
  const r = detailId && book.rows.find((x) => x.id === detailId);
  $('#overlay').innerHTML = r ? detail(r) : '';
  document.body.classList.toggle('noscroll', !!r);
  if (page === 'form') updateConversion();
  if (page === 'pay') updatePayCalc();
  if (page === 'invform') updateInvCalc();
}
function safeRender() {
  const a = document.activeElement;
  if (a && $('#view').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { pendingRender = true; renderSync(); return; }
  if (page === 'form') capture();
  renderNow();
}
function updateBanner() { $('#update').hidden = !swWaiting; }
function setDraft(k, v) { capture(); draft[k] = v; renderNow(); }

// ---------- eventos ----------
document.addEventListener('click', async (e) => {
  if (e.target.matches('[data-overlay]')) { detailId = null; renderNow(); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.page) { navigate(b.dataset.page); return; }
  if (b.dataset.new) { editing = null; draft = {}; mode = b.dataset.new; navigate('form'); return; }
  if (b.dataset.hist) { filters = { ...filters, type: b.dataset.hist, month: today().slice(0, 7) }; showCount = 120; historyY = 0; navigate('history'); return; }
  if (b.dataset.mode) { capture(); mode = b.dataset.mode; draft = { amount: draft.amount, date: draft.date, description: draft.description, notes: draft.notes, account: draft.account }; renderNow(); return; }
  if (b.dataset.cat) { capture(); draft.category = b.dataset.cat; draft.subcategory = ''; draft.priority = undefined; renderNow(); return; }
  if (b.dataset.cur) { setDraft('currency', b.dataset.cur); return; }
  if (b.dataset.pay) { setDraft('payment', b.dataset.pay); return; }
  if (b.dataset.paymonth) { capture(); draft.payMonth = b.dataset.paymonth; draft.payMonthManual = '1'; renderNow(); return; }
  if (b.dataset.card) { const [account, month] = b.dataset.card.split('|'); cardSel = { account, month }; fixedOpen = false; navigate('card'); return; }
  if (b.dataset.payOpen !== undefined) { payDraft = {}; navigate('pay'); return; }
  if (b.dataset.invNew) { invMode = b.dataset.invNew; invDraft = {}; invConfirmId = null; navigate('invform'); return; }
  if (b.dataset.invConfirm) { invMode = 'confirm'; invDraft = {}; invConfirmId = b.dataset.invConfirm; navigate('invform'); return; }
  if (b.dataset.invHolder) { invDraft.holder = b.dataset.invHolder; delete invDraft.acc; renderNow(); return; }
  if (b.dataset.invStatus) { invDraft.status = b.dataset.invStatus; renderNow(); return; }
  if (b.id === 'invSave') { b.disabled = true; try { const msg = await invSave(); invDraft = {}; page = 'saved'; navigate('inv'); toast(msg, 'ok', 3200); } catch (err) { const el = $('#invError'); if (el) el.textContent = err.message; b.disabled = false; } return; }
  if (b.dataset.advanceOpen !== undefined) { advDraft = {}; navigate('advance'); return; }
  if (b.id === 'advSave') { b.disabled = true; try { await doAdvance(); } catch (err) { const el = $('#advError'); if (el) el.textContent = err.message; b.disabled = false; } return; }
  if (b.dataset.cardAdd !== undefined) { editing = null; mode = 'Gasto'; draft = { account: cardSel.account, payMonth: cardSel.month, payMonthManual: '1' }; navigate('form'); returnTo = 'card'; return; }
  if (b.id === 'toggleFixed') { fixedOpen = !fixedOpen; renderNow(); return; }
  if (b.id === 'loadFixed') { b.disabled = true; try { await loadFixed(); } catch (err) { toast(err.message, 'err', 5000); b.disabled = false; } return; }
  if (b.dataset.dir) { setDraft('direction', b.dataset.dir); return; }
  if (b.dataset.ftype) { filters.type = b.dataset.ftype; showCount = 120; renderNow(); return; }
  if (b.dataset.detail) { detailId = b.dataset.detail; renderNow(); return; }
  if (b.dataset.close !== undefined) { detailId = null; renderNow(); return; }
  if (b.dataset.edit) { openEdit(b.dataset.edit); return; }
  if (b.dataset.cancelEdit !== undefined) { navigate('history'); return; }
  if (b.dataset.discard) {
    if (!confirm('¿Descartar este cambio? No se va a guardar en la planilla.')) return;
    await store.discard(b.dataset.discard); detailId = null; toast('Descartado'); return;
  }
  if (b.id === 'sync') { navigate('settings'); return; }
  if (b.id === 'hideNudge') { try { localStorage.setItem('mc-install-dismissed', '1'); } catch {} renderNow(); return; }
  if (b.id === 'openConnect') { connectOpen = !connectOpen; renderNow(); return; }
  if (b.id === 'syncNow') { const r = sync(); renderNow(); const x = await r; toast(x.ok ? 'Todo al día' : x.error, x.ok ? 'ok' : 'warn', 4000); return; }
  if (b.id === 'retry') { await store.retryFailed(); sync(); return; }
  if (b.id === 'more') { showCount += 200; renderNow(); return; }
  if (b.id === 'demo') { await store.setConfig({ mode: 'demo' }); page = 'home'; renderNow(); toast('Modo demo: nada de esto toca tu planilla', 'info'); await sync(); return; }
  if (b.id === 'demoReset') { if (!confirm('¿Borrar lo cargado en el modo demo y volver a los datos de ejemplo?')) return; for (const o of [...store.ops]) await store.discard(o.id); await store.setKV('mock:demo', null); resetDemo(); await sync(); toast('Datos de ejemplo restablecidos', 'ok'); return; }
  if (b.id === 'copyCode') { const code = makeCode(store.config.url, store.config.token, store.config.sheet); try { await navigator.clipboard.writeText(code); toast('Código copiado. Pegalo en el otro celular.', 'ok'); } catch { prompt('Copiá este código:', code); } return; }
  if (b.id === 'export') {
    const blob = new Blob([JSON.stringify({ app: 'Mi Caja', version: VERSION, exportedAt: new Date().toISOString(), pendientes: store.ops }, null, 2)], { type: 'application/json' });
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = `mi-caja-pendientes-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); return;
  }
  if (b.id === 'checkUpdate') { const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) { toast('Ya tenés la última versión.'); return; } await reg.update().catch(() => {}); setTimeout(() => toast(swWaiting ? 'Hay una versión nueva: tocá "Actualizar" arriba.' : 'Ya tenés la última versión.', 'info'), 1500); return; }
  if (b.id === 'applyUpdate') { if (page === 'form' && ($('#amount')?.value || editing)) { toast('Guardá o cancelá la carga antes de actualizar.', 'warn'); return; } swWaiting && swWaiting.postMessage('SKIP_WAITING'); return; }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'connect') { await connect(); return; }
  if (e.target.id === 'payForm') {
    if (busy) return; busy = true; $('#paySave').disabled = true;
    try { await doPay(); } catch (err) { const el = $('#payError'); if (el) el.textContent = err.message; const s = $('#paySave'); if (s) s.disabled = false; } finally { busy = false; }
    return;
  }
  if (e.target.id !== 'entry' || busy) return;
  busy = true; $('#save').disabled = true;
  try { await save(e.target); } catch (err) { const el = $('#formError'); if (el) el.textContent = err.message; const s = $('#save'); if (s) s.disabled = false; } finally { busy = false; }
});
// Punto de miles automático mientras se escribe (1000 → 1.000), sin mover el cursor de lugar.
function formatMoneyField(input) {
  const raw = input.value, st = input.selectionStart ?? raw.length;
  const before = raw.slice(0, st).replace(/[^\d,]/g, '').length;
  const out = formatAmountInput(raw, ['exchangeRate', 'payRate', 'invValue', 'invUnits'].includes(input.id) ? 6 : 2);
  if (out === raw) return;
  input.value = out;
  const pos = caretAfterFormat(out, before);
  try { input.setSelectionRange(pos, pos); } catch {}
}
document.addEventListener('input', (e) => {
  if (['amount', 'exchangeRate'].includes(e.target.id)) { if (!e.isComposing) formatMoneyField(e.target); updateConversion(); }
  if (['invAmount', 'invValue', 'invUnits'].includes(e.target.id)) { if (!e.isComposing) formatMoneyField(e.target); invDraft[e.target.id] = e.target.value; updateInvCalc(); }
  if (['payAmount', 'payRate'].includes(e.target.id)) { if (!e.isComposing) formatMoneyField(e.target); payDraft[e.target.id] = e.target.value; updatePayCalc(); }
  if (e.target.id === 'q') { filters.q = e.target.value; clearTimeout(window.__qt); window.__qt = setTimeout(() => { const pos = e.target.selectionStart; renderNow(); const q = $('#q'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }, 250); }
});
document.addEventListener('change', (e) => {
  const id = e.target.id;
  if (id === 'account' || id === 'category') {
    capture();
    if (id === 'account') { draft.payment = defaultPayment(e.target.value); if (!draft.payMonthManual) delete draft.payMonth; }
    if (id === 'category') { draft.subcategory = ''; draft.priority = undefined; }
    renderNow(); return;
  }
  if (id === 'date') { capture(); if (!draft.payMonthManual) delete draft.payMonth; draft.date = e.target.value || today(); renderNow(); return; }
  if (e.target.classList.contains('adv')) {
    const sel = new Set(advDraft.sel || []); e.target.checked ? sel.add(e.target.value) : sel.delete(e.target.value); advDraft.sel = [...sel];
    const el = $('#advSum'); if (el) el.textContent = money(advItems().filter((r) => sel.has(r.id)).reduce((t, r) => t + r.cents, 0));
    return;
  }
  if (id === 'advFrom' || id === 'advDate') { advDraft[id === 'advFrom' ? 'from' : 'date'] = e.target.value || (id === 'advDate' ? today() : ''); renderNow(); return; }
  if (id === 'invAcc') { invDraft.acc = e.target.value; updateInvCalc(); return; }
  if (id === 'invDate') { invDraft.date = e.target.value || today(); renderNow(); return; }
  if (id === 'payUsdOwn') { payDraft.payUsdOwn = e.target.checked ? '1' : ''; renderNow(); return; }
  if (id === 'payFrom' || id === 'payDate') { payDraft[id] = e.target.value || (id === 'payDate' ? today() : ''); renderNow(); return; }
  if (id === 'fMonth') { filters.month = e.target.value; showCount = 120; renderNow(); }
  if (id === 'fCat') { filters.cat = e.target.value; showCount = 120; renderNow(); }
  if (id === 'demoOffline') { store.demoOffline = e.target.checked; if (!e.target.checked) sync(); else { store.online = false; store.emit(); } }
});
document.addEventListener('focusout', () => {
  if (!pendingRender) return;
  setTimeout(() => { const a = document.activeElement; if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { pendingRender = false; if (page === 'form') capture(); renderNow(); } }, 80);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && detailId) { detailId = null; renderNow(); } });

// Gestos: sin zoom con dos dedos (el scroll con un dedo sigue normal).
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (ev) => ev.preventDefault(), { passive: false });
document.addEventListener('touchmove', (ev) => { if (ev.touches.length > 1 && ev.cancelable) ev.preventDefault(); }, { passive: false });

// ---------- versión nueva ----------
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const ask = (sw) => { swWaiting = sw; updateBanner(); };
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => { const sw = reg.installing; sw && sw.addEventListener('statechange', () => { if (sw.state === 'installed' && navigator.serviceWorker.controller) ask(sw); }); });
    navigator.serviceWorker.ready.then(() => { swReady = true; if (page === 'settings') safeRender(); });
    setInterval(() => reg.update().catch(() => {}), 3600000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController || reloaded) return; reloaded = true; location.reload(); });
}

// Cápsula de la pestaña activa: se desliza de una pestaña a la otra
let glider = null;
function placeGlider(instant) {
  if (!glider) return;
  const on = $('#tabbar').querySelector('button[aria-current="true"]');
  if (!on || !on.offsetWidth) { glider.classList.add('off'); return; }
  const jump = instant || glider.classList.contains('off') || !glider.dataset.placed;
  if (jump) glider.classList.add('jump');
  glider.style.setProperty('--gx', (on.offsetLeft - 4) + 'px');
  glider.style.setProperty('--gw', (on.offsetWidth + 8) + 'px');
  glider.classList.remove('off');
  glider.dataset.placed = '1';
  if (jump) { void glider.offsetWidth; glider.classList.remove('jump'); }
}

async function boot() {
  $('#brandLogo').innerHTML = logoSvg('lg', 34);
  $('#tabbar').innerHTML = [['home', 'Inicio', 'home'], ['form', 'Cargar', 'plus'], ['history', 'Movimientos', 'list'], ['settings', 'Ajustes', 'gear']]
    .map(([p, l, ic]) => `<button type="button" data-page="${p}">${icon(ic, 24)}<span>${l}</span></button>`).join('');
  glider = document.createElement('span'); glider.className = 'tab-glider off'; glider.setAttribute('aria-hidden', 'true');
  $('#tabbar').prepend(glider);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => placeGlider(true)).observe($('#tabbar'));
  try { await store.init(); } catch { $('#view').innerHTML = '<div class="page"><h1>No se pudo abrir el almacenamiento</h1><p>Mi Caja necesita permiso para guardar datos en este navegador.</p></div>'; return; }
  store.subscribe(safeRender);
  renderNow();
  startAutoSync();
  if (store.config.mode) sync({ quiet: !!store.snapshot });
  registerSW();
  window.__mc = { store, sync }; // para pruebas
}
boot();
