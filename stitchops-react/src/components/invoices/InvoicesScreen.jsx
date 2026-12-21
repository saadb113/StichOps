import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';
import { paymentBadge, fmt, convertToDefault, formatDate, timeAgoLong } from '../../lib/helpers';
import { CUSTOMER_CURRENCIES } from '../../lib/constants';
import { downloadInvoicePdf, buildInvoicePdfFile } from '../../lib/invoicePdf';
import { resolveInvoiceEmail } from '../../lib/invoiceEmail';
import InvoiceEmailModal from './InvoiceEmailModal';
import ConfirmBulkSendModal from './ConfirmBulkSendModal';
import { FEATURES } from '../../lib/features';

// Emailing invoices (send/remind, bulk send, templates, Last Sent) is switched off for now.
const EMAIL = FEATURES.invoiceEmail;
import EditInvoiceOrdersModal from './EditInvoiceOrdersModal';
import ConfirmMarkPaidModal from './ConfirmMarkPaidModal';
import SelectBankAccountModal from '../customers/SelectBankAccountModal';
import MobileFilterModal from '../layout/MobileFilterModal';
import RangeDateField from '../common/RangeDateField';
import { SearchIcon, CalendarIcon, DownloadIcon, KebabIcon, PencilIcon, FilterIcon, DocIcon, CheckIcon, WarningIcon, ClockIcon, MailIcon, BankIcon } from '../icons/Icon';
import { SkeletonMetricCards, SkeletonRows, SkeletonMobileCards } from '../common/Skeleton';
import Pagination from '../common/Pagination';
import { useServerList } from '../../lib/useServerList';
import ExportButton from '../common/ExportButton';

// How long ago an email (the invoice itself or a reminder) last went out.
function lastSent(inv) {
  const times = [inv.emailSentAt, inv.lastReminderAt].filter(Boolean).map((t) => new Date(t).getTime());
  if (!times.length) return '—';
  return timeAgoLong(new Date(Math.max(...times)).toISOString());
}

function invoiceBadgeInfo(inv) {
  const pb = paymentBadge(inv);
  if (pb.cls === 'b-completed') return { label: 'Paid', cls: 'elg-badge-paid' };
  const m = pb.label.match(/Unpaid — (\d+) months?/);
  if (m) {
    const n = Number(m[1]);
    return { label: `Unpaid (${n} Month${n > 1 ? 's' : ''})`, cls: 'elg-badge-unpaid' };
  }
  return { label: 'Unpaid', cls: 'elg-badge-unpaid' };
}

