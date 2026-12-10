// Fills a TEST database (staging) with six months of realistic fake data:
// bank accounts, salespeople + designers with logins, customers, orders,
// monthly invoices (paid / unpaid), approved salary slips, expenses, ...
//
// !! It WIPES every table first (company SMTP settings and logo are kept). !!
//
//   Preview only (runs everything, then rolls back — changes nothing):
//     node prisma/seed-staging.js --dry-run
//   Really seed (needs the confirmation variable):
//     SEED_CONFIRM=wipe-and-seed node prisma/seed-staging.js
//   (PowerShell:  $env:SEED_CONFIRM='wipe-and-seed'; node prisma/seed-staging.js)
//
// Logins (all passwords: admin123):
//   test@theelegantsdesign.com          admin
//   <firstname>@test.theelegantsdesign.com   each salesperson / designer
//
// Every customer email is one of four inboxes, so invoice emails sent from
// staging only ever reach the team. The data is generated with a fixed seed,
// so running it again gives the same dataset (dates move with "today").

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');
const PASSWORD = 'admin123';
const CUSTOMER_INBOXES = ['razeenbaig10@gmail.com', 'saadbaig789@gmail.com', 'razeenbaig20@gmail.com', 'bricksseohq@gmail.com'];

// ---------- deterministic randomness ----------
let seedState = 20261210;
function rnd() {
  seedState |= 0; seedState = (seedState + 0x6D2B79F5) | 0;
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const round2 = (n) => Math.round(n * 100) / 100;

// ---------- dates (all date-only, UTC midnight, "today" in Karachi) ----------
const k = new Date(Date.now() + 5 * 3600e3);
const TODAY = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate());
const DAY = 86400000;
const monthStart = (offset) => Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + offset, 1); // offset 0 = this month
const monthEnd = (offset) => monthStart(offset + 1) - DAY;
const dt = (ms) => new Date(ms);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// ---------- reference data ----------
const RATES = { USD: 280.5, GBP: 355.2, EUR: 305.8, AUD: 184.6, PKR: 1 };

const BANKS = [
  { country: 'United Kingdom', currency: 'GBP', accountName: 'The Elegants Design Ltd', accountHolder: 'The Elegants Design Ltd', accountNo: '31926819', sortCode: '60-16-13', iban: 'GB29NWBK60161331926819', bic: 'NWBKGB2L', address: '14 Riverside Yard, Manchester, UK' },
  { country: 'United States', currency: 'USD', accountName: 'The Elegants Design LLC', accountHolder: 'The Elegants Design LLC', accountNo: '004512398', routingNumber: '026009593', accountType: 'Checking', address: '120 Market Street, Austin, TX' },
  { country: 'Germany', currency: 'EUR', accountName: 'The Elegants Design', accountHolder: 'The Elegants Design', accountNo: '0532013000', iban: 'DE89370400440532013000', bic: 'COBADEFFXXX', address: 'Berlin, Germany' },
  { country: 'Australia', currency: 'AUD', accountName: 'The Elegants Design Pty', accountHolder: 'The Elegants Design Pty', accountNo: '11223344', bsb: '062-000', bic: 'CTBAAU2S', address: 'Sydney NSW, Australia' },
  { country: 'Pakistan', currency: 'PKR', accountName: 'The Elegants Design', accountHolder: 'Shaheer Baig', accountNo: '0012345678901', iban: 'PK36SCBL0000001123456702', bic: 'SCBLPKKX', address: 'Karachi, Pakistan' }
];

const SALES = [
  { name: 'Ayesha Khan', designation: 'Senior Account Executive', base: 140000, rate: 10 },
  { name: 'Daniyal Raza', designation: 'Account Executive', base: 110000, rate: 10 },
  { name: 'Talha Siddiqui', designation: 'Account Executive', base: 100000, rate: 12 },
  { name: 'Mariam Noor', designation: 'Junior Account Executive', base: 85000, rate: 8 }
];
const DESIGNERS = [
  { name: 'Rehan Iqbal', designation: 'Senior Digitizer', base: 110000 },
  { name: 'Sana Malik', designation: 'Digitizer', base: 95000 },
  { name: 'Bilal Ahmed', designation: 'Digitizer', base: 85000 },
  { name: 'Hira Tariq', designation: 'Junior Digitizer', base: 70000 }
];

