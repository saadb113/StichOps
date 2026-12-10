import SmtpSettingsCard from './SmtpSettingsCard';

// Two separate mailboxes: one for the app itself (admin), one that customers
// see (invoices and reminders). The client one is never used as a fallback
// for the admin one, or the other way round.
export default function EmailSettingsTab() {
  return (
    <>
      <div style={{ marginBottom: 20 }}>
        <SmtpSettingsCard
          kind="admin"
          title="Admin Email"
          hint="Sends the admin password-reset code and other system emails — e.g. a Hostinger mailbox such as noreply@yourdomain."
          usedFor="Admin password-reset codes"
        />
      </div>
      <SmtpSettingsCard
        kind="client"
        title="Client Email (Invoices)"
        hint="Sends invoices and payment reminders to your customers, so use the address you want them to see and reply to."
        usedFor="Invoice and reminder emails"
      />
    </>
  );
}
