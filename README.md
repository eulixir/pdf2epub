# EpubGo

**Turn a PDF into an ebook you can read comfortably.** EpubGo converts PDFs to EPUB 3 for free in your browser. Your PDF and the finished EPUB stay on your device.

**[Convert a PDF](https://www.epubgo.com/en)** · [Português (Brasil)](docs/README.pt-BR.md) · [Español](docs/README.es.md)

[![EpubGo interface showing the PDF drop area, conversion options, and EPUB download panel](docs/epubgo.webp)](https://www.epubgo.com/en)

## Choose how your ebook reads

| Mode | When to use it |
| --- | --- |
| **Reflowable text** | For PDFs with selectable text. Adjust the font size in your reader while keeping raster illustrations, chapters, and a table of contents. |
| **Reflowable text with OCR** | For scanned PDFs. Recognize text on each page and turn it into adjustable text. |
| **Fixed layout** | For pages with tables, diagrams, or columns whose placement matters. Each page keeps its original appearance. |

Select or drop a PDF of up to **25 MiB**, pick a mode, and download your EPUB. Reflowable text supports up to 500 pages. OCR and fixed layout support up to 100 pages.

## Save EpubGo for your next PDF

If EpubGo helped you, click **Star** at the top of this repo to find it again. Found a PDF that converts poorly? [Open an issue](https://github.com/eulixir/epubgo/issues/new) with the conversion mode and what went wrong.

## Run locally

With [Bun](https://bun.sh/) 1.4:

```bash
git clone https://github.com/eulixir/epubgo.git
cd epubgo/web
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000](http://localhost:3000). Run `bun test` from `web/` to check the app.

[MIT license](LICENSE)
