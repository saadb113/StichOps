const express = require('express');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const asyncHandler = require('../lib/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hashPassword, comparePassword } = require('../lib/password');
const { COOKIE_NAME, signToken, verifyToken, cookieOptions } = require('../lib/jwt');
const { serializeUser, serializeEmployee } = require('../lib/serialize');
const { employeeInclude } = require('../lib/includes');
const { loginSchema, changePasswordSchema, forgotPasswordSchema, adminRecoverySchema, resetPasswordSchema, resetWithCodeSchema } = require('../schemas/auth');
const { broadcastNotification, broadcastSessionInvalidated, hasClientsForUser } = require('../lib/sse');
const {
  createLoginRequest,
  getLoginRequest,
  consumeLoginRequest,
  listLoginRequests,
  approveLoginRequest,
  denyLoginRequest,
  cancelLoginRequest,
  clearLoginRequestsForUser
} = require('../lib/loginApproval');
const mailer = require('../lib/mailer');
const { FEATURES, requireFeature } = require('../lib/features');
const { startSession, upgradeLegacySession, publicSession } = require('../lib/sessions');

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const RESET_CODE_TTL_MS = 10 * 60 * 1000; // emailed code: 10 minutes
const RESET_CODE_MAX_ATTEMPTS = 5;
const codeHash = (userId, code) => hashToken(`${userId}:${code}`);
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const router = express.Router();

async function loadEmployeeFor(user) {
  if (!user.employeeId) return null;
  const employee = await prisma.employee.findUnique({ where: { id: user.employeeId }, include: employeeInclude });
  return employee ? serializeEmployee(employee) : null;
}

router.post('/login', validateBody(loginSchema), asyncHandler(async (req, res) => {
  const { email, password, remember } = req.body;
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !(await comparePassword(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  // A new admin login needs approval if the admin already has an open tab
  // elsewhere. With no active admin tab, it logs in normally.
  if (FEATURES.loginApproval && user.role === 'ADMIN' && hasClientsForUser(user.id)) {
    const pending = createLoginRequest(user, req, remember);
    if (!pending) {
      return res.status(429).json({ error: 'Too many sign-in requests are waiting for approval. Try again in a few minutes.' });
    }
    return res.json({
      requiresApproval: true,
      requestToken: pending.token,
      expiresAt: pending.expiresAt,
      device: pending.device
    });
  }
  const sid = await startSession(user, req, remember);
  const token = signToken({ sub: user.id, role: user.role, sessionVersion: user.sessionVersion, sid }, remember);
  res.cookie(COOKIE_NAME, token, cookieOptions(remember));
  res.json({ user: serializeUser(user), employee: await loadEmployeeFor(user) });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  // Drop this device's session row too, so it disappears from the devices list.
  try {
    const payload = verifyToken(req.cookies[COOKIE_NAME]);
    if (payload.sid) await prisma.userSession.deleteMany({ where: { id: payload.sid } });
  } catch { /* no/expired cookie — nothing to remove */ }
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/' });
  res.json({ ok: true });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  // A login from before devices were tracked has no session yet: give it one
  // (and a fresh cookie) so it shows up in the devices list.
  const payload = req.tokenPayload || {};
  if (!payload.sid) {
    const remember = (payload.exp - payload.iat) > 2 * 24 * 3600;
    const sid = await upgradeLegacySession(req.user, req, remember);
    res.cookie(COOKIE_NAME, signToken({ sub: req.user.id, role: req.user.role, sessionVersion: req.user.sessionVersion, sid }, remember), cookieOptions(remember));
  }
  res.json({ user: serializeUser(req.user), employee: await loadEmployeeFor(req.user) });
}));

// ---------- new-device admin login approval ----------
router.get('/login-requests', requireAuth, requireAdmin, (req, res) => {
  res.json(listLoginRequests(req.user.id));
});

router.post('/login-requests/:id/approve', requireAuth, requireAdmin, (req, res) => {
  const request = approveLoginRequest(req.params.id, req.user.id);
  if (!request) return res.status(404).json({ error: 'This sign-in request is no longer pending.' });
  res.json({ ok: true });
});

router.post('/login-requests/:id/deny', requireAuth, requireAdmin, (req, res) => {
  const request = denyLoginRequest(req.params.id, req.user.id);
  if (!request) return res.status(404).json({ error: 'This sign-in request is no longer pending.' });
  res.json({ ok: true });
});

// Signed-in devices of this admin, and remote sign-out.
router.get('/sessions', requireFeature('loginDevices'), requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const sessions = await prisma.userSession.findMany({ where: { userId: req.user.id }, orderBy: { lastSeenAt: 'desc' } });
  res.json(sessions.map((s) => publicSession(s, (req.tokenPayload || {}).sid)));
}));

router.delete('/sessions/:id', requireFeature('loginDevices'), requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const { count } = await prisma.userSession.deleteMany({ where: { id: String(req.params.id), userId: req.user.id } });
  if (!count) return res.status(404).json({ error: 'That device is no longer signed in.' });
  res.json({ ok: true });
}));

