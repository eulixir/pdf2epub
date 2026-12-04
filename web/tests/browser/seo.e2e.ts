import { expect, test } from "@playwright/test";
import { textPdf } from "./pdf-fixture";

const ocrGuidePath = "/guia/pdf-digitalizado-para-epub";

test("serves crawlable pages with consistent canonical URLs in all languages", async ({ request }) => {
  for (const [path, locale, heading] of [
    ["/", "pt-BR", "Conversor de PDF para EPUB"],
    ["/en", "en", "PDF to EPUB Converter"],
    ["/es", "es", "Conversor de PDF a EPUB"],
  ]) {
    const result = await request.get(path, { headers: { "x-vercel-ip-country": "US" } });
    expect(result.ok()).toBe(true);
    const html = await result.text();
    expect(html).toContain(`<html lang="${locale}">`);
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    expect(new URL(canonical ?? "").href).toBe(`https://www.epubgo.com${path}`);
    expect(html).toMatch(/hrefLang="pt-BR" href="https:\/\/www\.epubgo\.com\/?"/);
    expect(html).toContain('hrefLang="en" href="https://www.epubgo.com/en"');
    expect(html).toContain('hrefLang="es" href="https://www.epubgo.com/es"');
    expect(html).toMatch(new RegExp(`<h1[^>]*>${heading}</h1>`));
    if (path === "/") {
      const data = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1];
      expect(JSON.parse(data ?? "null")).toMatchObject({
        "@type": "WebSite", name: "EpubGo", url: "https://www.epubgo.com/",
        creator: { "@type": "Person", name: "eulixir", url: "https://github.com/eulixir" },
      });
    }
  }

  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toContain("Sitemap: https://www.epubgo.com/sitemap.xml");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  expect(xml).toContain("<loc>https://www.epubgo.com/</loc>");
  expect(xml).toContain("<loc>https://www.epubgo.com/en</loc>");
  expect(xml).toContain("<loc>https://www.epubgo.com/es</loc>");
  expect(xml).toContain(`<loc>https://www.epubgo.com${ocrGuidePath}</loc>`);
  const guide = await request.get("/llms.txt");
  expect(guide.ok()).toBe(true);
  expect(await guide.text()).toMatch(/# EpubGo[\s\S]+https:\/\/www\.epubgo\.com\/en/);
});

test("links to the crawlable OCR guide and serves both example files", async ({ request }) => {
  const home = await request.get("/");
  expect(await home.text()).toContain(`href="${ocrGuidePath}"`);

  const guide = await request.get(ocrGuidePath, {
    headers: { "sec-fetch-mode": "navigate", "x-vercel-ip-country": "US" },
    maxRedirects: 0,
  });
  expect(guide.ok()).toBe(true);
  const html = await guide.text();
  expect(html).toContain('<html lang="pt-BR">');
  expect(html).toContain(`rel="canonical" href="https://www.epubgo.com${ocrGuidePath}"`);
  expect(html).toContain('href="/"');
  expect(html).toContain('src="/examples/pdf-ocr.webp"');

  for (const [path, signature] of [["/examples/pdf-ocr.pdf", "%PDF"], ["/examples/pdf-ocr.epub", "PK"]]) {
    expect(html).toContain(`href="${path}"`);
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    expect((await response.body()).subarray(0, signature.length).toString()).toBe(signature);
  }
});

test("chooses the language by country on entry and honors a saved preference", async ({ request, baseURL }) => {
  for (const [country, path] of [["BR", "/"], ["PT", "/"], ["MX", "/es"], ["ES", "/es"], ["US", "/en"]]) {
    const result = await request.get("/?ref=example", {
      headers: { "sec-fetch-mode": "navigate", "x-vercel-ip-country": country },
      maxRedirects: 0,
    });
    expect(result.status()).toBe(path === "/" ? 200 : 307);
    if (path !== "/") {
      expect(new URL(result.headers().location, baseURL).href).toBe(`${baseURL}${path}?ref=example`);
      expect(result.headers()["cache-control"]).toBe("private, no-store");
    }
  }

  for (const [path, cookie] of [["/", "NEXT_LOCALE=pt-BR"], ["/es", "NEXT_LOCALE=en"], ["/en", "NEXT_LOCALE=pt-BR"]]) {
    const result = await request.get(path, {
      headers: { "sec-fetch-mode": "navigate", "x-vercel-ip-country": "US", cookie },
      maxRedirects: 0,
    });
    expect(result.status()).toBe(200);
  }
});

test("switching languages keeps the selected PDF", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "book.pdf", mimeType: "application/pdf", buffer: textPdf() });
  await page.getByRole("combobox", { name: "Idioma da interface" }).click();
  await page.getByRole("option", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole("button", { name: "Convert to EPUB" })).toBeEnabled();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://www.epubgo.com/en");
  await page.getByRole("combobox", { name: "Interface language" }).click();
  await page.getByRole("option", { name: "Español" }).click();
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.getByRole("button", { name: "Convertir a EPUB" })).toBeEnabled();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  expect(await page.context().cookies()).toEqual(expect.arrayContaining([expect.objectContaining({ name: "NEXT_LOCALE", value: "es" })]));
  await page.goBack();
  await expect(page.getByRole("button", { name: "Convert to EPUB" })).toBeEnabled();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Converter para EPUB" })).toBeEnabled();
});
