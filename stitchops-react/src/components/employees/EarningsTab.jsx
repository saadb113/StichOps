import { Fragment, useState } from 'react';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';
import { fmt, commissionAmt, convertToDefault, sumConvertedToDefault } from '../../lib/helpers';
import { ChevronDownIcon } from '../icons/Icon';
import EditSlipOrdersModal from './EditSlipOrdersModal';
import EarningsCurrencyCards from '../common/EarningsCurrencyCards';
import RangeDateField from '../common/RangeDateField';
import { karachiToday } from '../../lib/constants';

// Default to the current month (Karachi time), same as the salesperson's
// Current Earnings tab, so both views open on the same date range.
function currentMonthRange() {
  const today = karachiToday();
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

export default function EarningsTab({ employee: e, orders: os }) {
  const { getCustomer, company, currencyRates, toggleCustomerEarningsPaid } = useAppState();
  const { openModal, toast } = useUi();
  const defaultCurrency = company?.defaultCurrency || 'PKR';
  const [expandedId, setExpandedId] = useState(null);
  // Same date-range control and current-month default as the salesperson's
  // Current Earnings tab; clearing it (×) shows all-time again.
  const initialRange = currentMonthRange();
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const isSales = e.role === 'Salesperson';

  if (!os.length) {
    return (
      <div className="elg-panel" style={{ padding: '40px 20px', textAlign: 'center' }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--elg-ink)', marginBottom: 4 }}>No completed orders yet</div>
        <div style={{ fontSize: 13, color: 'var(--elg-ink-3)' }}>Earnings will be listed here once linked orders are completed.</div>
      </div>
    );
  }

  // RangeDateField sets `to: null` between the first and second calendar tap.
  // Only apply the filter once both ends of the range are chosen, otherwise a
  // half-picked range (e.g. "20 Dec – …") would hide every order before that day.
  const hasRange = Boolean(from && to);
  const filteredOs = hasRange
    ? os.filter((o) => o.date >= from && o.date <= to)
    : os;

  const byCust = {};
  filteredOs.forEach((o) => {
    if (!byCust[o.customerId]) byCust[o.customerId] = [];
    byCust[o.customerId].push(o);
  });

  async function handleToggle(custId) {
    try {
      await toggleCustomerEarningsPaid(e.id, custId);
      const cust = getCustomer(Number(custId));
      toast('Status updated for ' + (cust?.company || 'customer') + '.');
    } catch (err) {
      toast(err.message);
    }
  }

  function orderAmount(o) {
    if (isSales) return { amt: commissionAmt(o), cc: o.currency };
    return { amt: o.productionCost, cc: o.productionCostCurrency || o.currency };
  }

  return (
    <>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 12, flexWrap: 'wrap', marginBottom: 12
      }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--elg-ink)' }}>
          Completed orders <span style={{ fontWeight: 400, color: 'var(--elg-ink-3)' }}>({filteredOs.length})</span>
        </div>
        <RangeDateField
          from={from}
          to={to}
          onChange={(r) => { setFrom(r.from); setTo(r.to); }}
          align="right"
        />
      </div>
      {isSales && <EarningsCurrencyCards orders={filteredOs} />}
      <div className="elg-panel employeeList">
        <div className="elg-mobile-cards">
          {filteredOs.length === 0 && <div className="elg-empty" style={{ padding: '28px 16px' }}>No completed orders in this date range.</div>}
          {Object.entries(byCust).map(([custId, cOrders]) => {
            const cust = getCustomer(Number(custId));
            const totals = {};
            const invoiceTotals = {};
            cOrders.forEach((o) => {
              const { amt, cc } = orderAmount(o);
              totals[cc] = (totals[cc] || 0) + amt;
              invoiceTotals[o.currency] = (invoiceTotals[o.currency] || 0) + (Number(o.price) || 0);
            });
            const invoiceStr = Object.entries(invoiceTotals).map(([cc, v]) => fmt(v, cc)).join(' + ');
            const converted = sumConvertedToDefault(totals, currencyRates, defaultCurrency);
            const totalStr = converted == null ? '—' : fmt(converted, defaultCurrency);
            const nativeStr = Object.entries(totals).map(([cc, v]) => fmt(v, cc)).join(' + ');
            const expanded = expandedId === custId;
            return (
              <div key={custId} className="elg-mobile-card">
                <div className="elg-mobile-card-head clickable" onClick={() => setExpandedId(expanded ? null : custId)}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ChevronDownIcon width={13} height={13} style={{ transform: expanded ? 'rotate(180deg)' : 'none', color: 'var(--elg-ink-3)', flexShrink: 0 }} />
                    <span className="elg-mobile-card-title">{cust?.company || 'Unknown Customer'}</span>
                  </span>
                  <button
                    className="elg-icon-sq"
                    onClick={(ev) => { ev.stopPropagation(); openModal(<EditSlipOrdersModal ctx={{ type: 'earnings', employeeId: e.id, customerId: Number(custId) }} />, { variant: 'elegant' }); }}
                    title="Edit"
                  >
                    <img src="/icons/pencil-icon.svg" alt="" />
                  </button>
                </div>
                <div className="elg-mobile-card-row">{cOrders.length} order{cOrders.length === 1 ? '' : 's'}</div>
                {isSales && <div className="elg-mobile-card-row">Invoice Total: {invoiceStr}</div>}
                {isSales && <div className="elg-mobile-card-row">{nativeStr}</div>}
                <div className="elg-mobile-card-foot">
                  <span className="elg-mobile-card-row" style={{ marginBottom: 0 }}>{isSales ? 'In ' + defaultCurrency : ''}</span>
                  <span className="elg-mobile-card-price">{totalStr}</span>
                </div>
                {expanded && cOrders.map((o) => {
                  const { amt, cc } = orderAmount(o);
                  const orderConverted = convertToDefault(amt, cc, currencyRates, defaultCurrency);
                  return (
                    <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0 22px', borderTop: '1px solid var(--elg-line)', marginTop: 8, color: 'var(--elg-ink-3)', fontSize: 13 }}>
                      <span>{o.name}</span>
                      <span>{isSales ? `${fmt(amt, cc)} · ${orderConverted == null ? '—' : fmt(orderConverted, defaultCurrency)}` : (orderConverted == null ? '—' : fmt(orderConverted, defaultCurrency))}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="elg-table-wrap">
        <table className="elg-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Orders</th>
              {isSales && <th>Invoice Total</th>}
              <th>Total Commission</th>
              {isSales && <th>Commission in {defaultCurrency}</th>}
              <th style={{minWidth : "150px"}}>Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredOs.length === 0 && (
              <tr>
                <td colSpan={isSales ? 6 : 4} className="elg-empty">No completed orders in this date range.</td>
              </tr>
            )}
            {Object.entries(byCust).map(([custId, cOrders]) => {
              const cust = getCustomer(Number(custId));
              const totals = {};
              const invoiceTotals = {};
              let allPaid = true;
              cOrders.forEach((o) => {
                const { amt, cc } = orderAmount(o);
                totals[cc] = (totals[cc] || 0) + amt;
                invoiceTotals[o.currency] = (invoiceTotals[o.currency] || 0) + (Number(o.price) || 0);
                const paid = isSales ? o.commissionPaid : o.productionPaid;
                if (!paid) allPaid = false;
              });
              const invoiceStr = Object.entries(invoiceTotals).map(([cc, v]) => fmt(v, cc)).join(' + ');
              const converted = sumConvertedToDefault(totals, currencyRates, defaultCurrency);
              const totalStr = converted == null ? '—' : fmt(converted, defaultCurrency);
              const nativeStr = Object.entries(totals).map(([cc, v]) => fmt(v, cc)).join(' + ');
              const expanded = expandedId === custId;
              return (
                <Fragment key={custId}>
                  <tr className={`clickable elg-earnings-parent-row ${expanded ? 'expanded' : ''}`} onClick={() => setExpandedId(expanded ? null : custId)}>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <ChevronDownIcon width={13} height={13} style={{ transform: expanded ? 'rotate(180deg)' : 'none', color: 'var(--elg-ink-3)', flexShrink: 0 }} />
                        {cust?.company || 'Unknown Customer'}
                      </span>
                    </td>
                    <td>{cOrders.length}</td>
                    {isSales && <td>{invoiceStr}</td>}
                    <td>{isSales ? nativeStr : totalStr}</td>
                    {isSales && <td>{totalStr}</td>}
                    <td>
                      <button
                        className="elg-btn elg-btn-sm earnings-action-btn"
                        onClick={(ev) => { ev.stopPropagation(); openModal(<EditSlipOrdersModal ctx={{ type: 'earnings', employeeId: e.id, customerId: Number(custId) }} />, { variant: 'elegant' }); }}
                      >
                        <img src="/icons/pencil-icon.svg" alt="" />
                      </button>
                    </td>
                  </tr>
                  {expanded && cOrders.map((o, idx) => {
                    const { amt, cc } = orderAmount(o);
                    const orderConverted = convertToDefault(amt, cc, currencyRates, defaultCurrency);
                    const isLast = idx === cOrders.length - 1;
                    return (
                      <tr key={o.id} className={`elg-earnings-order-row ${isLast ? 'elg-earnings-order-last' : ''}`}>
                        <td style={{ paddingLeft: 34, color: 'var(--elg-ink-1)' }}>{o.name}</td>
                        <td></td>
                        {isSales && <td style={{ color: 'var(--elg-ink-1)' }}>{fmt(o.price, o.currency)}</td>}
                        <td style={{ color: 'var(--elg-ink-1)' }}>{isSales ? fmt(amt, cc) : (orderConverted == null ? '—' : fmt(orderConverted, defaultCurrency))}</td>
                        {isSales && <td style={{ color: 'var(--elg-ink-1)' }}>{orderConverted == null ? '—' : fmt(orderConverted, defaultCurrency)}</td>}
                        <td></td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
      <div className="elg-panel-foot">
        Grouped by customer — click a row to see individual orders, or the <span>edit icon</span> to adjust them. Changes here also update the Reports commission summary
      </div>
    </>
  );
}
