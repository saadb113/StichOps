const express = require('express');
const prisma = require('../lib/prisma');
const asyncHandler = require('../lib/asyncHandler');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { addClient, removeClient, safeWrite } = require('../lib/sse');
const { checkDueDates } = require('../lib/dueDates');
const { runMonthlyInvoicing } = require('../lib/monthlyInvoicing');
const { checkSlipsReady } = require('../lib/monthlySlipNotify');

const router = express.Router();

// Live push channel — the topbar bell subscribes to this and gets each new
// notification the instant it's created, instead of polling.
router.get('/stream', requireAuth, requireAdmin, (req, res) => {
  runBackgroundChecks();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  addClient(res, req.user.id);
  safeWrite(res, 'retry: 3000\n\n');

  let keepAlive = null;
  const cleanup = () => {
    clearInterval(keepAlive);
    removeClient(res);
  };
  keepAlive = setInterval(() => { if (!safeWrite(res, ': ping\n\n')) cleanup(); }, 25000);

  // Without an 'error' listener, a socket error on this long-lived response
  // is an unhandled 'error' event — which kills the whole Node process.
  res.on('error', cleanup);
  req.on('error', cleanup);
  req.on('close', cleanup);
});

// Background checks must never stop the bell from loading — log and move on.
async function runBackgroundChecks() {
  for (const [name, fn] of [['due dates', checkDueDates], ['monthly invoicing', runMonthlyInvoicing], ['slip notify', checkSlipsReady]]) {
    try {
      await fn();
    } catch (err) {
      console.error(`Background check failed (${name}):`, err);
    }
  }
}

// The bell popup shows only the newest few — older ones live on the
// /notifications page (fetched in pages below).
const POPUP_LIMIT = 15;

router.get('/', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  // No ?page → the popup's "latest updates" list, same array shape as before.
  if (!req.query.page) {
    await runBackgroundChecks();
    const notifications = await prisma.notification.findMany({ orderBy: { id: 'desc' }, take: POPUP_LIMIT });
    return res.json(notifications);
  }

  // ?page → one page of the full history for the Notifications screen, plus
  // per-filter counts so the All / Unread / Read tabs can show totals.
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
  const filter = String(req.query.filter || 'all');
  const where = filter === 'unread' ? { read: false } : filter === 'read' ? { read: true } : {};

  await runBackgroundChecks();

  const [items, total, all, unread] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize
    }),
    prisma.notification.count({ where }),
    prisma.notification.count(),
    prisma.notification.count({ where: { read: false } })
  ]);

  res.json({
    items,
    total,
    page,
    pageSize,
    counts: { all, unread, read: all - unread }
  });
}));

router.patch('/:id/read', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const existing = await prisma.notification.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'Notification not found.' });
  const updated = await prisma.notification.update({ where: { id }, data: { read: true } });
  res.json(updated);
}));

// Unread "a salesperson added a customer" notifications — drives the badge on
// the Customers nav item (counted server-side: the bell only keeps the last 15).
router.get('/new-customers/count', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const count = await prisma.notification.count({ where: { type: 'new_customer', read: false } });
  res.json({ count });
}));

// Opening the Customers page counts as having seen them — clears the badge.
router.post('/new-customers/read', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({ where: { type: 'new_customer', read: false }, data: { read: true } });
  res.json({ ok: true });
}));

router.post('/read-all', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({ where: { read: false }, data: { read: true } });
  res.json({ ok: true });
}));

module.exports = router;
