import { SYM, TODAY, BANK_COUNTRIES, karachiNow } from './constants';

// Invoice Notification Date goes up to 31, which doesn't exist in every
// month — a customer set to 31 (or 29/30 in February) is treated as due on
// the LAST day of a shorter month, so the notification never silently skips
// that month. Mirrors the backend's lib/dueDates.js clamping.
export function isInvoiceNotificationDay(invoiceDay, date = karachiNow()) {
  if (!invoiceDay) return false;
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const effectiveDay = Math.min(invoiceDay, daysInMonth);
  return date.getDate() === effectiveDay;
}

const normSearch = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// True when the query matches the START OF ANY WORD in any field — so "Sa",
// "Cons" and "LTD" all find "Sam Construction LTD", and a salesperson's name
// finds their customers/orders when that name is passed in as a field.
export function matchesSearch(query, ...fields) {
  const q = normSearch(query);
  if (!q) return true;
  return fields.some((f) => f && (' ' + normSearch(f)).includes(' ' + q));
}

// Displays a stored YYYY-MM-DD date as "04 Oct 2026" wherever a date is
// shown to users (tables, cards) instead of the raw ISO string.
export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00.000Z');
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function fmt(amount, ccy) {
  return SYM[ccy] + ' ' + Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// "Just now" / "5m ago" / "3h ago" / "4d ago" for notification timestamps.
export function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// "Just now" / "10 mins ago" / "1 hour ago" / "15 days ago" / "2 months ago".
export function timeAgoLong(iso) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  const unit = (n, word) => `${n} ${word}${n === 1 ? '' : 's'} ago`;
  if (mins < 1) return 'Just now';
  if (mins < 60) return unit(mins, 'min');
  const hours = Math.floor(mins / 60);
  if (hours < 24) return unit(hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 30) return unit(days, 'day');
  const months = Math.floor(days / 30);
  return months < 12 ? unit(months, 'month') : unit(Math.floor(months / 12), 'year');
}

// Full date + time for the notification history page.
export function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi'
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function findCustomer(customers, id) {
  return customers.find(c => c.id === id);
}

export function ordersFor(orders, customerId) {
  return orders.filter(o => o.customerId === customerId).sort((a, b) => b.date.localeCompare(a.date));
}

export function isActive(orders, cust, refDate = TODAY) {
  const os = ordersFor(orders, cust.id);
  if (!os.length) return false;
  const last = new Date(os[0].date);
  const diffDays = (new Date(refDate) - last) / 86400000;
  return diffDays <= 15;
}

// Active = ordered in the last 15 days; Dormant = had orders but the latest
// is over a month old; Inactive = in between, or no orders yet (a new
// customer is never Dormant). Mirrors the server's customerActivity() in
// lib/listQueries.js.
export function customerActivity(orders, cust, refDate = TODAY) {
  const os = ordersFor(orders, cust.id);
  if (!os.length) return 'Inactive';
  const days = (new Date(refDate) - new Date(os[0].date)) / 86400000;
  if (days <= 15) return 'Active';
  return days > 30 ? 'Dormant' : 'Inactive';
}

export const activityBadgeClass = (activity) =>
  (activity === 'Active' ? 'elg-badge-active' : activity === 'Dormant' ? 'elg-badge-dormant' : 'elg-badge-inactive');

export function commissionAmt(o) {
  return o.price * (o.commissionRate / 100);
}

export function paymentBadge(inv, today = TODAY) {
  if (inv.paymentStatus === 'Completed') return { label: 'Paid', cls: 'b-completed' };
  const days = Math.floor((new Date(today) - new Date(inv.approvedDate || inv.generatedDate)) / 86400000);
  const months = Math.floor(days / 30);
  if (months >= 2) return { label: `Unpaid — ${months} months`, cls: 'b-unpaid' };
  if (months >= 1) return { label: 'Unpaid — 1 month', cls: 'b-unpaid' };
  return { label: 'Pending', cls: 'b-pending' };
}

export function nth(n) {
  if (n % 10 === 1 && n !== 11) return 'st';
  if (n % 10 === 2 && n !== 12) return 'nd';
  if (n % 10 === 3 && n !== 13) return 'rd';
  return 'th';
}

export function statusBadgeClass(s) {
  if (s === 'Completed') return 'b-completed';
  if (s === 'On hold') return 'b-review';
  if (s === 'Cancelled') return 'b-inactive';
  if (s === 'Rush') return 'b-review';
  return 'b-pending';
}

export function statusSelectBg(s) {
  if (s === 'Completed') return 'var(--accent-soft)';
  if (s === 'On hold' || s === 'Rush') return 'var(--amber-soft)';
  if (s === 'Cancelled') return 'var(--surface)';
  return 'var(--amber-soft)';
}

export function statusSelectFg(s) {
  if (s === 'Completed') return 'var(--accent)';
  if (s === 'On hold' || s === 'Rush') return 'var(--amber-ink)';
  if (s === 'Cancelled') return 'var(--ink-3)';
  return 'var(--amber-ink)';
}

export function customerOverdueInvoices(invoices, customerId, today = TODAY) {
  return invoices.filter(i => i.customerId === customerId && i.status === 'approved' && i.paymentStatus !== 'Completed' && paymentBadge(i, today).cls === 'b-unpaid');
}

export function ordersInRange(orders, from, to) {
  return orders.filter(o => o.date >= from && o.date <= to);
}

export function rangeLengthDays(from, to) {
  return Math.round((new Date(to) - new Date(from)) / 86400000) + 1;
}

