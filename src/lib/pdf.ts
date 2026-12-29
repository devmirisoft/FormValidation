import { chromium } from "playwright-core";

/**
 * A4 PDF of an app page: a headless browser opens `path` as the requesting user (their session cookie only),
 * waits for `selector`, and prints it with the print styles. So a PDF is exactly the print layout and shows
 * only what this user may see. Returns null when the page didn't render.
 */
export async function renderPdf(request: Request, path: string, selector: string): Promise<Uint8Array<ArrayBuffer> | null> {
  // ponytail: one browser per download (~1 s); keep a shared browser if PDFs get frequent.
  // Configured, never the request's Host header: that would let a caller point the browser (and cookies) elsewhere.
  const origin = (process.env.PDF_RENDER_ORIGIN ?? process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const renderHost = new URL(origin);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    browser = await chromium.launch({ executablePath: process.env.PDF_CHROMIUM_PATH || undefined });
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const cookies = (request.headers.get("cookie") ?? "")
      .split(";")
      .map((c) => c.trim())
      .filter(Boolean)
      .map((c) => {
        const i = c.indexOf("=");
        const name = i > 0 ? c.slice(0, i) : "";
        return {
          name, value: c.slice(i + 1), domain: renderHost.hostname, path: "/", httpOnly: true,
          secure: name.startsWith("__Secure-") || renderHost.protocol === "https:",
        };
      })
      .filter((c) => /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?$/.test(c.name));
    await context.addCookies(cookies);
    const page = await context.newPage();
    const res = await page.goto(`${origin}${path}`, { waitUntil: "load" });
    if (!res?.ok()) return null;
    await page.locator(selector).waitFor({ timeout: 15_000 });
    await page.evaluate(async (sel) => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll<HTMLImageElement>(`${sel} img`)].map((img) => img.decode().catch(() => undefined)));
    }, selector);
    return new Uint8Array(await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }));
  } finally {
    await browser?.close();
  }
}

export function pdfResponse(pdf: Uint8Array<ArrayBuffer>, filename: string): Response {
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
