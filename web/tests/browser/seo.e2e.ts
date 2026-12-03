import { expect, test } from "@playwright/test";
import { textPdf } from "./pdf-fixture";

test("serves crawlable pages with consistent canonical URLs in both languages", async ({ request }) => {
  for (const [path, locale, heading, guide] of [
    ["/", "pt-BR", "Conversor de PDF para EPUB", "Como converter PDF para EPUB"],
    ["/en", "en", "PDF to EPUB Converter", "How to convert PDF to EPUB"],
  ]) {
    const result = await request.get(path, { headers: { cookie: "NEXT_LOCALE=en" } });
    expect(result.ok()).toBe(true);
    const html = await result.text();
    expect(html).toContain(`<html lang="${locale}">`);
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    expect(new URL(canonical ?? "").href).toBe(`https://www.epubgo.com${path}`);
    expect(html).toMatch(/hrefLang="pt-BR" href="https:\/\/www\.epubgo\.com\/?"/);
    expect(html).toContain('hrefLang="en" href="https://www.epubgo.com/en"');
    expect(html).toMatch(new RegExp(`<h1[^>]*>${heading}</h1>`));
    expect(html).toMatch(new RegExp(`<h2[^>]*>${guide}</h2>`));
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
  const guide = await request.get("/llms.txt");
  expect(guide.ok()).toBe(true);
  expect(await guide.text()).toMatch(/# EpubGo[\s\S]+https:\/\/www\.epubgo\.com\/en/);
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
  await page.goBack();
  await expect(page.getByRole("button", { name: "Converter para EPUB" })).toBeEnabled();
});
