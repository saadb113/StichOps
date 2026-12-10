import { useRef, useState } from 'react';
import { useAppState } from '../../store/AppStateContext';
import { useUi } from '../../store/UiContext';
import { CloseIcon } from '../icons/Icon';
import {
  DEFAULT_INVOICE_SUBJECT, DEFAULT_INVOICE_BODY, INVOICE_EMAIL_PLACEHOLDERS
} from '../../lib/invoiceEmail';

// Edits the wording of the invoice email.
//  - no `invoice`: the default template every invoice uses ({{placeholders}}
//    are filled in per customer when it is sent);
//  - with `invoice`: just that invoice, shown with the customer's real values
//    already filled in. "Use default" drops the override again.
export default function InvoiceEmailModal({ invoice, customer, orders }) {
  const { company, updateCompany, setInvoiceEmailText } = useAppState();
  const { closeModal, toast } = useUi();
  const editorRef = useRef(null);

  // Both editors show the template with its {{placeholders}}; they are filled
  // in with the customer's real details when the email is sent. A per-invoice
  // email starts from this invoice's own wording, else the default.
  const initial = {
    subject: (invoice && invoice.emailSubject) || company?.invoiceEmailSubject || DEFAULT_INVOICE_SUBJECT,
    html: (invoice && invoice.emailBody) || company?.invoiceEmailBody || DEFAULT_INVOICE_BODY
  };
  const [subject, setSubject] = useState(initial.subject);
  const [busy, setBusy] = useState(false);
  const alreadySent = Boolean(invoice?.emailSentAt);

  // Toolbar buttons keep the editor's selection (mouseDown preventDefault).
  const cmd = (name, value) => { editorRef.current?.focus(); document.execCommand(name, false, value); };
  const tool = (label, name, value, title, style) => (
    <button key={title} type="button" title={title} className="elg-icon-sq" style={{ width: 30, height: 30, ...style }}
      onMouseDown={(e) => { e.preventDefault(); cmd(name, value); }}>{label}</button>
  );

  async function save({ reset } = {}) {
    const html = editorRef.current?.innerHTML || '';
    const text = editorRef.current?.innerText.trim() || '';
    if (!reset && (!subject.trim() || !text)) { toast('Add a subject and some content first.'); return; }
    setBusy(true);
    try {
      if (invoice) {
        await setInvoiceEmailText(invoice.id, reset ? { subject: null, body: null } : { subject: subject.trim(), body: html });
        toast(reset ? 'This invoice will use the default email.' : 'Email saved for this invoice.');
      } else {
        await updateCompany({ invoiceEmailSubject: subject.trim(), invoiceEmailBody: html });
        toast('Default invoice email saved.');
      }
      closeModal();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="invoiceEmailModal">
      <div className="elg-modal-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid var(--elg-line)' }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--elg-ink)' }}>
          {invoice ? `Email — ${customer?.company || invoice.invoiceNo}` : 'Default Invoice Email'}
        </div>
        <button className="elg-btn elg-btn-ghost" style={{ width: 32, height: 32, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} onClick={closeModal}>
          <CloseIcon />
        </button>
      </div>

      <div className="elg-modal-body">
        {alreadySent && (
          <p style={{ fontSize: 13, color: 'var(--elg-ink-3)', margin: '0 0 14px' }}>
            This invoice was already emailed. Changes only apply to anything sent from now on — reminders reply in the original thread.
          </p>
        )}
        {(
          <p style={{ fontSize: 13, color: 'var(--elg-ink-3)', margin: '0 0 14px', lineHeight: 1.6 }}>
            {invoice ? "Only for this invoice's email." : "Used for every client's invoice email."} These are filled in with the customer's details when it is sent:{' '}
            {INVOICE_EMAIL_PLACEHOLDERS.map(([k, d]) => <span key={k} title={d} style={{ marginRight: 8 }}><code>{k}</code></span>)}
          </p>
        )}
        <div className="elg-field">
          <label>Subject</label>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} />
        </div>
        <div className="elg-field">
          <label>Content</label>
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            dangerouslySetInnerHTML={{ __html: initial.html }}
            className="invoiceEmailEditor"
            style={{ overflowY: 'auto', padding: '12px 14px', border: '1px solid var(--elg-line)', borderRadius: 10, fontSize: 14, lineHeight: 1.5, outline: 'none' }}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8, padding: 6, borderRadius: 10, background: '#F2F4FA' }}>
            {tool('↶', 'undo', null, 'Undo')}
            {tool('↷', 'redo', null, 'Redo')}
            {tool('B', 'bold', null, 'Bold', { fontWeight: 700 })}
            {tool('I', 'italic', null, 'Italic', { fontStyle: 'italic' })}
            {tool('U', 'underline', null, 'Underline', { textDecoration: 'underline' })}
            {tool('⇤', 'justifyLeft', null, 'Align left')}
            {tool('↔', 'justifyCenter', null, 'Align center')}
            {tool('1.', 'insertOrderedList', null, 'Numbered list')}
            {tool('•', 'insertUnorderedList', null, 'Bulleted list')}
            <label title="Text colour" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 6px', fontSize: 13 }}>
              A
              <input type="color" defaultValue="#1d1d1d" style={{ width: 22, height: 22, padding: 0, border: 0, background: 'none' }}
                onChange={(e) => cmd('foreColor', e.target.value)} />
            </label>
          </div>
        </div>
      </div>

      <div className="elg-modal-foot" style={{ borderTop: '1px solid var(--elg-line)', display: 'flex', alignItems: 'center', gap: 10 }}>
        {invoice && (invoice.emailSubject || invoice.emailBody) && (
          <button className="elg-btn elg-btn-ghost" style={{ width: 'auto' }} disabled={busy} onClick={() => save({ reset: true })}>Use default</button>
        )}
        <span className="spacer" style={{ flex: 1 }} />
        <button className="elg-btn" style={{ width: 'auto' }} onClick={closeModal}>Cancel</button>
        <button className="elg-btn elg-btn-primary" style={{ width: 'auto' }} disabled={busy} onClick={() => save()}>Save Changes</button>
      </div>
    </div>
  );
}
