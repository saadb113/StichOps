const prisma = require('../lib/prisma');
const { COOKIE_NAME, verifyToken } = require('../lib/jwt');
const { touchSession } = require('../lib/sessions');

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'Not authenticated.' });

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      return res.status(401).json({ error: 'Session expired — please log in again.' });
    }

    // The session row is looked up alongside the user (one round trip). A
    // token whose session was signed out remotely no longer works.
    const [user, session] = await Promise.all([
      prisma.user.findUnique({ where: { id: payload.sub } }),
      payload.sid ? prisma.userSession.findUnique({ where: { id: payload.sid } }) : null
    ]);
    if (!user) return res.status(401).json({ error: 'Not authenticated.' });
    if (payload.sid && !session) return res.status(401).json({ error: 'This device was signed out — please log in again.' });
    if (payload.sid) touchSession(payload.sid);

    // Every password change/reset bumps the user's sessionVersion. A token
    // issued before that bump no longer matches, so all older devices are
    // logged out (tokens issued before this field existed count as version 0).
    const tokenVersion = payload.sessionVersion ?? 0;
    if (tokenVersion !== user.sessionVersion) {
      return res.status(401).json({ error: 'Session expired — please log in again.' });
    }

    req.user = user;
    req.tokenPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Admin access required.' });
  next();
}

function requireSalesperson(req, res, next) {
  if (req.user.role !== 'SALESPERSON') return res.status(403).json({ error: 'Salesperson access required.' });
  next();
}

module.exports = { requireAuth, requireAdmin, requireSalesperson };
