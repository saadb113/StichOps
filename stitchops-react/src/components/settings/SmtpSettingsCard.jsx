import { useEffect, useState } from 'react';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';
import { Sk, SkField } from '../common/Skeleton';

// One mailbox's SMTP settings (`kind` = 'admin' | 'client'). Loaded on
// demand, not through global app state, since it includes a write-only
// password the rest of the app has no reason to hold onto.
const SMTP_STATUS = {
  connected: { label: 'Connected', cls: 'elg-smtp-status-ok' },
  failed: { label: 'Not connected', cls: 'elg-smtp-status-bad' },
  unchecked: { label: 'Not set up', cls: 'elg-smtp-status-idle' }
};

function SmtpStatus({ status, checking }) {
  if (checking) return <span className="elg-smtp-status elg-smtp-status-idle"><span className="elg-smtp-dot" />Checking…</span>;
  const s = SMTP_STATUS[status.status] || SMTP_STATUS.unchecked;
  return <span className={`elg-smtp-status ${s.cls}`}><span className="elg-smtp-dot" />{s.label}</span>;
}

export default function SmtpSettingsCard({ kind, title, hint, usedFor }) {
  const { getSmtpSettings, updateSmtpSettings, sendSmtpTest, verifySmtp } = useAppState();
  const { toast } = useUi();
  const [loaded, setLoaded] = useState(false);
  const [host, setHost] = useState('');
  const [port, setPort] = useState('');
  const [user, setUser] = useState('');
  const [from, setFrom] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passSet, setPassSet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState({ status: 'unchecked', checkedAt: null, error: null });
  const [checking, setChecking] = useState(false);

  function applyStatus(s) {
    setStatus({ status: s.status, checkedAt: s.checkedAt, error: s.error });
  }

  useEffect(() => {
    getSmtpSettings(kind).then((s) => {
      setHost(s.smtpHost || '');
      setPort(s.smtpPort || '');
      setUser(s.smtpUser || '');
      setFrom(s.smtpFrom || '');
      setPassSet(s.passSet);
      applyStatus(s);
      setLoaded(true);
    }).catch((e) => toast(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSave() {
    setSaving(true);
    setChecking(true);
    try {
      const data = {
        smtpHost: host.trim(),
        smtpPort: port ? Number(port) : null,
        smtpUser: user.trim(),
        smtpFrom: from.trim()
      };
      // Blank password field means "leave it as-is" — only send the key
      // (even as "") when the admin actually typed something, so clearing
      // the field by accident doesn't wipe a saved password.
      if (password) data.smtpPass = password;
      const result = await updateSmtpSettings(kind, data);
      setPassSet(result.passSet);
      setPassword('');
      applyStatus(result);
      toast(result.status === 'connected' ? 'Saved — connected to the mail server.' : result.status === 'failed' ? 'Saved, but the connection failed — see below.' : 'Email settings saved.');
    } catch (e) {
      toast(e.message);
    } finally {
      setSaving(false);
      setChecking(false);
    }
  }

  async function handleCheck() {
    setChecking(true);
    try {
      const result = await verifySmtp(kind);
      applyStatus(result);
      toast(result.status === 'connected' ? 'Connected to the mail server.' : result.error || 'Save your SMTP settings first.');
    } catch (e) {
      toast(e.message);
    } finally {
      setChecking(false);
    }
  }

  async function handleTest() {
    if (!testTo.trim()) { toast('Enter an email to send the test to.'); return; }
    setTesting(true);
    try {
      await sendSmtpTest(kind, testTo.trim());
      toast(`Test email sent to ${testTo.trim()}.`);
    } catch (e) {
      toast(e.message);
    } finally {
      setTesting(false);
      getSmtpSettings(kind).then(applyStatus).catch(() => {});
    }
  }

  if (!loaded) {
    return (
      <div className="elg-settings-card elg-sk-smtp" aria-busy="true">
        <div className="elg-settings-card-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <h2>{title}</h2>
          <Sk w={96} h={26} r={999} />
        </div>
        <div className="elg-hint-line" style={{ marginBottom: 16 }}>
          {hint} In hPanel: Emails &gt; your address &gt; Connect Apps &amp; Devices &gt; Manual Configuration gives the host/port/username.
        </div>
        <div className="elg-field-row"><SkField label="SMTP Host" /><SkField label="SMTP Port" /></div>
        <div className="elg-field-row"><SkField label="Username" /><SkField label="From (optional)" /></div>
        <SkField label="Password" />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Sk w={214} h={40} r={8} />
          <Sk w={150} h={40} r={8} />
        </div>
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--elg-line)' }}>
          <div className="elg-field-row" style={{ alignItems: 'flex-end' }}>
            <SkField label="Send Test Email" style={{ marginBottom: 0 }} />
            <Sk w={104} h={40} r={8} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="elg-settings-card" style={{ marginBottom: 20 }}>
      <div className="elg-settings-card-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <h2>{title}</h2>
        <SmtpStatus status={status} checking={checking} />
      </div>
      {!checking && (status.status !== 'unchecked' || status.error) && (
        <div className={`elg-smtp-status-box ${status.status === 'connected' ? 'ok' : 'bad'}`}>
          {status.status === 'connected'
            ? <>Logged in to <strong>{host}</strong> as <strong>{user}</strong>. {usedFor} will be sent from this mailbox.</>
            : <>{status.error}</>}
          {status.checkedAt && <div className="elg-smtp-checked">Last checked {new Date(status.checkedAt).toLocaleString()}</div>}
        </div>
      )}
      <div className="elg-hint-line" style={{ marginBottom: 16 }}>
        {hint} In hPanel: Emails &gt; your address &gt; Connect Apps &amp; Devices &gt; Manual Configuration gives the host/port/username.
      </div>
      <div className="elg-field-row">
        <div className="elg-field">
          <label>SMTP Host</label>
          <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.hostinger.com" />
        </div>
        <div className="elg-field">
          <label>SMTP Port</label>
          <input type="number" value={port} onChange={(e) => setPort(e.target.value)} placeholder="465" />
        </div>
      </div>
      <div className="elg-field-row">
        <div className="elg-field">
          <label>Username</label>
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="noreply@yourdomain.com" />
        </div>
        <div className="elg-field">
          <label>From (optional)</label>
          <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={'ElegantsDesign <noreply@theelegantsdesign.com>'} />
        </div>
      </div>
      <div className="elg-field">
        <label>Password {passSet && !password && <span style={{ fontWeight: 400, color: 'var(--elg-ink-3)' }}>(saved — leave blank to keep it)</span>}</label>
        <div className="elg-password-field">
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={passSet ? '••••••••' : 'Mailbox password'}
          />
          <button type="button" className="elg-password-toggle" onClick={() => setShowPassword((v) => !v)} tabIndex={-1}>
            {showPassword ? <img src="/images/showpwd.svg" alt="" /> : <img src="/images/hidepwd.svg" alt="" />}
          </button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button className="elg-btn elg-btn-primary" style={{ width: 'auto' }} disabled={saving || checking} onClick={handleSave}>
          {saving ? 'Saving & checking…' : 'Save & Check Connection'}
        </button>
        <button className="elg-btn" style={{ width: 'auto' }} disabled={saving || checking || !passSet} onClick={handleCheck} title={passSet ? '' : 'Save your settings first'}>
          {checking && !saving ? 'Checking…' : 'Check Connection'}
        </button>
      </div>

      <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--elg-line)' }}>
        <div className="elg-field-row" style={{ alignItems: 'flex-end' }}>
          <div className="elg-field" style={{ marginBottom: 0 }}>
            <label>Send Test Email</label>
            <input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@company.com" />
          </div>
          <button className="elg-btn" style={{ width: 'auto', whiteSpace: 'nowrap' }} disabled={testing} onClick={handleTest}>
            {testing ? 'Sending…' : 'Send Test'}
          </button>
        </div>
      </div>
    </div>
  );
}

