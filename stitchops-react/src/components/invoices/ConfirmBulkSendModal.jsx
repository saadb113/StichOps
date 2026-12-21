import { useState } from 'react';
import { useUi } from '../../store/UiContext';
import { CloseIcon } from '../icons/Icon';

// Last check before emailing several customers at once.
export default function ConfirmBulkSendModal({ counts, onConfirm }) {
  const { closeModal } = useUi();
  const [busy, setBusy] = useState(false);
  const total = counts.first + counts.remind;
  const skipped = counts.noEmail + counts.paid;
  return (
    <div>
      <div className="elg-modal-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid var(--elg-line)' }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--elg-ink)' }}>Send {total} {counts.remind && !counts.first ? 'reminder' : 'email'}{total === 1 ? '' : 's'}?</div>
        <button className="elg-btn elg-btn-ghost" style={{ width: 32, height: 32, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} onClick={closeModal}><CloseIcon /></button>
      </div>
      <div className="elg-modal-body" style={{ padding: 24, fontSize: 14, lineHeight: 1.7, color: 'var(--elg-ink)' }}>
        {counts.first > 0 && <div><strong>{counts.first}</strong> invoice{counts.first === 1 ? '' : 's'} will be emailed with the PDF attached.</div>}
        {counts.remind > 0 && <div><strong>{counts.remind}</strong> reminder{counts.remind === 1 ? '' : 's'} will reply to the invoice email already sent.</div>}
        {skipped > 0 && (
          <div style={{ color: 'var(--elg-ink-3)', marginTop: 8 }}>
            Skipping {skipped}:{counts.paid ? ` ${counts.paid} already paid` : ''}{counts.paid && counts.noEmail ? ',' : ''}{counts.noEmail ? ` ${counts.noEmail} with no customer email` : ''}.
          </div>
        )}
        <div style={{ color: 'var(--elg-ink-3)', marginTop: 8 }}>Emails go out one after another, so keep this page open until it finishes.</div>
      </div>
      <div className="elg-modal-foot" style={{ padding: '16px 24px', borderTop: '1px solid var(--elg-line)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button className="elg-btn" style={{ width: 'auto' }} onClick={closeModal}>Cancel</button>
        <button className="elg-btn elg-btn-primary" style={{ width: 'auto' }} disabled={busy || total === 0} onClick={() => { setBusy(true); closeModal(); onConfirm(); }}>
          Send {total} {counts.remind && !counts.first ? 'reminder' : 'email'}{total === 1 ? '' : 's'}
        </button>
      </div>
    </div>
  );
}
