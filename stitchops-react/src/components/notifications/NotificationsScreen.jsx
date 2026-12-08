import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';
import { useServerList } from '../../lib/useServerList';
import { timeAgo, formatDateTime } from '../../lib/helpers';
import Pagination from '../common/Pagination';
import { Sk } from '../common/Skeleton';
import NotificationAvatar from './NotificationAvatar';

const TYPE_LABELS = {
  new_customer: 'New customer',
  invoice_generated: 'Invoice generated',
  password_reset_request: 'Password reset',
  payout_day: 'Payout day',
  invoice_day: 'Invoice day',
  slips_ready: 'Salary slips'
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'read', label: 'Read' }
];

// Full notification history — the bell popup only shows the newest few and
// links here ("See all notifications") for everything, new and past.
export default function NotificationsScreen() {
  const {
    notifications, getEmployee, markNotificationRead, markAllNotificationsRead,
    refreshCustomers, refreshInvoices, refreshOrders
  } = useAppState();
  const { toast } = useUi();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');
  // Bumped after mark-read / mark-all so the current page refetches its rows
  // and counters. New live notifications also change `version` (via the
  // shared list's newest id) and refresh the page automatically.
  const [refreshKey, setRefreshKey] = useState(0);

  const { items, total, initialLoading, refreshing, error, pager, extra } = useServerList(
    '/notifications',
    { filter: filter === 'all' ? '' : filter },
    {
      storageKey: 'elg.pageSize.notifications',
      // Refetch when this page marks something read, when a new notification
      // arrives (newest id), or when the bell's popup marks things read
      // (unread count) — so both views always agree.
      version: `${refreshKey}:${notifications[0]?.id ?? ''}:${notifications.filter((n) => !n.read).length}`
    }
  );
  const counts = extra.counts || { all: 0, unread: 0, read: 0 };

  async function openNotification(n) {
    if (!n.read) {
      try {
        await markNotificationRead(n.id);
        setRefreshKey((v) => v + 1);
      } catch { /* the destination page can still open */ }
    }
    // The record behind this notification may be newer than whatever this tab
    // last fetched — refresh it first so the destination isn't stale.
    try {
      if (n.type === 'new_customer') await refreshCustomers();
      if (n.type === 'invoice_generated') await Promise.all([refreshInvoices(), refreshOrders()]);
    } catch { /* ignore */ }
    if (n.link) navigate(n.link);
  }

  async function handleMarkAll() {
    try {
      await markAllNotificationsRead();
      setRefreshKey((v) => v + 1);
      toast('All notifications marked as read.');
    } catch (e) {
      toast(e.message);
    }
  }

  return (
    <div className="elg-page">
      <div className="elg-crumbs">
        <span className="elg-crumb-pill" style={{ cursor: 'pointer' }} onClick={() => navigate('/dashboard')}>Dashboard</span>
        <span className="elg-crumb-sep">/</span>
        <span className="elg-crumb-current">Notifications</span>
      </div>

      <div className="elg-page-head">
        <div>
          <div className="elg-page-title">Notifications</div>
          <div className="elg-page-sub">
            {counts.all} notification{counts.all === 1 ? '' : 's'}
            {counts.unread > 0 ? ` · ${counts.unread} unread` : ''}
          </div>
        </div>
        {counts.unread > 0 && (
          <button className="elg-btn elg-btn-ghost" style={{ width: 'auto', whiteSpace: 'nowrap' }} onClick={handleMarkAll}>
            Mark all read
          </button>
        )}
      </div>

      <div className="elg-panel elg-notif-page">
        <div className="elg-notif-page-tabs">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              className={`elg-notif-tab ${filter === f.key ? 'active' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              {counts[f.key] > 0 && <span>{counts[f.key]}</span>}
            </button>
          ))}
        </div>

        {initialLoading ? (
          <div className="elg-notif-page-list">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="elg-notif-row elg-notif-page-row" key={i}>
                <span className="elg-notif-avatar elg-notif-avatar-fallback" />
                <span className="elg-notif-text" style={{ flex: 1 }}>
                  <Sk w="70%" h={12} />
                  <Sk w="30%" h={9} style={{ marginTop: 6 }} />
                </span>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="elg-notif-page-empty">{error.message}</div>
        ) : items.length === 0 ? (
          <div className="elg-notif-page-empty">
            {filter === 'unread' ? 'No unread notifications.' : filter === 'read' ? 'No read notifications.' : 'No notifications yet.'}
          </div>
        ) : (
          <div className={`elg-notif-page-list ${refreshing ? 'elg-list-refreshing' : ''}`}>
            {items.map((n) => (
              <div
                key={n.id}
                className={`elg-notif-row elg-notif-page-row ${n.read ? '' : 'unread'}`}
                onClick={() => openNotification(n)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNotification(n); } }}
              >
                <NotificationAvatar employee={n.employeeId ? getEmployee(n.employeeId) : null} />
                <span className="elg-notif-text">
                  <span className="elg-notif-message">{n.message}</span>
                  <span className="elg-notif-time">
                    {TYPE_LABELS[n.type] && <span className="elg-notif-type">{TYPE_LABELS[n.type]}</span>}
                    <span>{timeAgo(n.createdAt)}</span>
                    <span className="elg-notif-abs-time" title={formatDateTime(n.createdAt)}>
                      · {formatDateTime(n.createdAt)}
                    </span>
                  </span>
                </span>
                {!n.read && <span className="elg-notif-dot" />}
              </div>
            ))}
          </div>
        )}
      </div>

      <Pagination pager={pager} label="notifications" />
    </div>
  );
}
