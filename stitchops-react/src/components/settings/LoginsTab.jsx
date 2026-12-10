import { useCallback, useEffect, useState } from 'react';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';

function when(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

// Where the admin account is signed in, new-device requests waiting for a
// yes/no (the same ones that pop up on the right), and remote sign-out.
export default function LoginsTab() {
  const { loginRequests, approveLoginRequest, denyLoginRequest, listSessions, revokeSession, revokeOtherSessions } = useAppState();
  const { toast } = useUi();
  const [sessions, setSessions] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => listSessions().then(setSessions).catch((e) => toast(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  // A request approved here adds a device a moment later.
  useEffect(() => { const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  async function resolve(id, approve) {
    setBusy(id);
    const res = approve ? await approveLoginRequest(id) : await denyLoginRequest(id);
    setBusy(null);
    if (!res.ok) toast(res.error); else { toast(approve ? 'Device approved.' : 'Sign-in denied.'); setTimeout(load, 1500); }
  }
  async function signOut(s) {
    setBusy(s.id);
    try { await revokeSession(s.id); toast('Signed out ' + s.device + '.'); await load(); } catch (e) { toast(e.message); } finally { setBusy(null); }
  }
  async function signOutOthers() {
    setBusy('others');
    try { const r = await revokeOtherSessions(); toast(r.count ? `Signed out ${r.count} other device${r.count === 1 ? '' : 's'}.` : 'No other devices were signed in.'); await load(); } catch (e) { toast(e.message); } finally { setBusy(null); }
  }

  const others = (sessions || []).filter((s) => !s.current).length;

  return (
    <>
      <div className="elg-settings-card" style={{ marginBottom: 20 }}>
        <div className="elg-settings-card-title"><h2>Sign-in Requests</h2></div>
        <div className="elg-hint-line" style={{ marginBottom: 12 }}>
          When someone signs in to the admin account from a new device, it waits here (and in the popup) until you approve it. Requests expire after 5 minutes.
        </div>
        {loginRequests.length === 0 && <div className="elg-empty" style={{ padding: 16 }}>No sign-in requests waiting.</div>}
        {loginRequests.map((r) => (
          <div key={r.id} className="elg-device-row">
            <div className="elg-device-info">
              <div className="elg-device-name">{r.device || 'New device'}</div>
              <div className="elg-device-meta">{r.email}{r.ip ? ` · ${r.ip}` : ''}{r.createdAt ? ` · ${when(r.createdAt)}` : ''}</div>
            </div>
            <div className="elg-device-actions">
              <button className="elg-btn" style={{ width: 'auto' }} disabled={busy === r.id} onClick={() => resolve(r.id, false)}>Deny</button>
              <button className="elg-btn elg-btn-primary" style={{ width: 'auto' }} disabled={busy === r.id} onClick={() => resolve(r.id, true)}>Approve</button>
            </div>
          </div>
        ))}
      </div>

      <div className="elg-settings-card">
        <div className="elg-settings-card-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <h2>Signed-in Devices</h2>
          {others > 0 && (
            <button className="elg-btn" style={{ width: 'auto' }} disabled={busy === 'others'} onClick={signOutOthers}>
              {busy === 'others' ? 'Signing out…' : 'Sign out all other devices'}
            </button>
          )}
        </div>
        {sessions === null && <div className="elg-empty" style={{ padding: 16 }}>Loading…</div>}
        {sessions && sessions.length === 0 && <div className="elg-empty" style={{ padding: 16 }}>No devices found.</div>}
        {(sessions || []).map((s) => (
          <div key={s.id} className="elg-device-row">
            <div className="elg-device-info">
              <div className="elg-device-name">{s.device}{s.current && <span className="elg-device-this">This device</span>}</div>
              <div className="elg-device-meta">{s.ip ? `${s.ip} · ` : ''}Signed in {when(s.createdAt)} · Last active {when(s.lastSeenAt)}</div>
            </div>
            {!s.current && (
              <div className="elg-device-actions">
                <button className="elg-btn" style={{ width: 'auto' }} disabled={busy === s.id} onClick={() => signOut(s)}>{busy === s.id ? 'Signing out…' : 'Sign out'}</button>
              </div>
            )}
          </div>
        ))}
        <div className="elg-hint-line" style={{ marginTop: 12 }}>
          Devices that were already signed in before this page existed appear after their next page load.
        </div>
      </div>
    </>
  );
}
