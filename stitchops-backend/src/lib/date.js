// All "date-only" fields (order date, invoice dates, comment date, ...) are
// stored as Postgres DATE columns and travel over the wire as plain
// "YYYY-MM-DD" strings, matching what the frontend already expects.
// We always anchor to UTC midnight so no local timezone ever shifts the day.

function parseDateOnly(str) {
  return new Date(str + 'T00:00:00.000Z');
}

function toDateOnlyString(date) {
  if (!date) return null;
  return new Date(date).toISOString().slice(0, 10);
}

// The business runs on Pakistan time: "today" (and so "this month", payout
// days and the 1st-of-month invoice run) follows the Karachi calendar, not
// UTC — otherwise the day would only turn over at 5 AM in Karachi.
const APP_TIME_ZONE = 'Asia/Karachi';

function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: APP_TIME_ZONE });
}

// Today's Karachi date as numbers: { year, month (0-11), day }.
function todayParts() {
  const [y, m, d] = today().split('-').map(Number);
  return { year: y, month: m - 1, day: d };
}

// The instant Karachi's current day began (for "created today" checks on
// timestamp columns).
function startOfTodayInstant() {
  return new Date(`${today()}T00:00:00+05:00`);
}

module.exports = { parseDateOnly, toDateOnlyString, today, todayParts, startOfTodayInstant, APP_TIME_ZONE };