// [company, contact, country, currency, email client]
const CUSTOMERS = [
  ['Northbridge Retail Ltd', 'James Whitfield', 'United Kingdom', 'GBP', 'Outlook'],
  ['Stitch & Thread Co', 'Olivia Hart', 'United Kingdom', 'GBP', 'Gmail'],
  ['Mersey Workwear', 'Callum Reid', 'United Kingdom', 'GBP', 'Outlook'],
  ['The Trophy Hut', 'Priya Shah', 'United Kingdom', 'GBP', 'Gmail'],
  ['Highland Caps', 'Fraser Gunn', 'United Kingdom', 'GBP', 'Gmail'],
  ['Solaris Apparel Co', 'Carla Mendes', 'United States', 'USD', 'Gmail'],
  ['Lone Star Tees', 'Travis Boone', 'United States', 'USD', 'Outlook'],
  ['Brooklyn Uniform Supply', 'Dana Kowalski', 'United States', 'USD', 'Gmail'],
  ['Pacific Embroidery', 'Kenji Mori', 'United States', 'USD', 'Gmail'],
  ['Maple Leaf Promotions', 'Ethan Clarke', 'United States', 'USD', 'Outlook'],
  ['Cedar Ridge Outfitters', 'Megan Foster', 'United States', 'USD', 'Gmail'],
  ['Fischer & Bloom Textiles', 'Hannah Fischer', 'Germany', 'EUR', 'Outlook'],
  ['Atelier Lumière', 'Camille Laurent', 'France', 'EUR', 'Gmail'],
  ['Haft Komputerowy', 'Pawel Nowak', 'Poland', 'EUR', 'Gmail'],
  ['Workwear Hückelhoven', 'Jonas Becker', 'Germany', 'EUR', 'Outlook'],
  ['Madrid Bordados', 'Lucia Romero', 'Spain', 'EUR', 'Gmail'],
  ['Southport Uniforms', "Liam O'Rourke", 'Australia', 'AUD', 'Gmail'],
  ['Bondi Branding', 'Chloe Sutton', 'Australia', 'AUD', 'Outlook'],
  ['Outback Caps', 'Jack Mitchell', 'Australia', 'AUD', 'Gmail'],
  ['Perth Promo House', 'Mia Thompson', 'Australia', 'AUD', 'Gmail'],
  ['Harbour Sports Club', 'Noah Fraser', 'Australia', 'AUD', 'Outlook'],
  ['Lakeside Schoolwear', 'Grace Allen', 'United Kingdom', 'GBP', 'Gmail'],
  ['Windy City Jackets', 'Marcus Webb', 'United States', 'USD', 'Gmail'],
  ['Nordic Knit Studio', 'Elsa Lindqvist', 'Germany', 'EUR', 'Gmail']
];

const ORDER_NAMES = [
  'Left chest logo digitizing', 'Cap 3D puff embroidery', 'Jacket back patch', 'Polo crest redesign', 'Hoodie sleeve text',
  'Team name lettering', 'Beanie woven label', 'Tote bag motif', 'Apron logo vector', 'Uniform badge set',
  'Sleeve flag patch', 'Monogram set', 'Event tee artwork', 'Golf shirt logo', 'Workwear name tags', 'Vest back print file'
];
const PAY_METHODS = ['Stripe', 'Wise', 'Bank Transfer'];
const PRICE_RANGE = { GBP: [12, 70], USD: [15, 85], EUR: [14, 75], AUD: [20, 110] };
const COUNTRY_ADDRESS = { 'United Kingdom': ['12 High Street', 'Manchester', 'M1 4BT'], 'United States': ['410 Main Street', 'Austin', '73301'], Germany: ['Hauptstrasse 8', 'Berlin', '10115'], France: ['5 Rue de Rivoli', 'Paris', '75001'], Poland: ['ul. Długa 14', 'Gdańsk', '80-827'], Spain: ['Calle Mayor 22', 'Madrid', '28013'], Australia: ['88 George Street', 'Sydney', '2000'] };

