import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { illustratedPdf, scannedPdf, textPdf } from "./pdf-fixture";

for (const ocr of [false, true]) {
  test(`converts ${ocr ? "a scanned PDF with OCR" : "a text PDF"} without uploading it`, async ({ context, page, baseURL }) => {
    const requests: string[] = [];
    const unexpectedRequests: string[] = [];
    const workers: string[] = [];
    context.on("request", (request) => {
      const url = new URL(request.url());
      if (!["http:", "https:"].includes(url.protocol)) return;
      requests.push(url.pathname);
      const appAsset = url.pathname === "/en" || url.pathname.startsWith("/_next/static/") || (ocr && url.pathname.startsWith("/ocr/"));
      if (url.origin !== baseURL || !appAsset || request.method() !== "GET" || request.postDataBuffer() !== null || url.search) {
        unexpectedRequests.push(`${request.method()} ${url.href}`);
      }
    });
    page.on("worker", (worker) => workers.push(worker.url()));
    page.on("websocket", (socket) => unexpectedRequests.push(socket.url()));
    const response = await page.goto("/en");
    expect(response?.headers()).toMatchObject({
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "content-security-policy-report-only": expect.stringContaining("frame-ancestors 'none'"),
    });

    const buffer = ocr ? await scannedPdf(page) : textPdf();
    await page.locator('input[type="file"]').setInputFiles({ name: "local-check.pdf", mimeType: "application/pdf", buffer });
    if (ocr) await page.getByRole("switch", { name: "Recognize text (OCR)" }).check();
    await page.getByRole("button", { name: "Convert to EPUB" }).click();

    const downloadLink = page.getByRole("link", { name: "Download EPUB" });
    await expect(downloadLink).toBeVisible({ timeout: 30_000 });
    const [download] = await Promise.all([page.waitForEvent("download"), downloadLink.click()]);
    const files = unzipSync(await readFile(await download.path()));
    expect(strFromU8(files.mimetype)).toBe("application/epub+zip");
    expect(strFromU8(files["EPUB/chapter-1.xhtml"])).toMatch(ocr ? /LOCAL\s+SCAN\s+CHECK/ : /LOCAL TEXT CHECK/);
    expect(workers.length).toBeGreaterThan(0);
    if (ocr) {
      expect(requests).toContain("/ocr/worker.min.js");
      expect(requests).toContain("/ocr/eng.traineddata.gz");
    }
    expect(unexpectedRequests).toEqual([]);
  });
}

test("keeps a nested illustration between the surrounding text in a reflowable EPUB", async ({ page }) => {
  await page.goto("/en");
  await page.locator('input[type="file"]').setInputFiles({
    name: "illustrated.pdf", mimeType: "application/pdf", buffer: illustratedPdf(),
  });
  await page.getByRole("button", { name: "Convert to EPUB" }).click();
  const downloadLink = page.getByRole("link", { name: "Download EPUB" });
  const [download] = await Promise.all([page.waitForEvent("download"), downloadLink.click()]);
  const files = unzipSync(await readFile(await download.path()));
  expect(strFromU8(files["EPUB/chapter-1.xhtml"])).toMatch(
    /<p>Before illustration<\/p>\s*<img src="images\/illustration-1\.png"[^>]+>\s*<p>After illustration<\/p>/,
  );
  expect(strFromU8(files["EPUB/book.opf"])).toContain('href="images/illustration-1.png" media-type="image/png"');
  const png = files["EPUB/images/illustration-1.png"];
  const pixel = await page.evaluate(async (bytes) => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return { width: image.width, height: image.height, rgba: Array.from(context.getImageData(0, 0, 1, 1).data) };
  }, Array.from(png));
  expect(pixel).toEqual({ width: 160, height: 96, rgba: [210, 25, 40, 255] });
});

test("cancels OCR while the worker is loading and retries the same PDF", async ({ context, page }) => {
  await page.goto("/en");
  const buffer = await scannedPdf(page);
  await page.locator('input[type="file"]').setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer });
  await page.getByRole("switch", { name: "Recognize text (OCR)" }).check();

  const model = "**/ocr/eng.traineddata.gz";
  // Leave the request pending until cancellation stops the worker.
  await context.route(model, () => {});
  const modelRequested = page.waitForRequest(model);
  const convertButton = page.getByRole("button", { name: "Convert to EPUB" });
  await convertButton.click();
  await modelRequested;

  await page.getByRole("button", { name: "Cancel conversion" }).click();
  await expect(page.getByRole("heading", { name: "Conversion cancelled" })).toBeVisible();
  await expect.poll(() => page.workers()).toHaveLength(0);

  await context.unroute(model);
  await convertButton.click();
  await expect(page.getByRole("link", { name: "Download EPUB" })).toBeVisible({ timeout: 30_000 });
});