router.post('/sessions/revoke-others', requireFeature('loginDevices'), requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const keep = (req.tokenPayload || {}).sid;
  const { count } = await prisma.userSession.deleteMany({ where: { userId: req.user.id, ...(keep ? { id: { not: keep } } : {}) } });
  res.json({ ok: true, count });
}));

// Public: the new device polls this while it waits, then exchanges the
// one-time token for a real session after an existing device approves it.
router.get('/login-request/:token', (req, res) => {
  const request = getLoginRequest(req.params.token);
  if (!request) return res.status(404).json({ error: 'This sign-in request is no longer valid.' });
  res.json({
    status: request.status,
    expiresAt: new Date(request.expiresAt).toISOString(),
    device: request.device
  });
});

router.post('/login-request/:token/complete', asyncHandler(async (req, res) => {
  const request = consumeLoginRequest(req.params.token);
  if (!request) return res.status(400).json({ error: 'This sign-in request was not approved or has expired.' });
  const user = await prisma.user.findUnique({ where: { id: request.userId } });
  if (!user) return res.status(401).json({ error: 'Not authenticated.' });
  const sid = await startSession(user, req, request.remember);
  const token = signToken({ sub: user.id, role: user.role, sessionVersion: user.sessionVersion, sid }, request.remember);
  res.cookie(COOKIE_NAME, token, cookieOptions(request.remember));
  res.json({ user: serializeUser(user), employee: await loadEmployeeFor(user) });
}));

router.post('/login-request/:token/cancel', (req, res) => {
  cancelLoginRequest(req.params.token);
  res.json({ ok: true });
});

router.post('/change-password', requireAuth, validateBody(changePasswordSchema), asyncHandler(async (req, res) => {
  if (req.body.currentPassword !== undefined) {
    const ok = await comparePassword(req.body.currentPassword, req.user.passwordHash);
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const passwordHash = await hashPassword(req.body.password);
  const isAdmin = req.user.role === 'ADMIN';
  const data = { passwordHash, mustChangePassword: false };
  // Only admin accounts get the "log out every session/device" behaviour.
  // Salespeople/designers keep their current session after changing password.
  if (isAdmin) data.sessionVersion = { increment: 1 };
  const user = await prisma.user.update({ where: { id: req.user.id }, data });
  if (!isAdmin) {
    return res.json({ user: serializeUser(user), employee: await loadEmployeeFor(user) });
  }
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/' });
  clearLoginRequestsForUser(user.id);
  await prisma.userSession.deleteMany({ where: { userId: user.id } });
  broadcastSessionInvalidated(user.id);
  res.json({ ok: true, loggedOut: true });
}));

router.post('/welcome', requireAuth, asyncHandler(async (req, res) => {
  const user = await prisma.user.update({ where: { id: req.user.id }, data: { welcomed: true } });
  res.json({ user: serializeUser(user), employee: await loadEmployeeFor(user) });
}));

router.post('/forgot-password', validateBody(forgotPasswordSchema), asyncHandler(async (req, res) => {
  const email = req.body.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return res.status(400).json({ error: 'No account found with that email.' });

  // There's no second admin to review an admin's own reset request, so
  // admins get an emailed reset link instead of the "notify the admin and
  // wait for approval" flow everyone else uses. If this server has no SMTP
  // configured, fall back to the recovery-code flow (/admin-recovery).
  if (user.role === 'ADMIN') {
    if (!(await mailer.isConfigured())) {
      return res.json({ ok: true, adminRecovery: true });
    }
    // A 6-digit code is emailed (10 minutes, 5 tries) — typed on the next
    // screen together with the new password.
    const recent = await prisma.passwordResetToken.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    if (recent && Date.now() - recent.createdAt.getTime() < 60 * 1000) {
      return res.status(429).json({ error: 'A code was just sent — wait a minute before asking for another.' });
    }
    const code = String(crypto.randomInt(100000, 1000000));
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: codeHash(user.id, code), expiresAt: new Date(Date.now() + RESET_CODE_TTL_MS) }
    });
    await mailer.sendMail({
      to: user.email,
      subject: `${code} is your ElegantsDesign password reset code`,
      text: `Your password reset code is ${code}\n\nIt expires in 10 minutes. If you didn't request this, ignore this email.`,
      html: `<p>Your ElegantsDesign password reset code is:</p><p style="font-size:28px;letter-spacing:6px;font-weight:700">${code}</p><p>It expires in 10 minutes. If you didn't request this, ignore this email.</p>`
    });
    return res.json({ ok: true, codeSent: true });
  }

  const existing = await prisma.passwordResetRequest.findFirst({ where: { email } });
  if (!existing) {
    await prisma.passwordResetRequest.create({
      data: { email, employeeId: user.employeeId, requestedAt: new Date() }
    });
    const employee = user.employeeId ? await prisma.employee.findUnique({ where: { id: user.employeeId } }) : null;
    const notification = await prisma.notification.create({
      data: {
        type: 'password_reset_request',
        message: `${employee ? employee.name : email} requested a password reset.`,
        link: '/employees',
        employeeId: user.employeeId
      }
    });
    broadcastNotification(notification);
  }
  res.json({ ok: true });
}));

