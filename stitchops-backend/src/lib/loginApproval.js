// New-device admin login approval.
//
// The app runs as a single backend instance, so pending requests and active
// devices live in memory. A request is created only when the admin already
// has at least one open tab (SSE client) — that tab is the one asked to
// approve. If no tab is open, login proceeds normally.
const crypto = require('crypto');
const { broadcastLoginRequest, broadcastLoginRequestResolved } = require('./sse');

const REQUEST_TTL_MS = 5 * 60 * 1000;
const MAX_PENDING_PER_USER = 5;

const requests = new Map(); // id -> request
const byToken = new Map(); // token -> id

const now = () => Date.now();

function deviceLabel(ua = '') {
  const browser = /Edg\//i.test(ua) ? 'Edge'
    : /OPR\//i.test(ua) ? 'Opera'
      : /Chrome\//i.test(ua) ? 'Chrome'
        : /Firefox\//i.test(ua) ? 'Firefox'
          : /Safari\//i.test(ua) ? 'Safari'
            : 'Browser';
  const os = /Windows/i.test(ua) ? 'Windows'
    : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
      : /Android/i.test(ua) ? 'Android'
        : /Mac OS X/i.test(ua) ? 'macOS'
          : /Linux/i.test(ua) ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || '';
}

function expiryIso(r) {
  return new Date(r.expiresAt).toISOString();
}

function expire(r) {
  if (r.status === 'pending' && r.expiresAt <= now()) {
    r.status = 'expired';
    // Drop the stale approve/deny prompt from the signed-in device(s).
    broadcastLoginRequestResolved(r.userId, {
      id: r.id,
      status: 'expired',
      email: r.email,
      device: r.device
    });
  }
  return r;
}

function isPending(r) {
  return expire(r).status === 'pending';
}

function publicRequest(r) {
  return {
    id: r.id,
    email: r.email,
    device: r.device,
    ip: r.ip,
    createdAt: new Date(r.createdAt).toISOString(),
    expiresAt: expiryIso(r),
    status: r.status
  };
}

// Drop resolved requests a few minutes after they were created; pending ones
// stay until they expire so the new device can still read their status.
function cleanup() {
  const cutoff = now() - REQUEST_TTL_MS;
  for (const r of requests.values()) {
    expire(r);
    if (r.status !== 'pending' && r.createdAt < cutoff) {
      requests.delete(r.id);
      byToken.delete(r.token);
    }
  }
}

function createLoginRequest(user, req, remember) {
  cleanup();
  const pending = [...requests.values()].filter((r) => r.userId === user.id && isPending(r));
  if (pending.length >= MAX_PENDING_PER_USER) return null;

  const token = crypto.randomBytes(32).toString('hex');
  const request = {
    id: crypto.randomBytes(12).toString('hex'),
    token,
    userId: user.id,
    email: user.email,
    device: deviceLabel(req.headers['user-agent']),
    ip: clientIp(req),
    remember: Boolean(remember),
    createdAt: now(),
    expiresAt: now() + REQUEST_TTL_MS,
    status: 'pending',
    consumed: false
  };
  requests.set(request.id, request);
  byToken.set(token, request.id);

  broadcastLoginRequest(user.id, publicRequest(request));
  return { token, expiresAt: expiryIso(request), device: request.device };
}

function getLoginRequest(token) {
  cleanup();
  const request = requests.get(byToken.get(token));
  return request ? expire(request) : null;
}

// Called only after an authenticated device approved the request. The raw
// token is a one-time capability proving the password was already checked.
function consumeLoginRequest(token) {
  const request = getLoginRequest(token);
  if (!request || request.status !== 'approved' || request.consumed) return null;
  request.consumed = true;
  request.status = 'used';
  requests.delete(request.id);
  byToken.delete(request.token);
  return request;
}

function listLoginRequests(userId) {
  cleanup();
  return [...requests.values()]
    .filter((r) => r.userId === userId && isPending(r))
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(publicRequest);
}

function resolve(id, userId, status) {
  cleanup();
  const request = requests.get(String(id));
  if (!request || request.userId !== userId || !isPending(request)) return null;
  request.status = status;
  request.resolvedAt = now();
  broadcastLoginRequestResolved(userId, { id: request.id, status, email: request.email, device: request.device });
  return request;
}

function approveLoginRequest(id, userId) {
  return resolve(id, userId, 'approved');
}

function denyLoginRequest(id, userId) {
  return resolve(id, userId, 'denied');
}

// The waiting device cancelled its own attempt — remove the prompt from the
// signed-in device(s) too.
function cancelLoginRequest(token) {
  const request = getLoginRequest(token);
  if (!request || !isPending(request)) return false;
  request.status = 'cancelled';
  request.resolvedAt = now();
  broadcastLoginRequestResolved(request.userId, {
    id: request.id,
    status: 'cancelled',
    email: request.email,
    device: request.device
  });
  return true;
}

// A password change invalidates every old session; any sign-in request that
// was waiting on those sessions must not be usable afterwards.
function clearLoginRequestsForUser(userId) {
  for (const request of [...requests.values()]) {
    if (request.userId === userId && !request.consumed) {
      request.status = 'expired';
      broadcastLoginRequestResolved(userId, {
        id: request.id,
        status: 'expired',
        email: request.email,
        device: request.device
      });
    }
  }
}

module.exports = {
  deviceLabel,
  clientIp,
  createLoginRequest,
  getLoginRequest,
  consumeLoginRequest,
  listLoginRequests,
  approveLoginRequest,
  denyLoginRequest,
  cancelLoginRequest,
  clearLoginRequestsForUser
};
