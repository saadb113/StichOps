import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAppState } from '../../store/AppStateContext';
import { EyeIcon, EyeOffIcon } from '../icons/Icon';

const elegantsLogo = '/images/elegant-design-icon.png';

export default function Login() {
  const { attemptLogin, checkLoginApproval, completeApprovedLogin, cancelLoginRequest } = useAppState();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Set when this login needs approval from an already signed-in admin device.
  const [pending, setPending] = useState(null);
  const approvalActions = useRef(null);
  approvalActions.current = { checkLoginApproval, completeApprovedLogin };

  useEffect(() => {
    if (!pending) return undefined;
    let cancelled = false;
    let timer = null;

    async function poll() {
      const status = await approvalActions.current.checkLoginApproval(pending.token);
      if (cancelled) return;
      if (status.status === 'approved') {
        const done = await approvalActions.current.completeApprovedLogin(pending.token);
        if (cancelled) return;
        if (!done.ok) { setError(done.error); setPending(null); return; }
        navigate('/');
        return;
      }
      if (status.status === 'denied') {
        setError('The sign-in request was denied on the other device.');
        setPending(null);
        return;
      }
      if (status.status === 'cancelled' || status.status === 'expired' || status.status === 'invalid') {
        setError('This sign-in request expired. Please try again.');
        setPending(null);
        return;
      }
      timer = setTimeout(poll, 2000);
    }

    poll();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [pending, navigate]);

  async function handleSubmit() {
    if (submitting) return;
    setSubmitting(true);
    const res = await attemptLogin(email.trim(), password, remember);
    setSubmitting(false);
    if (!res.ok) { setError(res.error); return; }
    if (res.requiresApproval) {
      setError('');
      setPending({ token: res.requestToken, expiresAt: res.expiresAt });
      return;
    }
    setError('');
    navigate('/');
  }

  async function handleCancelApproval() {
    if (pending) await cancelLoginRequest(pending.token);
    setPending(null);
  }

  if (pending) {
    return (
      <div className="elg-auth-wrap">
        <div className="elg-auth-card">
          <div className="elg-auth-logo"><img src={elegantsLogo} alt="The Elegants Design" /></div>
          <div className="elg-auth-title">Approve this sign-in</div>
          <div className="elg-auth-sub">
            This admin account is already signed in on another device. Open the admin portal there and approve this device to continue.
          </div>
          <div className="elg-auth-waiting"><span className="elg-auth-spinner" /> Waiting for approval…</div>
          <div className="elg-auth-sub" style={{ marginTop: 10, textAlign: 'center' }}>
            Expires at {new Date(pending.expiresAt).toLocaleTimeString()}
          </div>
          {error && <div className="elg-auth-error">{error}</div>}
          <button className="elg-btn" onClick={handleCancelApproval}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="elg-auth-wrap">
      <div className="elg-auth-card">
        <div className="elg-auth-logo"><img src={elegantsLogo} alt="The Elegants Design" /></div>
        <div className="elg-auth-title">Welcome back! <span>👋</span></div>
        <div className="elg-auth-sub">Login to your account</div>
        {error && <div className="elg-auth-error">{error}</div>}
        <div className="elg-field">
          <label>Email</label>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="e.g. you@company.com"
            onKeyDown={(e) => { if (e.key === 'Enter') document.getElementById('login_password').focus(); }}
          />
        </div>
        <div className="elg-field">
          <label>Password</label>
          <div className="elg-password-field">
            <input
              id="login_password"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••"
              onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
            />
            <button type="button" className="elg-password-toggle" onClick={() => setShowPw((v) => !v)} tabIndex={-1}>
              {showPw ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </div>
        <div className="elg-auth-row">
          <label className="elg-auth-check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Keep me signed-in
          </label>
          <Link to="/forgot-password" className="elg-auth-link">Forgot password?</Link>
        </div>
        <button className="elg-btn elg-btn-primary" onClick={handleSubmit} disabled={submitting}>{submitting ? 'Logging in…' : 'Login'}</button>
      </div>
    </div>
  );
}