// Resets an admin account's password given the server's ADMIN_RECOVERY_CODE
// env var — the one credential recovery path that doesn't depend on another
// admin approving it (there may not be one) or on email delivery (the app
// has no mail server). Whoever controls the server/.env controls recovery.
router.post('/admin-recovery', validateBody(adminRecoverySchema), asyncHandler(async (req, res) => {
  const configuredCode = process.env.ADMIN_RECOVERY_CODE;
  if (!configuredCode) {
    return res.status(503).json({ error: 'Admin recovery isn\'t set up on this server — set ADMIN_RECOVERY_CODE in its environment first.' });
  }
  const { email, code, password } = req.body;
  const providedBuf = Buffer.from(code);
  const configuredBuf = Buffer.from(configuredCode);
  const codeMatches = providedBuf.length === configuredBuf.length && crypto.timingSafeEqual(providedBuf, configuredBuf);
  if (!codeMatches) return res.status(401).json({ error: 'Incorrect recovery code.' });

  const user = await prisma.user.findFirst({ where: { email: email.trim().toLowerCase(), role: 'ADMIN' } });
  if (!user) return res.status(400).json({ error: 'No admin account found with that email.' });

  const passwordHash = await hashPassword(password);
  // Password changed → invalidate every old session/device for this admin.
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } }
  });
  clearLoginRequestsForUser(user.id);
  await prisma.userSession.deleteMany({ where: { userId: user.id } });
  broadcastSessionInvalidated(user.id);
  res.json({ ok: true });
}));

// Consumes the token from the emailed reset link.
router.post('/reset-password', validateBody(resetPasswordSchema), asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    return res.status(400).json({ error: 'This reset link is invalid or has expired — request a new one.' });
  }
  const passwordHash = await hashPassword(password);
  const existing = await prisma.user.findUnique({ where: { id: record.userId } });
  if (!existing) return res.status(400).json({ error: 'This reset link is invalid or has expired — request a new one.' });
  const updatedUser = await prisma.$transaction(async (tx) => {
    const data = { passwordHash, mustChangePassword: false };
    if (existing.role === 'ADMIN') data.sessionVersion = { increment: 1 };
    const user = await tx.user.update({ where: { id: existing.id }, data });
    await tx.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
    return user;
  });
  if (updatedUser.role === 'ADMIN') {
    clearLoginRequestsForUser(updatedUser.id);
    await prisma.userSession.deleteMany({ where: { userId: updatedUser.id } });
    broadcastSessionInvalidated(updatedUser.id);
  }
  res.json({ ok: true });
}));

// Checks the emailed 6-digit code and sets the new password.
router.post('/reset-password-code', validateBody(resetWithCodeSchema), asyncHandler(async (req, res) => {
  const { email, code, password } = req.body;
  const bad = () => res.status(400).json({ error: 'That code is incorrect or has expired — request a new one.' });
  const user = await prisma.user.findFirst({ where: { email: email.trim().toLowerCase(), role: 'ADMIN' } });
  if (!user) return bad();
  const record = await prisma.passwordResetToken.findFirst({ where: { userId: user.id, usedAt: null }, orderBy: { createdAt: 'desc' } });
  if (!record || record.expiresAt < new Date() || record.attempts >= RESET_CODE_MAX_ATTEMPTS) return bad();
  const a = Buffer.from(record.tokenHash);
  const b = Buffer.from(codeHash(user.id, code));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await prisma.passwordResetToken.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
    return bad();
  }
  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } } }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.userSession.deleteMany({ where: { userId: user.id } })
  ]);
  clearLoginRequestsForUser(user.id);
  broadcastSessionInvalidated(user.id);
  res.json({ ok: true });
}));

module.exports = router;
