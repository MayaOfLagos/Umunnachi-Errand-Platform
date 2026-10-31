import { chromium } from 'playwright';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { statSync } from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function generatePDF() {
  const htmlPath = resolve(__dirname, 'prospectus.html');
  const pdfPath = resolve(__dirname, 'Errand_Platform_Investor_Prospectus.pdf');

  console.log('Launching Chromium for PDF generation...');
  const browser = await chromium.launch();
  const page = await browser.newPage();

  console.log(`Loading HTML from: ${htmlPath}`);
  await page.goto(`file://${htmlPath}`, { waitUntil: 'networkidle' });

  // Wait for Google fonts to finish loading
  await page.evaluateHandle('document.fonts.ready');

  console.log('Rendering high-resolution PDF...');
  await page.pdf({
    path: pdfPath,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  });

  await browser.close();

  const stats = statSync(pdfPath);
  const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
  console.log(`✓ PDF successfully generated at: ${pdfPath} (${sizeMB} MB, ${stats.size} bytes)`);
}

generatePDF().catch((err) => {
  console.error('✗ Failed to generate PDF:', err);
  process.exit(1);
});
