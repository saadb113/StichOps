import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../store/AppStateContext';
import { timeAgo } from '../../lib/helpers';
import NotificationAvatar from '../notifications/NotificationAvatar';
import Avatar from '../common/Avatar';
import { MenuIcon } from '../icons/Icon';

function currentGreeting() {
  const hStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', hour12: false });
  const h = parseInt(hStr, 10) % 24;
  if (h < 5 || h >= 21) return 'Good Night';
  if (h < 12) return 'Good Morning';
  if (h < 18) return 'Good Afternoon';
  return 'Good Evening';
}

export default function TopBar({ onToggleMenu }) {
  const { currentUser, currentEmployee, company, isAdmin, notifications, markNotificationRead, markAllNotificationsRead, refreshCustomers, refreshInvoices, refreshOrders, getEmployee, logout } = useAppState();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const accountRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    function onDocClick(e) {
      if (accountRef.current && !accountRef.current.contains(e.target)) setMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const displayName = currentEmployee ? currentEmployee.name : (currentUser.role === 'admin' ? 'Admin' : currentUser.email);
  const initials = displayName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const photoUrl = isAdmin ? company?.logo : currentEmployee?.photo;
  const unreadCount = notifications.filter((n) => !n.read).length;

  async function handleNotifClick(n) {
    setNotifOpen(false);
    if (!n.read) {
      try { await markNotificationRead(n.id); } catch { /* ignore */ }
    }
    // The record behind this notification may be newer than whatever this
    // tab last fetched — refresh it first so the destination page doesn't
    // land on a "not found" state for something that was just created.
    if (n.type === 'new_customer') {
      try { await refreshCustomers(); } catch { /* ignore */ }
    }
    if (n.type === 'invoice_generated') {
      try { await Promise.all([refreshInvoices(), refreshOrders()]); } catch { /* ignore */ }
    }
    if (n.link) navigate(n.link);
  }

  return (
    <div className="elg-topbar">
      <div className="elg-topbar-mobile-left">
        <Avatar className="elg-avatar" src={photoUrl} fallback={initials} />
        <div>
          <div className="elg-topbar-mobile-greeting">{currentGreeting()} <span>👋</span></div>
          <div className="elg-topbar-mobile-name">{displayName}</div>
        </div>
      </div>
      <button className="elg-icon-btn elg-tablet-menu-btn" title="Menu" onClick={onToggleMenu}>
        <MenuIcon />
      </button>
      <div className="elg-search" onClick={() => window.dispatchEvent(new Event('open-global-search'))}>
        <img src="/icons/nav-search-icon.svg" alt="Search" />
        <input id="search" name="search" placeholder="Search" type="text" readOnly />
        <p className="kbd">
          <img src="/icons/command-icon.svg" alt="Command" />
          <span>K</span>
        </p>
      </div>
      <button className="elg-icon-btn elg-topbar-mobile-search" title="Search" onClick={() => window.dispatchEvent(new Event('open-global-search'))}>
        <img src="/icons/nav-search-icon.svg" alt="Search" />
      </button>
      <div className="elg-topbar-right">
        {isAdmin && (
          <div className="elg-notif" ref={notifRef}>
            <button className="elg-icon-btn" title="Notifications" onClick={() => setNotifOpen((v) => !v)}>
              {unreadCount == 0 && (
                <img src="/icons/notifications-icon.svg" alt="Notifications" />
              )}
              {unreadCount > 0 && (
                <img src="/icons/notifications-icon-active.svg" alt="Notifications" />
              )}
              {unreadCount > 0 && (
                <span className="elg-notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
              )}
            </button>
            {notifOpen && (
              <div className="elg-notif-panel">
                <div className="elg-notif-panel-head">
                  <span>Notifications</span>
                  {unreadCount > 0 && (
                    <button className="elg-notif-mark-all" onClick={markAllNotificationsRead}>Mark all read</button>
                  )}
                </div>
                <div className="elg-notif-list">
                  {notifications.length === 0 && (
                    <div className="elg-notif-empty">No notifications yet.</div>
                  )}
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`elg-notif-row ${n.read ? '' : 'unread'}`}
                      onClick={() => handleNotifClick(n)}
                    >
                      <NotificationAvatar employee={n.employeeId ? getEmployee(n.employeeId) : null} />
                      <span className="elg-notif-text">
                        <span className="elg-notif-message">{n.message}</span>
                        <span className="elg-notif-time">{timeAgo(n.createdAt)}</span>
                      </span>
                      {!n.read && <span className="elg-notif-dot" />}
                    </div>
                  ))}
                </div>
                <div className="elg-notif-panel-foot">
                  <button onClick={() => { setNotifOpen(false); navigate('/notifications'); }}>
                    See all notifications
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="elg-account" ref={accountRef} onClick={() => setMenuOpen((v) => !v)}>
          <Avatar className="elg-avatar" src={photoUrl} fallback={initials} />
          <span className="elg-account-name">{displayName}</span>
          <img src="/icons/down-icon.svg" alt="dropdown icon" />
          {menuOpen && (
            <div className="elg-account-menu">
              <button onClick={logout}>Log out</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
