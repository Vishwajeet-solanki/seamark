import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { safeFileName } from '@/shared/paths';
import type { FontChoice, PageExport } from '@/shared/reader-types';

/**
 * A document as a PDF: the reader's page (diagrams drawn, answers unfolded)
 * laid out for A4 paper in the light theme, printed by the system's PDF
 * engine and handed to the share sheet.
 */

/** A4 at 72 points per inch. */
const A4 = { width: 595, height: 842 };

const PRINT_CSS = `
@page { size: A4; margin: 16mm 14mm; }
html, body { background: #fff !important; margin: 0; padding: 0; }
.smk { min-height: 0 !important; background: #fff !important; }
.smk .smk-article { max-width: none !important; margin: 0 !important; padding: 0 !important; }
.smk h1, .smk h2, .smk h3, .smk h4 { break-after: avoid; page-break-after: avoid; }
.smk pre, .smk figure, .smk blockquote, .smk .callout, .smk tr, .smk img, .smk .katex-display { break-inside: avoid; page-break-inside: avoid; }
.smk .table-wrap { overflow: visible !important; }
.smk table { font-size: 0.85em; }
.smk .code-body pre { white-space: pre-wrap !important; overflow-wrap: anywhere; overflow: visible !important; }
.smk .diagram-canvas { overflow: visible !important; }
.smk .diagram-canvas svg { max-width: 100% !important; width: auto; height: auto !important; }
.smk details > summary::after { content: none !important; }
`;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** The page as one self-contained HTML document, ready to print. */
export function printableHtml(page: PageExport, title: string, font: FontChoice): string {
  // A stylesheet can't end its own <style> element early.
  const css = page.css.replace(/<\/style/gi, '<\\/style');
  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(page.lang || 'en')}"><head><meta charset="utf-8">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${css}</style><style>${PRINT_CSS}</style>`,
    '</head><body>',
    `<div class="smk" data-theme="light" data-font="${font}" data-host="print" style="--fs:11pt;--lh:1.5;--pad:0px">`,
    page.html,
    '</div></body></html>',
  ].join('');
}

/** Prints the page to a PDF named after the document, in the cache. */
export async function makePdf(page: PageExport, title: string, font: FontChoice): Promise<File> {
  const { uri } = await Print.printToFileAsync({ html: printableHtml(page, title, font), ...A4 });
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, `${safeFileName(title, 'Document')}.pdf`);
  if (target.exists) target.delete();
  await new File(uri).move(target);
  return target;
}

export async function sharePdf(file: File, title: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}
