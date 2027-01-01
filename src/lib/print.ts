/**
 * Browser receipt printing for thermal (58mm / 80mm) and regular printers.
 *
 * The print window deliberately does NOT force `@page { size: 80mm }`: many
 * 58mm thermal Windows drivers reject a custom page size requested by Chrome
 * and fail with "Something went wrong when trying to print". Instead the
 * print job uses the paper size configured in the printer driver, and the
 * receipt stays narrow enough to fit both 58mm and 80mm rolls.
 */

const RECEIPT_CSS = `
  @page { margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    max-width: 72mm;
    margin: 0 auto;
    font-family: 'Courier New', Consolas, monospace;
    font-size: 11px;
    line-height: 1.35;
    padding: 3mm 2mm;
    color: #000;
    background: #fff;
    word-break: break-word;
  }
  h1, h2 { font-size: 15px; text-align: center; margin: 0 0 2px; letter-spacing: 1px; }
  .muted { font-size: 10px; text-align: center; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; font-size: 11px; }
  td { vertical-align: top; padding: 1px 0; }
  hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
  .tot { font-weight: bold; font-size: 12px; }
  .r { text-align: right; }
  center { text-align: center; }
  .page-break { break-before: page; page-break-before: always; }
`;

export function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Returns false when the popup is blocked so the caller can show guidance. */
export function printReceiptWindow(title: string, bodyHtml: string, extraCss = ""): boolean {
  if (typeof window === "undefined") return false;
  const win = window.open("", "_blank", "width=320,height=640");
  if (!win) return false;

  win.document.open();
  win.document.write(
    "<!doctype html><html><head><meta charset=\"utf-8\"><title>" +
      escapeHtml(title) +
      "</title><style>" +
      RECEIPT_CSS +
      extraCss +
      "</style></head><body>" +
      bodyHtml +
      "</body></html>"
  );
  win.document.close();
  win.focus();

  let fired = false;
  const fire = () => {
    if (fired) return;
    fired = true;
    try {
      win.print();
    } catch {
      // Browser/driver refused the print job; the app stays usable.
    }
  };
  win.onload = () => setTimeout(fire, 150);
  setTimeout(fire, 400);
  return true;
}
