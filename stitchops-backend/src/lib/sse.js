// A minimal Server-Sent Events hub for pushing admin notifications live,
// so the topbar bell updates the instant something happens — no polling.
const clients = new Map(); // response -> the user id that opened the stream

// A browser tab closing, a phone sleeping or the proxy dropping the
// connection can leave a dead socket in the set; writing to it throws.
// That must only drop that one client — never crash the server.
function safeWrite(res, chunk) {
  if (res.writableEnded || res.destroyed) {
    clients.delete(res);
    return false;
  }
  try {
    res.write(chunk);
    return true;
  } catch (err) {
    clients.delete(res);
    return false;
  }
}

function addClient(res, userId) {
  clients.set(res, userId);
}

function removeClient(res) {
  clients.delete(res);
}

function broadcastNotification(notification) {
  const payload = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
  for (const res of [...clients.keys()]) safeWrite(res, payload);
}

// Sent after a password change/reset so every open tab for that user drops
// its local session immediately, instead of waiting for its next API request
// to 401. Scoped by user id so one admin's password change never logs out
// another admin's active session.
function broadcastSessionInvalidated(userId) {
  const payload = 'event: logout\ndata: {}\n\n';
  for (const [res, clientUserId] of [...clients.entries()]) {
    if (userId == null || clientUserId === userId) safeWrite(res, payload);
  }
}

// True when this user currently has at least one open admin tab connected.
// Used by the new-device login approval flow: no active tab means no one to
// ask, so a new admin login proceeds normally.
function hasClientsForUser(userId) {
  for (const clientUserId of clients.values()) if (clientUserId === userId) return true;
  return false;
}

function sendToUser(userId, chunk) {
  for (const [res, clientUserId] of [...clients.entries()]) {
    if (clientUserId === userId) safeWrite(res, chunk);
  }
}

function broadcastLoginRequest(userId, request) {
  sendToUser(userId, `event: login-request\ndata: ${JSON.stringify(request)}\n\n`);
}

function broadcastLoginRequestResolved(userId, request) {
  sendToUser(userId, `event: login-request-resolved\ndata: ${JSON.stringify(request)}\n\n`);
}

module.exports = {
  addClient,
  removeClient,
  broadcastNotification,
  broadcastSessionInvalidated,
  broadcastLoginRequest,
  broadcastLoginRequestResolved,
  hasClientsForUser,
  safeWrite
};
