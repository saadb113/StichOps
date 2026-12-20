import { Fragment, useState } from 'react';
import { useAppState } from '../../store/AppStateContext';
import { fmt, ordersForEmployee, commissionAmt, convertToDefault } from '../../lib/helpers';
import { karachiToday } from '../../lib/constants';
import { SkeletonRows } from '../common/Skeleton';
import RangeDateField from '../common/RangeDateField';
import Pagination, { usePagination } from '../common/Pagination';
import EarningsCurrencyCards from '../common/EarningsCurrencyCards';

// Current Earnings defaults to this month (Karachi time), not all history.
function currentMonthRange() {
  const today = karachiToday();
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

function EarningsIcon({ active }) {
  const c = active ? '#fff' : '#737373';
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M1.98993 6.8032C2.16966 6.58371 2.25953 6.47397 2.34685 6.50525C2.43416 6.53652 2.4339 6.68877 2.43338 6.99328C2.43337 6.99713 2.43337 7.00099 2.43337 7.00484C2.43337 10.6286 5.37103 13.5663 8.99483 13.5663C8.99869 13.5663 9.00254 13.5663 9.0064 13.5663C9.3109 13.5658 9.46316 13.5655 9.49443 13.6528C9.5257 13.7401 9.41596 13.83 9.19648 14.0097C8.31347 14.7328 7.18448 15.1667 5.95415 15.1667C3.12582 15.1667 0.833008 12.8739 0.833008 10.0455C0.833008 8.8152 1.26687 7.68621 1.98993 6.8032Z" fill={c} />
      <path d="M3.5 6.66634C3.5 3.44468 6.11167 0.833008 9.33333 0.833008C12.555 0.833008 15.1667 3.44468 15.1667 6.66634C15.1667 9.888 12.555 12.4997 9.33333 12.4997C6.11167 12.4997 3.5 9.888 3.5 6.66634Z" fill={c} />
    </svg>
  );
}

