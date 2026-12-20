import { SYMIcon } from '../../lib/constants';
import { fmt, commissionAmt } from '../../lib/helpers';
import { SkeletonMetricCards } from './Skeleton';

// Order requested by the business: USD, AUD, EUR, GBP.
const EARNINGS_CURRENCIES = ['USD', 'AUD', 'EUR', 'GBP'];

// Four boxes above a salesperson's earnings table: big font is the total
// order price in that currency, small grey line below is their commission.
export default function EarningsCurrencyCards({ orders, loading = false }) {
  if (loading) {
    return <SkeletonMetricCards labels={EARNINGS_CURRENCIES.map((cc) => `Total Orders · ${cc}`)} subs={[1, 1, 1, 1]} />;
  }

  const totals = {};
  orders.forEach((o) => {
    if (!o.currency) return;
    if (!totals[o.currency]) totals[o.currency] = { price: 0, commission: 0 };
    totals[o.currency].price += Number(o.price) || 0;
    totals[o.currency].commission += commissionAmt(o) || 0;
  });

  return (
    <div className="elg-metric-grid" style={{ marginBottom: 16 }}>
      {EARNINGS_CURRENCIES.map((cc) => {
        const t = totals[cc] || { price: 0, commission: 0 };
        return (
          <div className={`elg-metric-card elg-ccy-${cc}`} key={cc}>
            <div className="elg-metric-head">
              <span className="elg-metric-label">Total Orders · {cc}</span>
              <span className="elg-metric-icon"><img src={SYMIcon[cc]} alt="" /></span>
            </div>
            <div className="elg-metric-value">{fmt(t.price, cc)}</div>
            <div className="elg-metric-sub">Commission: {fmt(t.commission, cc)}</div>
          </div>
        );
      })}
    </div>
  );
}
