import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

// Both invoice.html and payslip.html (public/pdf-templates/) are plain
// HTML/CSS design files someone can open and restyle directly in a
// browser — this loads one, hands its root element to a `populate`
// callback to fill in real data via [data-field] hooks, then rasterizes it
// (html2canvas) into a jsPDF page. That keeps the PDF pixel-faithful to
// whatever the template actually looks like, instead of us re-drawing the
// layout by hand with jsPDF primitives.

const templateCache = {};
async function loadTemplate(path) {
  if (!templateCache[path]) {
    templateCache[path] = fetch(path).then((r) => r.text());
  }
  return templateCache[path];
}

// `singlePage`: the PDF page keeps A4 width but takes whatever height the
// content needs — one continuous page, never split. Without it the root is
// rasterized once and sliced at A4 page height (used by the payslip).
// `output: 'blob'` returns the PDF as a Blob (e.g. to attach to an email)
// instead of saving it to the user's downloads.
export async function renderTemplateToPdf({ templatePath, rootSelector, populate, singlePage, filename, output }) {
  const html = await loadTemplate(templatePath);
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const styleText = [...parsed.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  const root = parsed.querySelector(rootSelector);

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.top = '0';
  container.style.left = '-99999px';
  container.style.zIndex = '-1';
  container.style.background = '#fff';

  const styleTag = document.createElement('style');
  styleTag.textContent = styleText;
  container.appendChild(styleTag);
  container.appendChild(root);
  document.body.appendChild(container);

  populate(root);

  // Web fonts load lazily — make sure the serif/sans faces are ready or the
  // rasterized PDF silently falls back to a system font.
  if (document.fonts) {
    try {
      await Promise.all([
        document.fonts.load('22px "STK Bureau Serif"'),
        document.fonts.load('12px "Inter Display"'),
        document.fonts.load('600 12px "Inter Display"')
      ]);
      await document.fonts.ready;
    } catch { /* fall back to whatever is available */ }
  }

  const img = root.querySelector('img');
  if (img && !img.complete) {
    await new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; });
  }

  try {
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    if (singlePage) {
      const pageCanvas = await html2canvas(root, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const fullHeight = (pageCanvas.height * pageWidth) / pageCanvas.width;
      const single = new jsPDF({ unit: 'pt', format: [pageWidth, fullHeight] });
      single.addImage(pageCanvas.toDataURL('image/png'), 'PNG', 0, 0, pageWidth, fullHeight);
      if (output === 'blob') return single.output('blob');
      single.save(filename);
      return;
    }

    const canvas = await html2canvas(root, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
    const imgData = canvas.toDataURL('image/png');

    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let remaining = imgHeight;
    let position = 0;
    let page = 0;
    while (remaining > 0) {
      if (page > 0) pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      remaining -= pageHeight;
      position -= pageHeight;
      page += 1;
    }

    if (output === 'blob') return pdf.output('blob');
    pdf.save(filename);
  } finally {
    document.body.removeChild(container);
  }
}
