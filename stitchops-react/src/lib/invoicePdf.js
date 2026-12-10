import { fmt, invoicePeriodLabel, bankAccountLines } from './helpers';
import { renderTemplateToPdf } from './htmlToPdf';

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 'YYYY-MM-DD' -> '5 Mar 2026'
function formatInvoiceDate(d) {
  if (!d) return '';
  const dt = new Date(String(d).slice(0, 10) + 'T00:00:00.000Z');
  if (Number.isNaN(dt.getTime())) return String(d);
  return `${dt.getUTCDate()} ${dt.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dt.getUTCFullYear()}`;
}

// "14 Riverside Yard, Manchester, UK" -> ["14 Riverside Yard,", "Manchester, UK"]
function splitAddress(address) {
  if (!address) return [];
  const idx = address.indexOf(', ');
  if (idx === -1) return [address];
  return [address.slice(0, idx + 1), address.slice(idx + 2)];
}


export async function downloadInvoicePdf(args) {
  await renderInvoicePdf(args);
}

// The same PDF as a File, for attaching to the invoice email.
export async function buildInvoicePdfFile(args) {
  const blob = await renderInvoicePdf(args, 'blob');
  return new File([blob], invoicePdfName(args), { type: 'application/pdf' });
}

function invoicePdfName({ invoice, orders }) {
  return `${invoice.invoiceNo}-${invoicePeriodLabel(orders, invoice.generatedDate).replace('Month of ', '')}.pdf`;
}

async function renderInvoicePdf({ invoice, customer, company, orders, bankAccount }, output) {
  return renderTemplateToPdf({
    output,
    templatePath: '/pdf-templates/invoice.html',
    rootSelector: '.invoice-doc',
    singlePage: true,
    filename: invoicePdfName({ invoice, orders }),
    populate: (root) => {
      const set = (field, value) => {
        const el = root.querySelector(`[data-field="${field}"]`);
        if (el) el.textContent = value ?? '';
      };

      const invoiceLabel = invoice.invoiceNo + (invoice.version > 1 ? ` (v${invoice.version})` : '');
      set('doc-no', `# ${invoiceLabel}`);
      set('period', invoicePeriodLabel(orders, invoice.generatedDate));

      const addrEl = root.querySelector('[data-field="company-address"]');
      if (addrEl) {
        addrEl.innerHTML = splitAddress(company?.address).map((l) => `<div>${escapeHtml(l)}</div>`).join('');
      }

      set('bill-name', customer?.name);
      set('bill-company', customer?.company);
      set('bill-email', customer?.email);

      // Only the invoice carries an address (the salary slip doesn't) —
      // and it's the customer's full billing address, assembled from their
      // separate address/zip/country fields into one line.
      const address = [customer?.address, customer?.zip, customer?.country].filter(Boolean).join(', ');
      const addrRow = root.querySelector('[data-field="bill-address-row"]');
      if (address) {
        set('bill-address', address);
      } else if (addrRow) {
        addrRow.style.display = 'none';
      }

      const tbody = root.querySelector('[data-field="order-rows"]');
      if (tbody) {
        tbody.innerHTML = orders.map((o) => `
          <tr>
            <td>${escapeHtml(formatInvoiceDate(o.date))}</td>
            <td>${escapeHtml(o.name)}</td>
            <td>${escapeHtml(fmt(o.price, o.currency))}</td>
          </tr>
        `).join('');
      }
      set('total', fmt(invoice.total, invoice.currency));

      // The bank account passed in is already the one matching this
      // invoice's own currency (see call sites) — so its address, sort
      // code, IBAN etc. are specifically the ones for that currency, not
      // some other account's. If there's nothing on file, the whole box
      // is hidden rather than shown empty.
      const paymentBox = root.querySelector('[data-field="payment-details"]');
      const lines = bankAccount ? bankAccountLines(bankAccount) : [];
      if (paymentBox) {
        if (lines.length) {
          const fieldsEl = paymentBox.querySelector('[data-field="payment-fields"]');
          if (fieldsEl) {
            fieldsEl.innerHTML = lines.map((l) => `
              <div class="invoice-field"><span class="label">${escapeHtml(l.label)}:</span> <span class="value">${escapeHtml(l.value)}</span></div>
            `).join('');
          }
        } else {
          paymentBox.style.display = 'none';
        }
      }

      set('footer-email', company?.email);
      set('footer-contact', company?.contact);
    }
  });
}
