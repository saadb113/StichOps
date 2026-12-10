const prisma = require('./prisma');
const { invoiceInclude } = require('./includes');
const { serializeInvoice } = require('./serialize');

// An invoice's stored total is the sum of its orders' prices, so it has to be
// recomputed whenever one of those orders changes price or is removed —
// otherwise the invoice list, the PDF's Total line and payment reminders keep
// showing the old amount while the order rows show the new one.
// Returns the refreshed, serialized invoice (or null if there isn't one).
async function syncInvoiceTotal(invoiceId, db = prisma) {
  if (!invoiceId) return null;
  const { _sum } = await db.order.aggregate({ where: { invoiceId }, _sum: { price: true } });
  const total = Math.round((_sum.price || 0) * 100) / 100;
  const updated = await db.invoice.update({ where: { id: invoiceId }, data: { total }, include: invoiceInclude });
  return serializeInvoice(updated);
}

module.exports = { syncInvoiceTotal };
