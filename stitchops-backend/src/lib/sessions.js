const crypto = require('crypto');
const prisma = require('./prisma');
const { deviceLabel, clientIp } = require('./loginApproval');

const STALE_MS = 31 * 24 * 60 * 60 * 1000;
const lastTouched = new Map(); // sid -> ms of the last lastSeenAt write
const TOUCH_EVERY_MS = 10 * 60 * 1000;

// Records a signed-in device and returns its id (put in the login cookie as `sid`).
async function startSession(user, req, remember) {
  const id = crypto.randomBytes(16).toString('hex');
  await prisma.userSession.create({
    data: { id, userId: user.id, device: deviceLabel(req.headers['user-agent']), ip: clientIp(req), remember: Boolean(remember) }
  });
  // Housekeeping: sessions nobody has used for longer than a cookie can live.
  prisma.userSession.deleteMany({ where: { userId: user.id, lastSeenAt: { lt: new Date(Date.now() - STALE_MS) } } }).catch(() => {});
  return id;
}

// A browser that loads several pages at once with an old cookie sends several
// /me calls together; they must all end up on the same new session.
const recentUpgrades = new Map(); // "user|device|ip" -> Promise<sid>
function upgradeLegacySession(user, req, remember) {
  const key = `${user.id}|${deviceLabel(req.headers['user-agent'])}|${clientIp(req)}`;
  if (!recentUpgrades.has(key)) {
    recentUpgrades.set(key, startSession(user, req, remember));
    setTimeout(() => recentUpgrades.delete(key), 15000);
  }
  return recentUpgrades.get(key);
}

// Throttled "last active" stamp — not worth a write on every request.
function touchSession(sid) {
  const now = Date.now();
  if (now - (lastTouched.get(sid) || 0) < TOUCH_EVERY_MS) return;
  lastTouched.set(sid, now);
  prisma.userSession.update({ where: { id: sid }, data: { lastSeenAt: new Date() } }).catch(() => {});
}

function publicSession(s, currentSid) {
  return {
    id: s.id, device: s.device, ip: s.ip, createdAt: s.createdAt.toISOString(), lastSeenAt: s.lastSeenAt.toISOString(), current: s.id === currentSid
  };
}

module.exports = { upgradeLegacySession, startSession, touchSession, publicSession };
