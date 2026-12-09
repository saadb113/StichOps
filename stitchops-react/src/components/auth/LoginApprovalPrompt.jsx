import { useState } from 'react';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';

function timeLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Shown to an admin who is already signed in when a new device tries to log
// in with the same admin account. The first device to approve lets the new
// one in; any device can deny it. No prompt appears when there is no active
// signed-in tab, in which case login proceeds normally.
export default function LoginApprovalPrompt() {
  const { loginRequests, approveLoginRequest, denyLoginRequest } = useAppState();
  const { toast } = useUi();
  const [busy, setBusy] = useState(null);

  if (!loginRequests.length) return null;
  const request = loginRequests[0];

  async function resolve(approve) {
    setBusy(approve ? 'approve' : 'deny');
    const res = approve ? await approveLoginRequest(request.id) : await denyLoginRequest(request.id);
    setBusy(null);
    if (!res.ok) toast(res.error);
  }

  return (
    <div className="elg-login-approval" role="dialog" aria-live="assertive" aria-label="New admin sign-in request">
      <div className="elg-login-approval-head">
        <strong>New admin sign-in</strong>
        {loginRequests.length > 1 && <span>+{loginRequests.length - 1} more</span>}
      </div>
      <div className="elg-login-approval-body">
        <div className="elg-login-approval-device">{request.device || 'New device'}</div>
        <div className="elg-login-approval-meta">
          {request.email}
          {request.ip ? ` · ${request.ip}` : ''}
          {request.createdAt ? ` · ${timeLabel(request.createdAt)}` : ''}
        </div>
        <div className="elg-login-approval-note">Only approve if you are signing in on a new device right now.</div>
      </div>
      <div className="elg-login-approval-actions">
        <button
          type="button"
          className="elg-btn elg-btn-ghost"
          disabled={!!busy}
          onClick={() => resolve(false)}
        >
          {busy === 'deny' ? 'Denying…' : 'Deny'}
        </button>
        <button
          type="button"
          className="elg-btn elg-btn-primary"
          disabled={!!busy}
          onClick={() => resolve(true)}
        >
          {busy === 'approve' ? 'Approving…' : 'Approve'}
        </button>
      </div>
    </div>
  );
}