function HistoryIcon({ active }) {
  const c = active ? '#fff' : '#737373';
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M12.6344 5.73739L14.3078 5.63551C13.1083 2.46952 9.66434 0.666284 6.30661 1.56284C2.73033 2.51775 0.606095 6.17372 1.56199 9.72869C2.51788 13.2837 6.19193 15.3914 9.76821 14.4365C12.4235 13.7275 14.2784 11.5294 14.6663 8.98926" stroke={c} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 5.33301V7.99967L9.33333 9.33301" stroke={c} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CurrentEarningsPanel({ emp, os }) {
  const { getCustomer, company, currencyRates, dataLoading } = useAppState();
  const defaultCurrency = company?.defaultCurrency || 'PKR';
  const isSales = emp.role === 'Salesperson';
  const earningLabel = isSales ? 'Commission' : 'Production';
  const earnAmt = (o) => (isSales ? commissionAmt(o) : (o.productionCost || 0));
  const earnCcy = (o) => (isSales ? o.currency : (o.productionCostCurrency || o.currency));
  const isPaid = (o) => (isSales ? o.commissionPaid : o.productionPaid);

  // Salespeople only earn commission on completed orders. Designers see every
  // order assigned to them and use the Status column to distinguish work still
  // in progress from completed work.
  const completedOs = os.filter((o) => o.status === 'Completed');
  const tableOs = isSales ? completedOs : os;

  // Current Earnings defaults to the current month so previous months' orders
  // don't inflate the earnings table or the Slip Preview. The range can still
  // be changed (or cleared) with the calendar.
  const initialRange = currentMonthRange();
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const filteredOs = tableOs.filter((o) => (!from || o.date >= from) && (!to || o.date <= to));

  // The Slip Preview follows the selected range and only counts completed,
  // unpaid orders — in-progress work never enters the preview.
  const unpaidReady = filteredOs.filter((o) => o.status === 'Completed' && !isPaid(o));

  let unpaidTotalCombined = 0;
  let hasUnknownRate = false;
  unpaidReady.forEach((o) => {
    const converted = convertToDefault(earnAmt(o), earnCcy(o), currencyRates, defaultCurrency);
    if (converted == null) hasUnknownRate = true;
    else unpaidTotalCombined += converted;
  });

  const byCust = {};
  filteredOs.forEach((o) => { if (!byCust[o.customerId]) byCust[o.customerId] = []; byCust[o.customerId].push(o); });
  const custEntries = Object.entries(byCust);
  // Salespeople see one row per customer (with order count and invoice total);
  // designers see one row per completed order, showing only their production.
  const pagerItems = isSales ? custEntries : filteredOs;
  const pager = usePagination(pagerItems, {
    storageKey: isSales ? 'elg.pageSize.myEarnings' : 'elg.pageSize.myProduction',
    resetKey: `${from}|${to}`
  });

  return (
    <>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 12, flexWrap: 'wrap', marginBottom: 12
      }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--elg-ink)' }}>
          {isSales ? 'Completed orders' : 'Orders'} <span style={{ fontWeight: 400, color: 'var(--elg-ink-3)' }}>({filteredOs.length})</span>
        </div>
        <RangeDateField
          from={from}
          to={to}
          onChange={(r) => { setFrom(r.from); setTo(r.to); }}
          align="right"
        />
      </div>

      {isSales && <EarningsCurrencyCards orders={filteredOs} loading={dataLoading && filteredOs.length === 0} />}

      <div className="elg-panel" style={{ marginBottom: 20 }}>
        <div className="elg-table-wrap">
          <table className="elg-table">
            <thead>
              {isSales
                ? <tr><th>Customer</th><th>Orders</th><th>Invoice Total</th><th>Total Commission</th><th>Commission in {defaultCurrency}</th></tr>
                : <tr><th>Order</th><th>Status</th><th>Production</th></tr>}
            </thead>
            <tbody>
              {dataLoading && pagerItems.length === 0 && <SkeletonRows cols={isSales ? 5 : 3} rows={4} />}
              {!dataLoading && pagerItems.length === 0 && (
                <tr>
                  <td colSpan={isSales ? 5 : 3} className="elg-empty">
                    {isSales
                      ? (from || to ? 'No completed orders in this date range.' : 'No completed orders in this view.')
                      : (from || to ? 'No orders in this date range.' : 'No orders in this view.')}
                  </td>
                </tr>
              )}
              {isSales ? pager.pageItems.map(([custId, cOrders]) => {
                const cust = getCustomer(Number(custId));
                const totals = {}; const commTotals = {}; const rate = cOrders[0]?.commissionRate;
                let earnTotal = 0; let earnUnknown = false;
                cOrders.forEach((o) => {
                  totals[o.currency] = (totals[o.currency] || 0) + o.price;
                  commTotals[o.currency] = (commTotals[o.currency] || 0) + commissionAmt(o);
                  const converted = convertToDefault(earnAmt(o), earnCcy(o), currencyRates, defaultCurrency);
                  if (converted == null) earnUnknown = true;
                  else earnTotal += converted;
                });
                return (
                  <tr key={custId}>
                    <td>{cust ? cust.company : '—'}</td>
                    <td>{cOrders.length}</td>
                    <td>{Object.entries(totals).map(([cc, v]) => fmt(v, cc)).join(' + ')}</td>
                    <td>{Object.entries(commTotals).map(([cc, v]) => fmt(v, cc)).join(' + ')}</td>
                    <td>{earnUnknown ? '—' : fmt(earnTotal, defaultCurrency)} {rate != null && <span className="elg-comm-pct">({rate}%)</span>}</td>
                  </tr>
                );
              }) : pager.pageItems.map((o) => {
                const converted = convertToDefault(earnAmt(o), earnCcy(o), currencyRates, defaultCurrency);
                const completed = o.status === 'Completed';
                return (
                  <tr key={o.id}>
                    <td>{o.name}</td>
                    <td>
                      <span className={`elg-badge ${completed ? 'elg-badge-completed' : 'elg-badge-inprogress'}`}>
                        {completed ? 'Completed' : 'In Progress'}
                      </span>
                    </td>
                    <td>{converted == null ? '—' : fmt(converted, defaultCurrency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination pager={pager} label={isSales ? 'customers' : 'orders'} />
      </div>

      <div className="elg-panel">
        <div style={{ padding: '18px 0 0' }}>
          <div className="elg-section-title" style={{ marginBottom: 14 }}>Slip Preview</div>
        </div>
        <table className="elg-table">
          <thead><tr><th>Order</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            <tr><td>Base Salary</td><td style={{ textAlign: 'right' }}>{fmt(emp.baseSalary, defaultCurrency)}</td></tr>
            <tr><td>Total {earningLabel}</td><td style={{ textAlign: 'right' }}>{hasUnknownRate ? '—' : fmt(unpaidTotalCombined, defaultCurrency)}</td></tr>
            <tr><td style={{ fontWeight: 700, color: 'var(--elg-ink)' }}>Total</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{hasUnknownRate ? '—' : fmt(emp.baseSalary + unpaidTotalCombined, defaultCurrency)}</td></tr>
          </tbody>
        </table>
        <div style={{ padding: '14px 20px', fontSize: 12.5, color: 'var(--elg-ink-3)' }}>
          Your admin approves and generates the official slip on your payout day.
        </div>
      </div>
    </>
  );
}

function SlipHistoryPanel({ emp }) {
  const { payslips, dataLoading } = useAppState();
  const [openSlipId, setOpenSlipId] = useState(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const allSlips = payslips.filter((s) => s.employeeId === emp.id).sort((a, b) => b.id - a.id);
  const slips = allSlips.filter((s) => (!from || s.approvedDate >= from) && (!to || s.approvedDate <= to));
  const pager = usePagination(slips, { storageKey: 'elg.pageSize.mySlipHistory', resetKey: `${from}|${to}` });

  if (dataLoading && !allSlips.length) {
    return (
      <div className="elg-panel elg-table-wrap">
        <table className="elg-table">
          <thead><tr><th>Slip</th><th>Date</th><th>Total</th></tr></thead>
          <tbody><SkeletonRows cols={3} rows={4} /></tbody>
        </table>
      </div>
    );
  }

  if (!allSlips.length) {
    return (
      <div className="elg-panel" style={{ padding: '40px 20px', textAlign: 'center' }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--elg-ink)', marginBottom: 4 }}>No slips yet</div>
        <div style={{ fontSize: 13, color: 'var(--elg-ink-3)' }}>Your approved salary slips will appear here.</div>
      </div>
    );
  }

  return (
    <div className="elg-panel">
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 12, flexWrap: 'wrap', paddingBottom: 12, borderBottom: '1px solid var(--elg-line)', marginBottom: 4
      }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--elg-ink)' }}>
          Slip history <span style={{ fontWeight: 400, color: 'var(--elg-ink-3)' }}>({slips.length})</span>
        </div>
        <RangeDateField
          from={from}
          to={to}
          onChange={(r) => { setFrom(r.from); setTo(r.to); }}
          align="right"
        />
      </div>

      {slips.length === 0 ? (
        <div className="elg-empty" style={{ padding: '28px 16px' }}>No salary slips in this date range.</div>
      ) : (<>
        <div className="elg-table-wrap">
          <table className="elg-table">
            <thead><tr><th>Slip</th><th>Date</th><th>Total</th></tr></thead>
            <tbody>
              {pager.pageItems.map((s) => {
                const open = openSlipId === s.id;
                return (
                  <Fragment key={s.id}>
                    <tr className="clickable" onClick={() => setOpenSlipId(open ? null : s.id)}>
                      <td>{s.slipNo}</td>
                      <td>{s.approvedDate}</td>
                      <td>{fmt(s.total, s.currency)}</td>
                    </tr>
                    {open && (
                      <tr>
                        <td colSpan={3} style={{ padding: 0 }}>
                          <div style={{ padding: '12px 16px 16px', borderRadius : "8px ",border: "1px solid #E8E8E8" }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                              <strong style={{ fontFamily: 'var(--elg-font-serif)', fontSize: 14, color: 'var(--elg-ink)' }}>{s.slipNo}</strong>
                              <span style={{ fontSize: 12.5, color: 'var(--elg-ink-3)' }}>Approved on {s.approvedDate}</span>
                            </div>
                            <div className="elg-kv" style={{paddingTop : 10}}>
                              <div className="elg-kv-row"><span className="k">Base Salary</span><span className="v">{fmt(s.baseSalary || 0, s.currency)}</span></div>
                              <div className="elg-kv-row"><span className="k">Total Commission</span><span className="v">{fmt(s.commission != null ? s.commission : (s.total - (s.baseSalary || 0)), s.currency)}</span></div>
                              <div className="elg-kv-row"><span className="k" style={{ fontWeight: 500, color: 'var(--elg-ink)', fontSize : 14 }}>Total</span><span className="v" style={{ fontWeight: 700 }}>{fmt(s.total, s.currency)}</span></div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination pager={pager} label="salary slips" />
      </>)}
    </div>
  );
}

export default function MyPayslip() {
  const { currentEmployee: emp, orders, customers } = useAppState();
  const [tab, setTab] = useState('earnings');

  const os = ordersForEmployee(orders, customers, emp).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="elg-page">
      <div className="elg-page-head">
        <div>
          <div className="elg-page-title">Payslip</div>
          <div className="elg-page-sub">Your commission and salary history</div>
        </div>
      </div>

      <div className="elg-tabs" style={{ marginBottom: 18 }}>
        <div className={`elg-tab ${tab === 'earnings' ? 'active' : ''}`} onClick={() => setTab('earnings')}>
          <EarningsIcon active={tab === 'earnings'} /> Current Earnings
        </div>
        <div className={`elg-tab ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>
          <HistoryIcon active={tab === 'history'} /> Slip History
        </div>
      </div>

      {tab === 'earnings' ? <CurrentEarningsPanel emp={emp} os={os} /> : <SlipHistoryPanel emp={emp} />}
    </div>
  );
}