export default function InvoicesScreen() {
  const { listVersion, company, bankAccounts, currencyRates, togglePaymentStatus, setInvoiceBankAccount, sendInvoiceEmail, sendInvoiceReminder } = useAppState();
  const { openModal, toast } = useUi();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const dueToday = searchParams.get('dueToday') === '1';

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [currency, setCurrency] = useState('');
  const [status, setStatus] = useState('');
  const [openMenuId, setOpenMenuId] = useState(null);
  const [sendingId, setSendingId] = useState(null);
  // Bulk select: tick invoices on this page, then email them all at once.
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [bulk, setBulk] = useState(null); // { done, total } while sending

  useEffect(() => {
    function onDocClick(e) { if (!e.target.closest('.elg-row-actions')) setOpenMenuId(null); }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Filtering, paging and the card counts happen on the server — only the
  // visible page of invoices is downloaded.
  const { stats, total, initialLoading, refreshing, pager, extra } = useServerList(
    '/invoices',
    { from, to, search, currency, status, dueToday: dueToday ? '1' : '' },
    { storageKey: 'elg.pageSize.invoices', version: listVersion }
  );
  // The page's customers and the orders on its invoices come with the page.
  const pageCustomers = new Map((extra.related?.customers ?? []).map((c) => [c.id, c]));
  const getCustomer = (id) => pageCustomers.get(id);
  const orders = extra.related?.orders ?? [];
  const paidCount = stats?.paid ?? 0;
  const overdueCount = stats?.overdue ?? 0;
  const unpaidCount = stats?.unpaid ?? 0;

  // Outstanding = everything not yet paid, kept per currency (each customer
  // is billed in their own currency) plus one converted total.
  const outstandingByCcy = stats?.outstandingByCurrency ?? {};
  const defaultCurrency = company?.defaultCurrency || 'PKR';
  let outstandingConverted = 0;
  let outstandingHasUnknownRate = false;
  Object.entries(outstandingByCcy).forEach(([cc, v]) => {
    const converted = convertToDefault(v, cc, currencyRates || [], defaultCurrency);
    if (converted == null) outstandingHasUnknownRate = true;
    else outstandingConverted += converted;
  });

  // Month quick-filter: choosing a month sets the date range to that whole
  // month, so the table and every card above follow it.
  const monthKeys = extra.months ?? [];
  const monthLabel = (key) => new Date(key + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const lastDayOf = (key) => {
    const [y, m] = key.split('-').map(Number);
    return key + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0');
  };
  const selectedMonth = monthKeys.find((k) => from === k + '-01' && to === lastDayOf(k)) || '';
  function handleMonthChange(key) {
    if (!key) { setFrom(''); setTo(''); return; }
    setFrom(key + '-01');
    setTo(lastDayOf(key));
  }


  async function handleToggle(inv) {
    // Marking an invoice Paid is a billing event — confirm it first. Reverting
    // a Paid invoice back to Pending stays a plain click (a correction, not
    // something that needs a guard).
    if (inv.paymentStatus !== 'Completed') {
      const c = getCustomer(inv.customerId);
      openModal(<ConfirmMarkPaidModal invoice={inv} customerName={c?.company} />, { variant: 'elegant' });
      return;
    }
    try {
      const next = await togglePaymentStatus(inv.id);
      toast('Payment marked as ' + next + '.');
    } catch (e) {
      toast(e.message);
    }
  }

  function invoiceBankAccount(inv) {
    const customer = getCustomer(inv.customerId);
    return inv.bankAccountId
      ? bankAccounts.find((a) => a.id === inv.bankAccountId)
      : bankAccounts.find((a) => a.currency === customer?.currency);
  }

  function handleDownload(inv) {
    const customer = getCustomer(inv.customerId);
    const lineOrders = orders.filter((o) => inv.orderIds.includes(o.id));
    downloadInvoicePdf({ invoice: inv, customer, company, orders: lineOrders, bankAccount: invoiceBankAccount(inv) });
  }

  // First click emails the invoice (PDF attached); after that the same button
  // becomes "Reminder" and replies inside that first email's thread.
  // Sends (or reminds) one invoice. Returns 'sent' | 'reminded'; throws on failure.
  async function sendOne(inv) {
    const customer = getCustomer(inv.customerId);
    if (inv.emailSentAt) {
      await sendInvoiceReminder(inv.id);
      return 'reminded';
    }
    const lineOrders = orders.filter((o) => inv.orderIds.includes(o.id));
    const file = await buildInvoicePdfFile({ invoice: inv, customer, company, orders: lineOrders, bankAccount: invoiceBankAccount(inv) });
    const { subject, html } = resolveInvoiceEmail({ invoice: inv, customer, company, orders: lineOrders });
    await sendInvoiceEmail(inv.id, file, { subject, html });
    return 'sent';
  }

  async function handleSend(inv) {
    if (sendingId || bulk) return;
    const customer = getCustomer(inv.customerId);
    if (!customer?.email) { toast('This customer has no email address on file.'); return; }
    setSendingId(inv.id);
    try {
      const result = await sendOne(inv);
      toast(result === 'reminded' ? 'Reminder sent to ' + customer.company + '.' : 'Invoice emailed to ' + customer.company + '.');
    } catch (e) {
      toast(e.message);
    } finally {
      setSendingId(null);
    }
  }

  // ---- bulk select ----
  useEffect(() => {
    // Only this page's invoices can be sent, so drop ticks for anything no longer shown.
    const ids = new Set(pager.pageItems.filter((i) => i.paymentStatus !== 'Completed').map((i) => i.id));
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [pager.pageItems]);

  // Paid invoices can't be picked — there's nothing left to send for them.
  const selectable = (inv) => inv.paymentStatus !== 'Completed';
  const toggleSelected = (id) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pickable = pager.pageItems.filter(selectable);
  const allSelected = pickable.length > 0 && pickable.every((i) => selected.has(i.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(pickable.map((i) => i.id)));
  function exitSelectMode() { setSelectMode(false); setSelected(new Set()); }

  // Two separate bulk actions on the ticked invoices: "new" emails the invoice
  // (PDF attached) to those never sent; "remind" replies to the ones already sent.
  const selectedItems = pager.pageItems.filter((i) => selected.has(i.id));
  const newCount = selectedItems.filter((i) => !i.emailSentAt).length;
  const remindCount = selectedItems.filter((i) => i.emailSentAt).length;

  function askBulkSend(mode) {
    const chosen = selectedItems.filter((i) => (mode === 'remind' ? i.emailSentAt : !i.emailSentAt));
    const toSend = []; const counts = { first: 0, remind: 0, paid: 0, noEmail: 0 };
    for (const inv of chosen) {
      if (!getCustomer(inv.customerId)?.email) counts.noEmail += 1;
      else if (inv.emailSentAt && inv.paymentStatus === 'Completed') counts.paid += 1;
      else { toSend.push(inv); if (inv.emailSentAt) counts.remind += 1; else counts.first += 1; }
    }
    openModal(<ConfirmBulkSendModal counts={counts} onConfirm={() => runBulkSend(toSend)} />, { variant: 'elegant' });
  }

  async function runBulkSend(list) {
    setBulk({ done: 0, total: list.length });
    let sent = 0; let reminded = 0; const failed = [];
    for (let n = 0; n < list.length; n++) {
      try {
        const result = await sendOne(list[n]);
        if (result === 'reminded') reminded += 1; else sent += 1;
      } catch (e) {
        failed.push(`${getCustomer(list[n].customerId)?.company || list[n].invoiceNo}: ${e.message}`);
      }
      setBulk({ done: n + 1, total: list.length });
    }
    setBulk(null);
    exitSelectMode();
    const parts = [];
    if (sent) parts.push(`${sent} invoice${sent === 1 ? '' : 's'} emailed`);
    if (reminded) parts.push(`${reminded} reminder${reminded === 1 ? '' : 's'} sent`);
    if (failed.length) parts.push(`${failed.length} failed (${failed[0]}${failed.length > 1 ? ' …' : ''})`);
    toast(parts.join(' · ') || 'Nothing was sent.');
  }

  function openEmailModal(inv) {
    const lineOrders = orders.filter((o) => inv.orderIds.includes(o.id));
    openModal(<InvoiceEmailModal invoice={inv} customer={getCustomer(inv.customerId)} orders={lineOrders} />, { variant: 'elegant' });
  }

  const sendLabel = (inv) => (sendingId === inv.id ? 'Sending…' : inv.emailSentAt ? 'Remind' : 'Send');

  async function handleSelectBank(inv, bankAccountId) {
    try {
      await setInvoiceBankAccount(inv.id, bankAccountId);
    } catch (e) {
      toast(e.message);
    }
  }

  function openBankModal(inv) {
    openModal(
      <SelectBankAccountModal selectedId={invoiceBankAccount(inv)?.id} onSelect={(id) => handleSelectBank(inv, id)} />,
      { variant: 'elegant' }
    );
  }


  return (
    <div className="elg-page">
      <div className="elg-crumbs">
        <span className="elg-crumb-pill" style={{ cursor: 'pointer' }} onClick={() => navigate('/dashboard')}>Dashboard</span>
        <span className="elg-crumb-sep">/</span>
        <span className="elg-crumb-current">Invoices</span>
      </div>

      <div className="elg-page-head">
        <div>
          <div className="elg-page-title">Invoices</div>
          <div className="elg-page-sub">{total} invoice{total === 1 ? '' : 's'}</div>
        </div>
        {dueToday && (
          <button className="elg-btn elg-btn-ghost" style={{ width: 'auto', whiteSpace: 'nowrap' }} onClick={() => setSearchParams({})}>
            Showing customers due today &times; Clear filter
          </button>
        )}
        <div className="elg-page-head-range">
          <RangeDateField from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} align="right" />
        </div>
      </div>

      <div className="elg-panel elg-filterbar">
        <div className="elg-field-search">
          <img src="/icons/nav-search-icon.svg" alt="Search" />
          <input placeholder="Search invoices or customer" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="elg-filterbar-actions">
          <RangeDateField from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
          {/* Fixed width (fits "September 2026") so the filter row doesn't jump when months load. */}
          <select className="elg-select" style={{ minWidth: 152 }} value={selectedMonth} onChange={(e) => handleMonthChange(e.target.value)}>
            <option value="">All Months</option>
            {monthKeys.map((k) => <option key={k} value={k}>{monthLabel(k)}</option>)}
          </select>
          <select className="elg-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All Status</option>
            <option value="Paid">Paid</option>
            <option value="Pending">Pending (under 1 month)</option>
            <option value="Overdue1">Unpaid — 1 month</option>
            <option value="Overdue2">Unpaid — 2+ months</option>
          </select>
          <select className="elg-select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="">All Currencies</option>
            {CUSTOMER_CURRENCIES.map((cc) => <option key={cc} value={cc}>{cc}</option>)}
          </select>
          {EMAIL && (
          <button className="elg-btn elg-btn-primary" style={{ width: 'auto', whiteSpace: 'nowrap' }} onClick={() => openModal(<InvoiceEmailModal />, { variant: 'elegant' })}>
            <MailIcon width={16} height={16} /> Invoice Email
          </button>
          )}
          <ExportButton kind="invoices" filters={{ from, to, search, currency, status, dueToday: dueToday ? '1' : '' }} />
          {EMAIL && (
          <button className={`elg-btn ${selectMode ? 'elg-btn-primary' : ''}`} style={{ width: 'auto', whiteSpace: 'nowrap' }} onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}>
            <CheckIcon width={15} height={15} /> {selectMode ? 'Selecting' : 'Select'}
          </button>
          )}
        </div>
        {EMAIL && (
        <button className="elg-mobile-filter-btn" title="Select invoices" onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))} style={selectMode ? { background: 'var(--elg-primary, #3F4AA0)', color: '#fff' } : undefined}>
          <CheckIcon />
        </button>
        )}
        {EMAIL && (
        <button className="elg-mobile-filter-btn" title="Default invoice email" onClick={() => openModal(<InvoiceEmailModal />, { variant: 'elegant' })}>
          <MailIcon />
        </button>
        )}
        <button
          className="elg-mobile-filter-btn"
          title="Filter"
          onClick={() => openModal(
            <MobileFilterModal
              title="Filter Invoices"
              exportKind="invoices"
              exportFilters={{ from, to, search, dueToday: dueToday ? '1' : '' }}
              fields={[
                { key: 'status', label: 'Status', allLabel: 'All Status', options: [
                  { value: 'Paid', label: 'Paid' },
                  { value: 'Pending', label: 'Pending (under 1 month)' },
                  { value: 'Overdue1', label: 'Unpaid — 1 month' },
                  { value: 'Overdue2', label: 'Unpaid — 2+ months' }
                ] },
                { key: 'currency', label: 'Currency', allLabel: 'All Currencies', options: CUSTOMER_CURRENCIES.map((cc) => ({ value: cc, label: cc })) }
              ]}
              values={{ status, currency }}
              onApply={(v) => { setStatus(v.status); setCurrency(v.currency); }}
            />,
            { variant: 'elegant' }
          )}
        >
          <FilterIcon />
        </button>
      </div>

      <div className="elg-mobile-filter-chips">
        {status && <span className="elg-mobile-filter-chip">{status}<button onClick={() => setStatus('')}>&times;</button></span>}
        {currency && <span className="elg-mobile-filter-chip">{currency}<button onClick={() => setCurrency('')}>&times;</button></span>}
      </div>

      <div className="elg-metric-grid">
        {initialLoading ? (<SkeletonMetricCards labels={['Total Invoices', 'Paid Invoices', 'Unpaid Invoices', 'Overdue Invoices']} />) : (<>
        <div className="elg-metric-card">
          <div className="elg-metric-head"><span className="elg-metric-label">Total Invoices</span><span className="elg-metric-icon"><img src="/images/todays-invoice.svg" alt="" /></span></div>
          <div className="elg-metric-value">{stats?.total ?? 0}</div>
          <div className="elg-metric-sub">Across all currencies</div>
        </div>
        <div className="elg-metric-card">
          <div className="elg-metric-head"><span className="elg-metric-label">Paid Invoices</span><span className="elg-metric-icon"><img src="/images/paid-invoices.svg" alt="" /></span></div>
          <div className="elg-metric-value">{paidCount}</div>
          <div className="elg-metric-sub">Across all currencies</div>
        </div>
        <div className="elg-metric-card">
          <div className="elg-metric-head"><span className="elg-metric-label">Unpaid Invoices</span><span className="elg-metric-icon"><img src="/images/unpaid-invoices.svg" alt="" /></span></div>
          <div className="elg-metric-value">{unpaidCount}</div>
          <div className="elg-metric-sub">Pending or overdue</div>
        </div>
        <div className="elg-metric-card">
          <div className="elg-metric-head"><span className="elg-metric-label">Overdue Invoices</span><span className="elg-metric-icon"><img src="/images/overdue-invoices.svg" alt="" /></span></div>
          <div className="elg-metric-value">{overdueCount}</div>
          <div className="elg-metric-sub">Across all currencies</div>
        </div>
        </>)}
      </div>
      <div className={`elg-mobile-cards ${refreshing ? 'elg-list-refreshing' : ''}`}>
        {initialLoading ? (<SkeletonMobileCards subtitle />) : (<>
        {total === 0 && <div className="elg-empty">No invoices match these filters.</div>}
        {pager.pageItems.map((i) => {
          const c = getCustomer(i.customerId);
          const bi = invoiceBadgeInfo(i);
          return (
            <div key={i.id} className="elg-mobile-card">
              <div className="elg-mobile-card-head" onClick={() => (selectMode ? (selectable(i) && toggleSelected(i.id)) : navigate(`/customers/${i.customerId}`))}>
                {selectMode && <input type="checkbox" className="elg-select-box" disabled={!selectable(i)} title={selectable(i) ? '' : 'Already paid'} checked={selected.has(i.id)} onChange={() => toggleSelected(i.id)} onClick={(ev) => ev.stopPropagation()} aria-label={`Select ${i.invoiceNo}`} />}
                <div>
                  <div className="elg-mobile-card-title">{c ? c.company : '—'}</div>
                  <div className="elg-mobile-card-subtitle">{i.invoiceNo}{i.version > 1 ? ` (v${i.version})` : ''}</div>
                </div>
                <div className="elg-row-actions" onClick={(ev) => ev.stopPropagation()}>
                  <button className="elg-icon-sq" title="More" onClick={() => setOpenMenuId(openMenuId === i.id ? null : i.id)}><KebabIcon width={16} height={16} /></button>
                  {openMenuId === i.id && (
                    <div className="elg-row-menu">
                      <button onClick={() => { setOpenMenuId(null); openModal(<EditInvoiceOrdersModal invoiceId={i.id} customerId={i.customerId} />, { variant: 'elegant' }); }}>
                        <PencilIcon width={14} height={14} /> Edit
                      </button>
                      <button onClick={() => { setOpenMenuId(null); handleDownload(i); }}>
                        <img src="/images/download-invoice.svg" alt="Download" width="14" height="14" /> Download
                      </button>
                      {EMAIL && (
                      <button onClick={() => { setOpenMenuId(null); handleSend(i); }}>
                        <MailIcon width={14} height={14} /> {sendLabel(i)}
                      </button>
                      )}
                      {EMAIL && (
                      <button onClick={() => { setOpenMenuId(null); openEmailModal(i); }}>
                        <MailIcon width={14} height={14} /> Email
                      </button>
                      )}
                      <button onClick={() => { setOpenMenuId(null); openBankModal(i); }}>
                        <BankIcon width={14} height={14} /> Select Bank
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="elg-mobile-card-row"><CalendarIcon width={14} height={14} />{formatDate(i.generatedDate)}</div>
              {EMAIL && <div className="elg-mobile-card-row"><MailIcon width={14} height={14} />Last sent: {lastSent(i)}</div>}
              <div className="elg-mobile-card-foot">
                <span className={`elg-badge clickable ${bi.cls}`} onClick={() => handleToggle(i)} title="Click to toggle Paid/Unpaid">{bi.label}</span>
                <span className="elg-mobile-card-price">{i.currency} {i.total.toFixed(2)}</span>
              </div>
            </div>
          );
        })}
        </>)}
      </div>

      <div className={`elg-panel elg-table-wrap ${refreshing ? 'elg-list-refreshing' : ''}`}>
        <table className="elg-table">
          <thead><tr>{selectMode && <th style={{ width: 36 }}><input type="checkbox" className="elg-select-box" checked={allSelected} onChange={toggleAll} aria-label="Select all on this page" /></th>}<th>Date</th><th>Invoice</th><th>Customer</th><th>Currency</th><th>Price</th><th>Status</th>{EMAIL && <th>Last Sent</th>}<th>Actions</th></tr></thead>
          <tbody>
            {initialLoading ? (<SkeletonRows cols={7 + (EMAIL ? 1 : 0) + (selectMode ? 1 : 0)} />) : (<>
            {total === 0 && <tr><td colSpan={7 + (EMAIL ? 1 : 0) + (selectMode ? 1 : 0)} className="elg-empty">No invoices match these filters.</td></tr>}
            {pager.pageItems.map((i) => {
              const c = getCustomer(i.customerId);
              const bi = invoiceBadgeInfo(i);
              return (
                <tr key={i.id} className={selected.has(i.id) ? 'elg-row-selected' : ''}>
                  {selectMode && <td><input type="checkbox" className="elg-select-box" disabled={!selectable(i)} title={selectable(i) ? '' : 'Already paid'} checked={selected.has(i.id)} onChange={() => toggleSelected(i.id)} aria-label={`Select ${i.invoiceNo}`} /></td>}
                  <td>{formatDate(i.generatedDate)}</td>
                  <td>{i.invoiceNo}{i.version > 1 ? ` (v${i.version})` : ''}</td>
                  <td className="clickable" onClick={() => navigate(`/customers/${i.customerId}`)}>{c ? c.company : '—'}</td>
                  <td>{i.currency}</td>
                  <td>{i.total.toFixed(2)}</td>
                  <td>
                    <span className={`elg-badge clickable ${bi.cls}`} onClick={() => handleToggle(i)} title={i.paymentNote || 'Click to toggle Paid/Unpaid'}>{bi.label}</span>
                  </td>
                  {EMAIL && <td>{lastSent(i)}</td>}
                  <td>
                    <div className="elg-row-actions">
                      {EMAIL && (
                      <button
                        className="elg-btn"
                        style={{ width: 'auto', height: 36, padding: '0 14px' }}
                        disabled={sendingId === i.id || (i.emailSentAt && i.paymentStatus === 'Completed')}
                        title={i.emailSentAt ? (i.paymentStatus === 'Completed' ? 'Already paid — no reminder needed' : 'Reply to the invoice email already sent') : 'Email this invoice to the customer'}
                        onClick={() => handleSend(i)}
                      >
                        <img src="/icons/send-invoice-email-btn.svg" alt="" /> {sendLabel(i)}
                      </button>
                      )}
                      <button className="elg-icon-sq" title="Download" onClick={() => handleDownload(i)}><img src="/images/download-invoice.svg"/></button>
                      <button className="elg-icon-sq" title="More" onClick={() => setOpenMenuId(openMenuId === i.id ? null : i.id)}><KebabIcon width={16} height={16} /></button>
                      {openMenuId === i.id && (
                        <div className="elg-row-menu">
                          <button onClick={() => { setOpenMenuId(null); openModal(<EditInvoiceOrdersModal invoiceId={i.id} customerId={i.customerId} />, { variant: 'elegant' }); }}>
                            <img width="14px" height="14px" src="/images/edit.svg"/> Edit
                          </button>
                          {EMAIL && (
                          <button onClick={() => { setOpenMenuId(null); openEmailModal(i); }}>
                            <img width="14px" height="14px" src="/icons/send-invoice-mail-btn.svg"/> Email
                          </button>
                          )}
                          <button onClick={() => { setOpenMenuId(null); openBankModal(i); }}>
                            <img width="14px" height="14px" src="/icons/send-invoice-bank-btn.svg"/> Select Bank
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            </>)}
          </tbody>
        </table>
      </div>
      <Pagination pager={pager} label="invoices" />

      {selectMode && (
        <div className="elg-bulkbar" role="region" aria-label="Bulk actions">
          <span className="elg-bulkbar-count">{bulk ? `Sending ${bulk.done} of ${bulk.total}…` : `${selected.size} selected`}</span>
          <div className="elg-bulkbar-actions">
            <button className="elg-btn" style={{ width: 'auto' }} disabled={Boolean(bulk)} onClick={exitSelectMode}>Cancel</button>
            <button className="elg-btn" style={{ width: 'auto' }} disabled={Boolean(bulk) || remindCount === 0} onClick={() => askBulkSend('remind')}>
              Send Reminders{remindCount ? ` (${remindCount})` : ''}
            </button>
            <button className="elg-btn elg-btn-primary" style={{ width: 'auto' }} disabled={Boolean(bulk) || newCount === 0} onClick={() => askBulkSend('new')}>
              <MailIcon width={15} height={15} /> Send New Emails{newCount ? ` (${newCount})` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
