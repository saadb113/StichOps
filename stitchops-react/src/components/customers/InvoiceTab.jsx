import { useState } from 'react';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';
import { fmt, commissionAmt, bankAccountLines, guessInvoicePrefix, formatSlipNo } from '../../lib/helpers';
import { PencilIcon, DownloadIcon } from '../icons/Icon';
import OrderFormModal from '../orders/OrderFormModal';
import SelectBankAccountModal from './SelectBankAccountModal';
import { downloadInvoicePdf } from '../../lib/invoicePdf';
import { karachiNow } from '../../lib/constants';

function InvoiceTabSales({ customer, orders }) {
  const completed = orders.filter((o) => o.status === 'Completed');
  if (!completed.length) {
    return <div className="elg-panel"><div className="elg-empty">No invoiced activity yet — monthly totals for {customer.company} will appear here once orders are completed.</div></div>;
  }
  const byMonth = {};
  completed.forEach((o) => {
    const month = o.date.slice(0, 7);
    if (!byMonth[month]) byMonth[month] = [];
    byMonth[month].push(o);
  });
  const months = Object.keys(byMonth).sort().reverse();

  return (
    <div className="elg-panel elg-table-wrap">
      <table className="elg-table">
        <thead><tr><th>Month</th><th>Orders</th><th>Invoice Total</th><th>Commission %</th><th>Your Commission</th></tr></thead>
        <tbody>
          {months.map((month) => {
            const mOrders = byMonth[month];
            const totals = {}; const commTotals = {};
            mOrders.forEach((o) => { totals[o.currency] = (totals[o.currency] || 0) + o.price; commTotals[o.currency] = (commTotals[o.currency] || 0) + commissionAmt(o); });
            const rates = [...new Set(mOrders.map((o) => o.commissionRate))];
            const rateStr = rates.length === 1 ? rates[0] + '%' : rates.map((r) => r + '%').join(' / ');
            const monthLabel = new Date(month + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
            return (
              <tr key={month}>
                <td>{monthLabel}</td>
                <td>{mOrders.length}</td>
                <td>{Object.entries(totals).map(([cc, v]) => fmt(v, cc)).join(' + ')}</td>
                <td>{rateStr}</td>
                <td>{Object.entries(commTotals).map(([cc, v]) => fmt(v, cc)).join(' + ')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ padding: '12px 12px', fontSize: 11.5, color: 'var(--elg-ink-3)' }}>
        Totals only — order-level detail and invoice downloads are only available to admin.
      </div>
    </div>
  );
}

export default function InvoiceTab({ customer, orders }) {
  const { isAdmin, company, bankAccounts, updateCustomer } = useAppState();
  const { openModal, toast } = useUi();
  const [editMode, setEditMode] = useState(false);

  if (!isAdmin) return <InvoiceTabSales customer={customer} orders={orders} />;

  const draft = orders.filter((o) => !o.invoiced && o.status === 'Completed');
  if (!draft.length) {
    return <div className="elg-panel"><div className="elg-empty">Nothing to invoice — all completed orders for {customer.company} have already been invoiced. Complete a pending order or add a new one.</div></div>;
  }
  const total = draft.reduce((s, o) => s + o.price, 0);
  const commTotal = draft.reduce((s, o) => s + commissionAmt(o), 0);
  // customer.preferredBankAccountId (saved in the database) overrides the
  // currency auto-match once admin picks one explicitly from this tab —
  // this is also the default that seeds the real invoice once it's
  // auto-generated next month (see monthlyInvoicing.js).
  const bankAccount = customer.preferredBankAccountId
    ? bankAccounts.find((a) => a.id === customer.preferredBankAccountId)
    : bankAccounts.find((a) => a.currency === customer.currency);

  async function handleSelectBank(bankAccountId) {
    try {
      await updateCustomer(customer.id, { preferredBankAccountId: bankAccountId });
    } catch (e) {
      toast(e.message);
    }
  }

  function editOrder(o) {
    openModal(<OrderFormModal customerId={o.customerId} order={o} />, { variant: 'elegant' });
  }

  const now = karachiNow();
  // UTC midnight so it stays the 1st when turned into 'YYYY-MM-DD' below.
  const nextRunDate = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 1));
  const nextRunLabel = nextRunDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

  // Previewing what next month's auto-invoice will actually look like — so
  // the "covered month" derivation (helpers.coveredMonthLabel expects a
  // generatedDate and subtracts a month from it) needs the real future
  // generation date, not today, or the period label would be off by one.
  function handleDownload() {
    const prefix = customer.invoicePrefix || guessInvoicePrefix(customer.company, customer.name);
    const seq = customer.nextInvoiceSeq || 1;
    const draftInvoice = {
      invoiceNo: formatSlipNo(prefix, seq),
      version: 1,
      generatedDate: nextRunDate.toISOString().slice(0, 10),
      total,
      currency: customer.currency
    };
    downloadInvoicePdf({ invoice: draftInvoice, customer, company, orders: draft, bankAccount });
  }

  return (
    <>
      <div className="elg-badge elg-badge-pending-pay" style={{ marginBottom: 14 }}>Draft &middot; will be auto-invoiced on {nextRunLabel}</div>
      <div className="elg-invoice-doc">
        <div className="idr">
          <div>
            <img src="/images/elegant-design-icon.png" width="34" height="36" style={{ marginBottom: '8px' }} />
            <div style={{ maxWidth: '150px' }} className="meta">{company.address}</div></div>
          <div style={{ textAlign: 'right' }}>
            <div className="meta">Bill to: {customer.customerCode || '—'}</div>
            <div className="company-name">{customer.company}</div>
            {customer.address && <div className="meta">{customer.address}</div>}
            {(customer.zip || customer.country) && (
              <div className="meta">{[customer.zip, customer.country].filter(Boolean).join(', ')}</div>
            )}
          </div>
        </div>
        <table className="elg-table">
          <thead><tr><th>Order</th><th>Date</th><th style={{ textAlign: 'right' }}>Price</th>{editMode && <th></th>}</tr></thead>
          <tbody>
            {draft.map((o) => (
              <tr key={o.id}>
                <td>{o.name}</td><td>{o.date}</td><td style={{ textAlign: 'right' }}>{fmt(o.price, o.currency)}</td>
                {editMode && (
                  <td className="elg-edit-btn"><button className="elg-icon-sq" onClick={() => editOrder(o)} title="Edit"><img src="/images/edit.svg" alt="Edit Icon" width={14} height={14} /></button></td>
                )}
              </tr>
            ))}
            <tr className="elg-invoice-total-row"><td colSpan={2}>Total</td><td style={{ textAlign: 'right' }}>{fmt(total, customer.currency)}</td>{editMode && <td></td>}</tr>
          </tbody>
        </table>
        <div className="elg-bank-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong>Payment Details</strong>
            <button
              type="button"
              className="elg-btn elg-btn-primary"
              style={{ width: 'auto', padding: '4px 12px', fontSize: 12 }}
              onClick={() => openModal(<SelectBankAccountModal selectedId={bankAccount?.id} onSelect={handleSelectBank} />, { variant: 'elegant' })}
            >
              {bankAccount ? 'Change Account' : 'Select Account'}
            </button>
          </div>
          {bankAccount ? (
            bankAccountLines(bankAccount).length ? (
              bankAccountLines(bankAccount).map((line) => (
                <div key={line.label}>{line.label}: {line.value}</div>
              ))
            ) : (
              <>
                {bankAccount.accountName}<br />
                {bankAccount.accountNo}
              </>
            )
          ) : (
            <span>No {customer.currency} bank account on file.</span>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ fontSize: 14, color: 'var(--elg-ink-2)' }}>
          {customer.salesperson
            ? <>Commission for {customer.salesperson} on this invoice: <strong style={{ color: 'var(--elg-ink)', fontWeight: 500 }}>{fmt(commTotal, customer.currency)}</strong></>
            : <>No salesperson assigned — this account is company-owned.</>}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {editMode ? (
            <>
              <button className="elg-btn" style={{ width: 'auto' }} onClick={() => setEditMode(false)}>Cancel</button>
              <button className="elg-btn elg-btn-primary" style={{ width: 'auto' }} onClick={() => setEditMode(false)}>Save Changes</button>
            </>
          ) : (
            <>
              <button className="elg-btn" style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={handleDownload}>
                <DownloadIcon width={13} height={13} /> Download Invoice
              </button>
              <button className="elg-btn" style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setEditMode(true)}>
                <PencilIcon width={13} height={13} /> Edit Orders
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
