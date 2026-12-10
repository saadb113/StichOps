import { invoicePeriodLabel } from './helpers';

// The wording used until the admin saves their own default.
export const DEFAULT_INVOICE_SUBJECT = 'Invoice {{invoiceNo}} ({{period}})';
export const DEFAULT_INVOICE_BODY =
  '<div>Dear {{name}},</div><div><br></div><div>I hope you are doing well. Please find attached invoice {{invoiceNo}} for {{period}}, totalling {{amount}}.</div><div><br></div><div>We would be grateful if you could arrange payment at your earliest convenience. Please do not hesitate to get in touch if you have any questions.</div><div><br></div><div>Thank you for your continued business.</div><div><br></div><div>Kind regards,</div><div>{{company}}</div>';

export const INVOICE_EMAIL_PLACEHOLDERS = [
  ['{{name}}', "customer's contact name"],
  ['{{company}}', 'your company name'],
  ['{{period}}', 'e.g. Month of October'],
  ['{{invoiceNo}}', 'invoice number'],
  ['{{amount}}', 'e.g. GBP 428.00']
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Fills the {{placeholders}} for one invoice. `html` escapes the values.
export function fillInvoiceTemplate(text, { invoice, customer, company, orders }, html = false) {
  const values = {
    name: customer?.name || customer?.company || '',
    company: company?.name || 'The Elegants Design',
    period: invoicePeriodLabel(orders || [], invoice.generatedDate),
    invoiceNo: invoice.invoiceNo,
    amount: `${invoice.currency} ${Number(invoice.total).toFixed(2)}`
  };
  return String(text).replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in values ? (html ? esc(values[k]) : values[k]) : m));
}

// What would be sent for this invoice: its own wording, else the company
// default, else the built-in one — placeholders already filled in.
export function resolveInvoiceEmail(ctx) {
  const { invoice, company } = ctx;
  return {
    subject: fillInvoiceTemplate(invoice.emailSubject || company?.invoiceEmailSubject || DEFAULT_INVOICE_SUBJECT, ctx),
    html: fillInvoiceTemplate(invoice.emailBody || company?.invoiceEmailBody || DEFAULT_INVOICE_BODY, ctx, true)
  };
}