export function shiftRange(from, to, days) {
  const f = new Date(from); f.setUTCDate(f.getUTCDate() - days);
  const t = new Date(to); t.setUTCDate(t.getUTCDate() - days);
  return [f.toISOString().slice(0, 10), t.toISOString().slice(0, 10)];
}

export function growthPct(curr, prev) {
  if (prev === 0) return curr > 0 ? 100 : 0;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

export function ordersForEmployee(orders, customers, emp) {
  if (emp.role === 'Salesperson') {
    const custIds = customers.filter(c => c.salesperson === emp.name).map(c => c.id);
    return orders.filter(o => custIds.includes(o.customerId));
  }
  if (emp.role === 'Designer') {
    return orders.filter(o => o.designer === emp.name);
  }
  return [];
}

export function unpaidAmountFor(orders, customers, emp) {
  const os = ordersForEmployee(orders, customers, emp);
  const byCcy = {};
  os.forEach(o => {
    const paid = emp.role === 'Salesperson' ? o.commissionPaid : o.productionPaid;
    if (paid || o.status !== 'Completed') return;
    const amt = emp.role === 'Salesperson' ? commissionAmt(o) : o.productionCost;
    const cc = emp.role === 'Salesperson' ? o.currency : (o.productionCostCurrency || o.currency);
    byCcy[cc] = (byCcy[cc] || 0) + amt;
  });
  return byCcy;
}

export function genTempPassword() {
  return 'Temp-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}

// Converts an amount in `ccy` to the company's default currency using stored
// CurrencyRate rows (rate = units of default currency per 1 unit of ccy).
// Returns null when there's no rate to convert with (ccy isn't the default
// and has no stored rate), so callers can decide how to display "unknown".
export function convertToDefault(amount, ccy, rates, defaultCcy) {
  if (ccy === defaultCcy) return amount;
  const r = rates.find((x) => x.currency === ccy);
  return r ? amount * r.rate : null;
}

// Converts a {currency: amount} breakdown (e.g. from unpaidAmountFor) into a
// single total in the default currency. In-house figures — production cost,
// salaries, commissions, payslips — are always reported this way; only
// customer-facing order prices and invoices keep their own currency.
// Returns null if any bucket's currency has no stored rate to convert with.
export function sumConvertedToDefault(byCcy, rates, defaultCcy) {
  let total = 0;
  for (const [cc, amt] of Object.entries(byCcy)) {
    const converted = convertToDefault(amt, cc, rates, defaultCcy);
    if (converted == null) return null;
    total += converted;
  }
  return total;
}

// Mirrors the backend's lib/slipNumber.js / lib/invoiceNumber.js prefix rule
// (first 3 letters of the name, letters only) — used only to preview a
// slip number before an employee has ever had one assigned server-side.
export function guessSlipPrefix(name) {
  const letters = (name || '').toUpperCase().replace(/[^A-Z]/g, '');
  return (letters.slice(0, 3) || 'EMP').padEnd(3, 'X');
}

export function formatSlipNo(prefix, seq) {
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}

// Mirrors the backend's lib/invoiceNumber.js prefix rule (first 2 letters
// of the company + first letter of the contact name) — used only to
// preview an invoice number before a draft has actually been generated.
export function guessInvoicePrefix(company, contactName) {
  const companyLetters = (company || '').toUpperCase().replace(/[^A-Z]/g, '');
  const contactLetters = (contactName || '').toUpperCase().replace(/[^A-Z]/g, '');
  const two = (companyLetters.slice(0, 2) || 'XX').padEnd(2, 'X');
  const one = contactLetters.slice(0, 1) || 'X';
  return two + one;
}

// Invoices/slips are generated the month after the period they cover (see
// lib/monthlyInvoicing.js / the salary-slip approval gating) — this derives
// that covered month's label from the record's own generated/approved date,
// so a downloaded PDF doesn't need a separate stored "period" field.
export function coveredMonthLabel(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00.000Z');
  const prev = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  return `Month of ${prev.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })}`;
}

// An invoice's period comes from its orders' own dates — November orders
// are "Month of November" whether the invoice was made on 1 December by the
// monthly run or by hand mid-November. Orders spanning months show a range
// ("Month of October – November"). Falls back to the generated date.
export function invoicePeriodLabel(orders, generatedDate) {
  const months = [...new Set((orders || []).map((o) => String(o.date || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort();
  if (!months.length) return coveredMonthLabel(generatedDate);
  const name = (ym) => new Date(`${ym}-01T00:00:00.000Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
  const first = name(months[0]);
  const last = name(months[months.length - 1]);
  return `Month of ${first === last ? first : `${first} – ${last}`}`;
}

// Which fields matter for a bank account depends on its country (see
// BANK_COUNTRIES) — this builds the {label, value} lines to display for
// wherever an account's details are shown (invoice payment box, etc.),
// skipping anything left blank.
export function bankAccountLines(account) {
  if (!account) return [];
  const countryDef = BANK_COUNTRIES.find((c) => c.country === account.country) || BANK_COUNTRIES[0];
  const lines = [];
  if (account.accountHolder) lines.push({ label: 'Account Holder', value: account.accountHolder });
  countryDef.fields.forEach((f) => {
    if (account[f.key]) lines.push({ label: f.label, value: account[f.key] });
  });
  if (account.paymentAccount) lines.push({ label: 'Payment Account', value: account.paymentAccount });
  if (account.address) lines.push({ label: `${account.paymentAccount || 'Payment'}'s Address`, value: account.address });
  return lines;
}