const invoicePrefix = (company, contact) => {
  const l = (s) => (s || '').toUpperCase().replace(/[^A-Z]/g, '');
  return (l(company).slice(0, 2) || 'XX').padEnd(2, 'X') + (l(contact).slice(0, 1) || 'X');
};
const slipPrefix = (name) => ((name || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'EMP').padEnd(3, 'X');

async function build(tx) {
  const company = await tx.company.findUnique({ where: { id: 1 } });

  // ---- wipe (children first) ----
  for (const m of ['payslipBonus', 'orderComment', 'order', 'invoice', 'payslip', 'notification', 'passwordResetToken', 'passwordResetRequest', 'user', 'companyEmail', 'customer', 'employee', 'bankAccount', 'expense', 'currencyRate', 'employeeCategory', 'importBatch']) {
    await tx[m].deleteMany({});
  }

  await tx.company.upsert({
    where: { id: 1 },
    update: { name: 'The Elegants Design', address: '14 Riverside Yard, Manchester, UK', email: 'test@theelegantsdesign.com', contact: '+92 313 2799726', defaultCurrency: 'PKR' },
    create: { id: 1, name: 'The Elegants Design', address: '14 Riverside Yard, Manchester, UK', email: 'test@theelegantsdesign.com', contact: '+92 313 2799726', defaultCurrency: 'PKR' }
  });
  void company; // SMTP settings + logo stay as they were (upsert only touches the fields above)

  await tx.currencyRate.createMany({ data: Object.entries(RATES).filter(([c]) => c !== 'PKR').map(([currency, rate]) => ({ currency, rate })) });
  await tx.employeeCategory.createMany({ data: [{ name: 'Salesperson' }, { name: 'Designer' }] });
  await tx.bankAccount.createMany({ data: BANKS.map((b, i) => ({ id: i + 1, ...b })) });
  const bankByCcy = Object.fromEntries(BANKS.map((b, i) => [b.currency, i + 1]));

  // ---- employees + logins ----
  const hash = await bcrypt.hash(PASSWORD, 10);
  const employees = [];
  let empId = 1;
  for (const s of SALES) employees.push({ id: empId++, role: 'Salesperson', ...s });
  for (const d of DESIGNERS) employees.push({ id: empId++, role: 'Designer', rate: 10, ...d });
  const slipSeq = {};
  await tx.employee.createMany({
    data: employees.map((e) => ({
      id: e.id, name: e.name, role: e.role, designation: e.designation, currency: 'PKR', baseSalary: e.base,
      payoutDay: e.role === 'Salesperson' ? 28 : 25, commissionRate: e.rate,
      email: e.name.split(' ')[0].toLowerCase() + '@test.theelegantsdesign.com', contact: '+92 3' + int(10, 49) + ' ' + int(1000000, 9999999),
      slipPrefix: slipPrefix(e.name), createdAt: dt(monthStart(-8))
    }))
  });
  await tx.user.createMany({
    data: [
      { id: 1, email: 'test@theelegantsdesign.com', passwordHash: hash, role: 'ADMIN', employeeId: null, mustChangePassword: false, welcomed: true },
      ...employees.map((e, i) => ({
        id: i + 2, email: e.name.split(' ')[0].toLowerCase() + '@test.theelegantsdesign.com', passwordHash: hash,
        role: e.role === 'Salesperson' ? 'SALESPERSON' : 'EMPLOYEE', employeeId: e.id, mustChangePassword: false, welcomed: true
      }))
    ]
  });
  const sales = employees.filter((e) => e.role === 'Salesperson');
  const designers = employees.filter((e) => e.role === 'Designer');

  // Shared inboxes (some watched by one salesperson, one by two).
  const inboxes = [['sales1@test.theelegantsdesign.com', [1]], ['sales2@test.theelegantsdesign.com', [2, 3]], ['sales3@test.theelegantsdesign.com', [4]], ['info@test.theelegantsdesign.com', []]];
  for (const [email, ids] of inboxes) {
    await tx.companyEmail.create({ data: { email, employees: { connect: ids.map((id) => ({ id })) } } });
  }

  // ---- customers ----
  // Join dates: most are 6+ months old, a few joined later, two are brand new.
  const joinOffsets = CUSTOMERS.map((_, i) => (i < 14 ? -6 : i < 18 ? -4 : i < 21 ? -2 : i === 21 ? -1 : 0));
  const customers = CUSTOMERS.map(([companyName, contact, country, currency, emailClient], i) => {
    const joinMs = Math.min(TODAY, monthStart(joinOffsets[i]) + int(0, 20) * DAY);
    const owner = i % 9 === 8 ? null : sales[i % sales.length]; // a few belong to the company itself
    const [street, city, zip] = COUNTRY_ADDRESS[country];
    const isNew = i >= 22;
    return {
      id: i + 1, customerCode: 'CUST-' + (1001 + i), name: contact, company: companyName, country, currency,
      address: street + ', ' + city, zip, email: CUSTOMER_INBOXES[i % CUSTOMER_INBOXES.length], emailClient,
      contact: '+' + int(10, 99) + ' ' + int(100, 999) + ' ' + int(100000, 999999),
      salespersonId: owner ? owner.id : null, receivedEmail: owner ? 'sales' + ((owner.id % 3) + 1) + '@test.theelegantsdesign.com' : 'info@test.theelegantsdesign.com',
      status: isNew ? 'Free Trial' : 'Paid', invoiceDay: pick([1, 1, 1, 5, 15]),
      notes: pick(['', '', 'Prefers PNG proofs before approval.', 'Always check thread count.', 'Pays via Wise.', 'Rush jobs are common.']),
      invoicePrefix: invoicePrefix(companyName, contact), nextInvoiceSeq: 1,
      preferredBankAccountId: bankByCcy[currency], createdAt: dt(joinMs), joinMs, isNew,
      // Some stop ordering part-way so the Dormant / Inactive statuses show up.
      stopsAfter: [3, 9, 15, 19].includes(i) ? monthStart(-2) : null
    };
  });

  // ---- orders ----
  const orders = [];
  for (const c of customers) {
    if (c.isNew && c.id === 24) continue; // one new customer has no orders yet
    const owner = sales.find((s) => s.id === c.salespersonId);
    const firstMonth = Math.max(-6, joinOffsets[c.id - 1]);
    for (let m = firstMonth; m <= 0; m++) {
      const from = Math.max(monthStart(m), c.joinMs);
      const to = Math.min(monthEnd(m), TODAY);
      if (to < from) continue;
      if (c.stopsAfter && monthStart(m) >= c.stopsAfter) continue;
      const count = chance(0.15) ? 0 : int(1, 4);
      for (let n = 0; n < count; n++) {
        const date = from + int(0, Math.max(0, Math.floor((to - from) / DAY))) * DAY;
        const ageDays = (TODAY - date) / DAY;
        let status = 'Completed';
        if (ageDays <= 20) status = pick(['Completed', 'Completed', 'Pending', 'Pending', 'Pending', 'Rush', 'On hold']);
        else if (chance(0.02)) status = 'Cancelled';
        const [lo, hi] = PRICE_RANGE[c.currency];
        orders.push({
          id: orders.length + 1, customerId: c.id, name: pick(ORDER_NAMES), date: dt(date), price: round2(lo + rnd() * (hi - lo)), currency: c.currency,
          designerId: pick(designers).id, productionCost: int(1200, 6500), productionCostCurrency: 'PKR',
          commissionRate: owner ? owner.rate : 10, status, commissionPaid: false, productionPaid: false,
          commissionPayslipId: null, productionPayslipId: null, invoiceId: null, externallyBilled: false, createdAt: dt(date), _date: date
        });
      }
    }
  }

  // ---- invoices: one per customer per closed month (completed orders) ----
  const invoices = [];
  for (const c of customers) {
    for (let m = -6; m <= -1; m++) {
      const lines = orders.filter((o) => o.customerId === c.id && o.status === 'Completed' && o._date >= monthStart(m) && o._date <= monthEnd(m));
      if (!lines.length) continue;
      const generated = monthStart(m + 1);
      if (generated > TODAY) continue;
      const seq = c.nextInvoiceSeq++;
      const paid = m <= -3 ? chance(0.9) : m === -2 ? chance(0.55) : chance(0.2);
      const inv = {
        id: invoices.length + 1, customerId: c.id, invoiceNo: `${c.invoicePrefix}-${String(seq).padStart(4, '0')}`, version: 1,
        total: round2(lines.reduce((s, o) => s + o.price, 0)), currency: c.currency, generatedDate: dt(generated), approvedDate: dt(generated),
        paymentStatus: paid ? 'Completed' : 'Pending', bankAccountId: bankByCcy[c.currency]
      };
      if (paid) {
        const paidMs = Math.min(TODAY, generated + int(1, 20) * DAY);
        inv.paidDate = dt(paidMs); inv.paymentMethod = pick(PAY_METHODS); inv.paymentNote = chance(0.2) ? 'Paid in full' : null;
      }
      invoices.push(inv);
      lines.forEach((o) => { o.invoiceId = inv.id; });
    }
  }
  // invoiceNo must be unique even when two customers share a prefix.
  const seen = new Set();
  invoices.forEach((inv) => {
    let n = inv.invoiceNo; let bump = 0;
    while (seen.has(n)) { bump++; n = inv.invoiceNo.replace(/-(\d+)$/, (_, d) => '-' + String(Number(d) + 1000 * bump).padStart(4, '0')); }
    inv.invoiceNo = n; seen.add(n);
  });

  // ---- salary slips: approved for months -6..-2, the last closed month (-1) stays open ----
  const payslips = []; const bonuses = [];
  for (const e of employees) {
    let seq = 1;
    for (let m = -6; m <= -2; m++) {
      const periodEnd = monthEnd(m);
      const eligible = e.role === 'Salesperson'
        ? orders.filter((o) => o.status === 'Completed' && !o.commissionPaid && o._date <= periodEnd && customers[o.customerId - 1].salespersonId === e.id)
        : orders.filter((o) => o.status === 'Completed' && !o.productionPaid && o._date <= periodEnd && o.designerId === e.id);
      const variable = eligible.reduce((s, o) => s + (e.role === 'Salesperson' ? o.price * (o.commissionRate / 100) * RATES[o.currency] : o.productionCost), 0);
      const slipBonuses = [];
      if (chance(0.25)) slipBonuses.push({ label: pick(['Performance Bonus', 'Eid Bonus', 'Overtime']), amount: pick([5000, 10000, 15000]) });
      if (chance(0.1)) slipBonuses.push({ label: 'Deduction', amount: -3000 });
      const bonusTotal = slipBonuses.reduce((s, b) => s + b.amount, 0);
      const id = payslips.length + 1;
      payslips.push({
        id, employeeId: e.id, slipNo: `${slipPrefix(e.name)}-${String(seq++).padStart(4, '0')}`, total: round2(e.base + variable + bonusTotal),
        currency: 'PKR', baseSalary: e.base, commission: round2(variable), bonusTotal, approvedDate: dt(Math.min(TODAY, monthStart(m + 1) + 2 * DAY)), paymentStatus: 'Completed'
      });
      slipBonuses.forEach((b) => bonuses.push({ payslipId: id, ...b }));
      eligible.forEach((o) => {
        if (e.role === 'Salesperson') { o.commissionPaid = true; o.commissionPayslipId = id; } else { o.productionPaid = true; o.productionPayslipId = id; }
      });
      e.lastApproved = monthStart(m); e.nextSlipSeq = seq;
    }
  }
  for (const e of employees) {
    await tx.employee.update({ where: { id: e.id }, data: { lastSlipApprovedPeriod: dt(e.lastApproved), nextSlipSeq: e.nextSlipSeq } });
  }

  // ---- write everything ----
  const strip = (o) => { const x = { ...o }; delete x._date; delete x.joinMs; delete x.isNew; delete x.stopsAfter; return x; };
  await tx.customer.createMany({ data: customers.map(strip) });
  await tx.invoice.createMany({ data: invoices });
  await tx.payslip.createMany({ data: payslips });
  await tx.payslipBonus.createMany({ data: bonuses });
  await tx.order.createMany({ data: orders.map(strip) });

  const comments = [];
  orders.filter((o) => o.status !== 'Cancelled').slice(-60).forEach((o, i) => {
    if (i % 4 !== 0) return;
    const author = designers.find((d) => d.id === o.designerId).name;
    comments.push({ orderId: o.id, author, date: o.date, text: pick(['Proof sent for approval.', 'Client asked for a slightly larger logo.', 'Thread count confirmed — proceeding.', 'Updated file, resent to client.']) });
  });
  await tx.orderComment.createMany({ data: comments });

  const expenseLabels = [['Office rent', 85000], ['Software & tools', 24000], ['Internet & utilities', 18000]];
  const expenses = [];
  for (let m = -6; m <= 0; m++) {
    const key = iso(monthStart(m)).slice(0, 7);
    expenseLabels.forEach(([label, amount]) => expenses.push({ month: key, label, amount: amount + int(-2000, 3000) }));
  }
  await tx.expense.createMany({ data: expenses });

  await tx.notification.createMany({
    data: [
      { type: 'new_customer', message: `${sales[0].name} added a new customer — ${customers[22].company}.`, link: '/customers/23', employeeId: sales[0].id, read: false },
      { type: 'new_customer', message: `${sales[1].name} added a new customer — ${customers[23].company}.`, link: '/customers/24', employeeId: sales[1].id, read: false },
      { type: 'new_customer', message: `${sales[2].name} added a new customer — ${customers[21].company}.`, link: '/customers/22', employeeId: sales[2].id, read: true }
    ]
  });

  // ---- counters + id sequences ----
  await tx.counter.upsert({
    where: { id: 1 },
    update: { nextInvoiceNo: invoices.length + 1, nextCustomerCode: 1001 + customers.length, lastAutoInvoiceRun: dt(monthStart(-1)), lastSlipNotifyRun: dt(monthStart(-1)) },
    create: { id: 1, nextInvoiceNo: invoices.length + 1, nextCustomerCode: 1001 + customers.length, lastAutoInvoiceRun: dt(monthStart(-1)), lastSlipNotifyRun: dt(monthStart(-1)) }
  });
  for (const t of ['Order', 'Invoice', 'Customer', 'Employee', 'User', 'BankAccount', 'Payslip']) {
    await tx.$executeRawUnsafe(`SELECT setval(pg_get_serial_sequence('"${t}"', 'id'), COALESCE((SELECT MAX(id) FROM "${t}"), 0) + 1, false)`);
  }
  for (const c of customers) {
    await tx.customer.update({ where: { id: c.id }, data: { nextInvoiceSeq: c.nextInvoiceSeq } });
  }

  const paidInv = invoices.filter((i) => i.paymentStatus === 'Completed').length;
  return {
    employees: employees.length, customers: customers.length, orders: orders.length, invoices: invoices.length,
    invoicesPaid: paidInv, invoicesUnpaid: invoices.length - paidInv, payslips: payslips.length, bonuses: bonuses.length, expenses: expenses.length
  };
}

async function main() {
  const host = (process.env.DATABASE_URL || '').replace(/^.*@/, '').replace(/[/?].*$/, '');
  console.log(`Database: ${host}`);
  if (!DRY_RUN && process.env.SEED_CONFIRM !== 'wipe-and-seed') {
    console.error('Refusing to run: this wipes the database. Re-run with SEED_CONFIRM=wipe-and-seed (or add --dry-run to preview).');
    process.exit(1);
  }
  class Rollback extends Error {}
  let summary;
  try {
    await prisma.$transaction(async (tx) => {
      summary = await build(tx);
      if (DRY_RUN) throw new Rollback('dry run');
    }, { timeout: 600000, maxWait: 60000 });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  console.log(DRY_RUN ? 'Dry run OK — everything was rolled back, nothing changed.' : 'Seeded.');
  console.log(summary);
  if (!DRY_RUN) console.log('Admin login: test@theelegantsdesign.com / ' + PASSWORD);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
