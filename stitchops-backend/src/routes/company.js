const express = require('express');
const prisma = require('../lib/prisma');
const asyncHandler = require('../lib/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { serializeCompany } = require('../lib/serialize');
const { companyUpdateSchema, smtpSettingsSchema, smtpTestSchema } = require('../schemas/misc');
const { upload, deleteUploadedFile } = require('../lib/upload');
const mailer = require('../lib/mailer');
const { FEATURES } = require('../lib/features');

const router = express.Router();

// Readable by any authenticated user (not just admins) — salespeople need
// company.defaultCurrency to display their own pay/commission figures
// consistently with the admin side.
router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const company = await prisma.company.findUnique({ where: { id: 1 } });
  res.json(serializeCompany(company));
}));

router.patch('/', requireAuth, requireAdmin, validateBody(companyUpdateSchema), asyncHandler(async (req, res) => {
  const updated = await prisma.company.update({ where: { id: 1 }, data: req.body });
  res.json(serializeCompany(updated));
}));

router.post('/logo', requireAuth, requireAdmin, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image was uploaded.' });
  const existing = await prisma.company.findUnique({ where: { id: 1 } });
  const logo = `/uploads/${req.file.filename}`;
  const updated = await prisma.company.update({ where: { id: 1 }, data: { logo } });
  if (existing?.logo) deleteUploadedFile(existing.logo);
  res.json(serializeCompany(updated));
}));

router.delete('/logo', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const existing = await prisma.company.findUnique({ where: { id: 1 } });
  const updated = await prisma.company.update({ where: { id: 1 }, data: { logo: null } });
  if (existing?.logo) deleteUploadedFile(existing.logo);
  res.json(serializeCompany(updated));
}));

// Admin-only — unlike GET /company (readable by any authenticated user for
// defaultCurrency), SMTP host/username are internal infra details with no
// reason to reach a non-admin's screen, and the password never leaves the
// server at all (passSet tells the UI whether one is already saved).
//
// Two mailboxes share the same routes, picked by :kind — 'admin' (system
// mail, columns smtp*) and 'client' (invoice emails, columns clientSmtp*).
const COLUMNS = {
  admin: { host: 'smtpHost', port: 'smtpPort', user: 'smtpUser', pass: 'smtpPass', from: 'smtpFrom', status: 'smtpStatus', checkedAt: 'smtpCheckedAt', error: 'smtpError' },
  client: { host: 'clientSmtpHost', port: 'clientSmtpPort', user: 'clientSmtpUser', pass: 'clientSmtpPass', from: 'clientSmtpFrom', status: 'clientSmtpStatus', checkedAt: 'clientSmtpCheckedAt', error: 'clientSmtpError' }
};
function kindOf(req, res) {
  const kind = req.params.kind;
  if (!COLUMNS[kind] || (kind === 'client' && !FEATURES.clientEmailSettings)) { res.status(404).json({ error: 'Unknown mailbox.' }); return null; }
  return kind;
}

function serializeSmtp(company, kind) {
  const c = COLUMNS[kind];
  return {
    smtpHost: company[c.host] || '',
    smtpPort: company[c.port] || null,
    smtpUser: company[c.user] || '',
    smtpFrom: company[c.from] || '',
    passSet: Boolean(company[c.pass]),
    status: company[c.status] || 'unchecked',
    checkedAt: company[c.checkedAt] ? company[c.checkedAt].toISOString() : null,
    error: company[c.error] || null
  };
}

function friendlySmtpError(e) {
  const code = e.code || '';
  const msg = String(e.message || '');
  if (code === 'EAUTH' || /535|auth/i.test(msg)) return 'Wrong email or password — the mail server rejected the login.';
  if (code === 'EDNS' || /ENOTFOUND|getaddrinfo/i.test(msg)) return 'Mail server not found — check the host (e.g. smtp.hostinger.com).';
  if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED'].includes(code) || /timeout|ECONNREFUSED/i.test(msg)) {
    return "Couldn't reach the mail server — check the host and port (465 for SSL, 587 for TLS).";
  }
  return msg || 'The mail server refused the connection.';
}

// Logs in to the SMTP server (no email is sent) and stores the outcome so
// the settings card can show Connected / Not connected.
async function checkSmtpConnection(kind) {
  const c = COLUMNS[kind];
  const settings = await mailer.getSettings(kind);
  let data;
  if (!settings) {
    data = { [c.status]: 'unchecked', [c.checkedAt]: null, [c.error]: null };
  } else {
    try {
      await mailer.verifySettings(settings);
      data = { [c.status]: 'connected', [c.checkedAt]: new Date(), [c.error]: null };
    } catch (e) {
      data = { [c.status]: 'failed', [c.checkedAt]: new Date(), [c.error]: friendlySmtpError(e) };
    }
  }
  return prisma.company.update({ where: { id: 1 }, data });
}

router.get('/smtp/:kind', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const kind = kindOf(req, res); if (!kind) return;
  const company = await prisma.company.findUnique({ where: { id: 1 } });
  res.json(serializeSmtp(company, kind));
}));

router.patch('/smtp/:kind', requireAuth, requireAdmin, validateBody(smtpSettingsSchema), asyncHandler(async (req, res) => {
  const kind = kindOf(req, res); if (!kind) return;
  const c = COLUMNS[kind];
  const data = {};
  if (req.body.smtpHost !== undefined) data[c.host] = req.body.smtpHost || null;
  if (req.body.smtpPort !== undefined) data[c.port] = req.body.smtpPort;
  if (req.body.smtpUser !== undefined) data[c.user] = req.body.smtpUser || null;
  if (req.body.smtpFrom !== undefined) data[c.from] = req.body.smtpFrom || null;
  // Omitted entirely = keep the saved password; sent (even "") = replace it.
  if (Object.prototype.hasOwnProperty.call(req.body, 'smtpPass')) {
    data[c.pass] = req.body.smtpPass || null;
  }
  await prisma.company.update({ where: { id: 1 }, data });
  // Saving always re-checks, so the status never describes old settings.
  const company = await checkSmtpConnection(kind);
  res.json(serializeSmtp(company, kind));
}));

router.post('/smtp/:kind/verify', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const kind = kindOf(req, res); if (!kind) return;
  const company = await checkSmtpConnection(kind);
  res.json(serializeSmtp(company, kind));
}));

router.post('/smtp/:kind/test', requireAuth, requireAdmin, validateBody(smtpTestSchema), asyncHandler(async (req, res) => {
  const kind = kindOf(req, res); if (!kind) return;
  const c = COLUMNS[kind];
  const settings = await mailer.getSettings(kind);
  if (!settings) return res.status(400).json({ error: 'Save SMTP settings first.' });
  const company = await checkSmtpConnection(kind);
  if (company[c.status] !== 'connected') {
    return res.status(400).json({ error: company[c.error], smtp: serializeSmtp(company, kind) });
  }
  try {
    await mailer.sendMail({
      kind,
      to: req.body.to,
      subject: 'ElegantsDesign test email',
      text: 'This is a test email from ElegantsDesign — your SMTP settings are working.',
      html: '<p>This is a test email from ElegantsDesign — your SMTP settings are working.</p>'
    });
  } catch (e) {
    return res.status(400).json({ error: `Connected, but sending failed: ${friendlySmtpError(e)}`, smtp: serializeSmtp(company, kind) });
  }
  res.json({ ok: true, smtp: serializeSmtp(company, kind) });
}));

module.exports = router;
