const express = require('express');
const prisma = require('../lib/prisma');
const asyncHandler = require('../lib/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { serializeInvoice } = require('../lib/serialize');
const { invoiceInclude } = require('../lib/includes');
const { sendMail } = require('../lib/mailer');
const { listInvoices } = require('../lib/listQueries');
const { parseDateOnly, today } = require('../lib/date');
const { requireFeature } = require('../lib/features');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  if (req.query.page) return res.json(await listInvoices(req.query));
  const invoices = await prisma.invoice.findMany({ include: invoiceInclude, orderBy: { id: 'desc' } });
  res.json(invoices.map(serializeInvoice));
}));

// Invoices are no longer approved manually — lib/monthlyInvoicing.js bundles
// each customer's completed orders into one auto-approved invoice on the
// 1st of the month (checked reactively from routes/notifications.js).

const PAYMENT_METHODS = ['Stripe', 'Wise', 'Bank Transfer', 'Cash', 'Other'];

// Marking Paid takes the details from the popup (date, method, note);
// reverting to Pending clears them again.
router.patch('/:id/payment', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await prisma.invoice.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'Invoice not found.' });

  let data;
  if (existing.paymentStatus === 'Completed') {
    data = { paymentStatus: 'Pending', paidDate: null, paymentMethod: null, paymentNote: null };
  } else {
    const { paidDate, method, note } = req.body || {};
    if (paidDate && !/^\d{4}-\d{2}-\d{2}$/.test(paidDate)) return res.status(400).json({ error: 'Invalid payment date.' });
    if (method && !PAYMENT_METHODS.includes(method)) return res.status(400).json({ error: 'Invalid payment method.' });
    data = {
      paymentStatus: 'Completed',
      paidDate: parseDateOnly(paidDate || today()),
      paymentMethod: method || null,
      paymentNote: note && String(note).trim() ? String(note).trim().slice(0, 500) : null
    };
  }
  const updated = await prisma.invoice.update({ where: { id }, data, include: invoiceInclude });
  res.json(serializeInvoice(updated));
}));


// ---------- emailing the invoice ----------
// The first email carries the invoice PDF (built in the browser, which owns
// the PDF template) and the subject/body the admin approved. Its Message-ID
// is stored so every later reminder replies to it — one thread per invoice.
const multer = require('multer');
const pdfUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stripHtml = (h) => String(h).replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
// The body is typed by an admin in the editor; keep it to formatting only.
const safeHtml = (h) => String(h).replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '');

router.post('/:id/send', requireFeature('invoiceEmail'), requireAuth, requireAdmin, pdfUpload.single('file'), asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { customer: true } });
  if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
  if (invoice.emailMessageId) return res.status(400).json({ error: 'This invoice was already emailed — send a reminder instead.' });
  const to = invoice.customer.email && invoice.customer.email.trim();
  if (!to) return res.status(400).json({ error: 'This customer has no email address on file.' });
  const subject = String(req.body.subject || '').trim();
  const body = String(req.body.html || '').trim();
  if (!subject || !stripHtml(body)) return res.status(400).json({ error: 'The email needs a subject and some content.' });
  if (!req.file) return res.status(400).json({ error: 'The invoice PDF is missing.' });

  const html = safeHtml(body);
  const messageId = await sendMail({
    kind: 'client',
    to, subject, html, text: stripHtml(html),
    attachments: [{ filename: req.file.originalname || (invoice.invoiceNo + '.pdf'), content: req.file.buffer, contentType: 'application/pdf' }]
  });
  const updated = await prisma.invoice.update({
    where: { id },
    data: { emailMessageId: messageId, emailSentSubject: subject, emailSentAt: new Date() },
    include: invoiceInclude
  });
  res.json(serializeInvoice(updated));
}));

// Saves (or clears, with nulls) the email wording for this invoice only.
router.patch('/:id/email', requireFeature('invoiceEmail'), requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await prisma.invoice.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'Invoice not found.' });
  const subject = req.body.subject == null ? null : String(req.body.subject).trim().slice(0, 300) || null;
  const body = req.body.body == null ? null : String(req.body.body).slice(0, 20000) || null;
  const updated = await prisma.invoice.update({ where: { id }, data: { emailSubject: subject, emailBody: body }, include: invoiceInclude });
  res.json(serializeInvoice(updated));
}));

// Reminder: a reply inside the thread of the invoice's first email (same
// Message-ID chain, "Re:" subject). A paid invoice never gets one — that is
// how reminders stop once someone has paid.
router.post('/:id/remind', requireFeature('invoiceEmail'), requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { customer: true } });
  if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
  if (invoice.paymentStatus === 'Completed') {
    return res.status(400).json({ error: 'This invoice is already paid — no reminder needed.' });
  }
  if (!invoice.emailMessageId) return res.status(400).json({ error: 'Send the invoice email first — reminders reply to it.' });
  const to = invoice.customer.email && invoice.customer.email.trim();
  if (!to) return res.status(400).json({ error: 'This customer has no email address on file.' });

  const company = await prisma.company.findUnique({ where: { id: 1 } });
  const amount = invoice.currency + ' ' + invoice.total.toFixed(2);
  const name = esc(invoice.customer.name || invoice.customer.company);
  const from = esc(company?.name || 'The Elegants Design');
  const base = invoice.emailSentSubject || ('Invoice ' + invoice.invoiceNo);
  await sendMail({
    kind: 'client',
    to,
    subject: /^re:/i.test(base) ? base : 'Re: ' + base,
    inReplyTo: invoice.emailMessageId,
    references: invoice.emailMessageId,
    text: `Hi ${stripHtml(name)},\n\nThis is a friendly reminder that invoice ${invoice.invoiceNo} for ${amount} is still unpaid. If you have already paid, please ignore this message and accept our thanks.\n\nKind regards,\n${stripHtml(from)}`,
    html: '<p>Hi ' + name + ',</p><p>This is a friendly reminder that invoice <strong>' + esc(invoice.invoiceNo) + '</strong> for <strong>' + esc(amount) + '</strong> is still unpaid. If you have already paid, please ignore this message and accept our thanks.</p><p>Kind regards,<br/>' + from + '</p>'
  });
  const updated = await prisma.invoice.update({
    where: { id },
    data: { lastReminderAt: new Date(), reminderCount: { increment: 1 } },
    include: invoiceInclude
  });
  res.json(serializeInvoice(updated));
}));

// Lets admin override which bank account's details appear on an already
// generated invoice (independent of the customer's preferredBankAccountId,
// which only seeds new invoices going forward).
router.patch('/:id/bank-account', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await prisma.invoice.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'Invoice not found.' });

  const { bankAccountId } = req.body;
  if (bankAccountId != null) {
    const account = await prisma.bankAccount.findUnique({ where: { id: Number(bankAccountId) } });
    if (!account) return res.status(400).json({ error: 'That bank account no longer exists.' });
  }

  const updated = await prisma.invoice.update({
    where: { id },
    data: { bankAccountId: bankAccountId != null ? Number(bankAccountId) : null },
    include: invoiceInclude
  });
  res.json(serializeInvoice(updated));
}));

module.exports = router;
