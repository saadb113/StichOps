const prisma = require('./prisma');
const { parseDateOnly, toDateOnlyString } = require('./date');

// What order history a salesperson may see.
//
// A salesperson only sees orders of their own customers, and only orders from
// when the customer actually came into the app: an order dated more than
// HISTORY_GRACE_DAYS before the customer was added is old history (e.g.
// imported from a past sheet) and stays hidden from them. The grace window
// covers orders entered a little late, such as an order placed on Monday for a
// customer added on Wednesday. Admins are unaffected and always see everything.
//
// This is enforced on the server in every salesperson query — never just in
// the browser — so hidden orders are never sent to a salesperson at all.
const HISTORY_GRACE_DAYS = 30;
const DAY_MS = 86400000;

// First order date a salesperson may see for a customer added at `createdAt`.
function visibleFrom(createdAt) {
  return new Date(parseDateOnly(toDateOnlyString(createdAt)).getTime() - HISTORY_GRACE_DAYS * DAY_MS);
}

// Prisma `where` for the orders a salesperson may see.
async function salespersonOrderWhere(employeeId) {
  const customers = await prisma.customer.findMany({ where: { salespersonId: employeeId }, select: { id: true, createdAt: true } });
  if (!customers.length) return { id: -1 };
  return { OR: customers.map((c) => ({ customerId: c.id, date: { gte: visibleFrom(c.createdAt) } })) };
}

// For a single order that was loaded with its customer.
function orderVisibleToSalesperson(order, employeeId) {
  return order.customer.salespersonId === employeeId && order.date >= visibleFrom(order.customer.createdAt);
}

module.exports = { salespersonOrderWhere, orderVisibleToSalesperson, visibleFrom, HISTORY_GRACE_DAYS };
