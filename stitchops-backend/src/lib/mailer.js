const nodemailer = require('nodemailer');
const MailComposer = require('nodemailer/lib/mail-composer');
const { ImapFlow } = require('imapflow');
const prisma = require('./prisma');

// SMTP settings live on the Company row (Settings > System Data) so the
// admin can change mailboxes without touching server env vars or
// redeploying — env vars (SMTP_HOST etc.) are only a fallback for when
// nothing's configured in the database yet.
//
// Two mailboxes: 'admin' (system mail such as the password-reset code) and
// 'client' (invoices and reminders sent to customers). The client mailbox has
// no env fallback and never falls back to the admin one — a customer must not
// receive mail from the admin address by accident.
async function getSettings(kind = 'admin') {
  const company = await prisma.company.findUnique({ where: { id: 1 } });
  if (kind === 'client') {
    if (company && company.clientSmtpHost && company.clientSmtpUser && company.clientSmtpPass) {
      return {
        host: company.clientSmtpHost,
        port: company.clientSmtpPort || 465,
        user: company.clientSmtpUser,
        pass: company.clientSmtpPass,
        from: company.clientSmtpFrom || company.clientSmtpUser
      };
    }
    return null;
  }
  if (company && company.smtpHost && company.smtpUser && company.smtpPass) {
    return {
      host: company.smtpHost,
      port: company.smtpPort || 465,
      user: company.smtpUser,
      pass: company.smtpPass,
      from: company.smtpFrom || company.smtpUser
    };
  }
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return {
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      from: process.env.SMTP_FROM || process.env.SMTP_USER
    };
  }
  return null;
}

async function isConfigured(kind = 'admin') {
  return Boolean(await getSettings(kind));
}

function buildTransporter(settings) {
  return nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    // Hostinger (and most providers) use implicit TLS on 465, STARTTLS on
    // 587 — secure must match the port or the handshake fails.
    secure: settings.port === 465,
    auth: { user: settings.user, pass: settings.pass },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000
  });
}

// SMTP delivers the message but never files a copy in the mailbox's Sent
// folder (only webmail/mail apps do). So for the client mailbox the same
// message is also saved there over IMAP, using the same login — what you'd see
// had it been sent from webmail. Best effort: it must never fail the send.
async function saveToSentFolder(settings, mail) {
  const client = new ImapFlow({
    host: settings.host.replace(/^smtp\./i, 'imap.'),
    port: 993,
    secure: true,
    auth: { user: settings.user, pass: settings.pass },
    logger: false
  });
  client.on('error', () => {});
  try {
    await client.connect();
    const raw = await new MailComposer(mail).compile().build();
    const folders = await client.list();
    const sent = folders.find((f) => f.specialUse === '\\Sent') || folders.find((f) => /^(INBOX\.)?sent( items| mail)?$/i.test(f.path));
    await client.append(sent ? sent.path : 'Sent', raw, ['\\Seen']);
  } finally {
    await client.logout().catch(() => {});
  }
}

// The mail server's own reason, as a 400 the UI can show (a bare 500 only says
// "something went wrong on our end").
function friendlyError(e) {
  const msg = String(e.response || e.message || '');
  let text = 'The mail server refused the message: ' + msg;
  if (e.code === 'EAUTH') text = 'The mail server rejected the login — check the email settings.';
  else if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED', 'EDNS'].includes(e.code)) text = "Couldn't reach the mail server — check the email settings.";
  else if (e.code === 'EENVELOPE') text = 'The mail server rejected the sender or recipient: ' + msg;
  console.error('sendMail failed:', e.code, msg);
  return Object.assign(new Error(text), { status: 400 });
}

async function sendMail({ to, subject, html, text, attachments, inReplyTo, references, kind = 'admin' }) {
  const settings = await getSettings(kind);
  if (!settings) throw new Error(kind === 'client' ? 'Client email isn\'t set up — add it in Settings > Emails.' : 'Email sending is not configured — set it up in Settings > Emails.');
  const transporter = buildTransporter(settings);
  const message = { to, subject, html, text, attachments, inReplyTo, references };
  let info;
  let usedFrom = settings.from;
  try {
    info = await transporter.sendMail({ from: settings.from, ...message });
  } catch (e) {
    // Most mail servers only let a mailbox send as itself. If the "From"
    // address was rejected, resend from the login address, keeping the display name.
    if (e.code === 'EENVELOPE' && e.responseCode === 553 && settings.from !== settings.user) {
      const name = String(settings.from).match(/^\s*"?([^"<]*?)"?\s*</);
      const from = name && name[1].trim() ? `"${name[1].trim()}" <${settings.user}>` : settings.user;
      try {
        info = await transporter.sendMail({ from, ...message });
        usedFrom = from;
      } catch (e2) {
        throw friendlyError(e2);
      }
    } else {
      throw friendlyError(e);
    }
  }
  if (kind === 'client') {
    saveToSentFolder(settings, { from: usedFrom, ...message, messageId: info.messageId, date: new Date() })
      .catch((e) => console.error('Could not save a copy to the Sent folder:', e.message));
  }
  return info.messageId;
}

// Used by the "Send Test Email" button — verifies the SMTP credentials
// authenticate without actually sending anything.
async function verifySettings(settings) {
  const transporter = buildTransporter(settings);
  await transporter.verify();
}

module.exports = { isConfigured, sendMail, verifySettings, getSettings };
