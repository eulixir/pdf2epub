# EpubGo

EpubGo converts PDFs to EPUB 3 in your browser. Your PDF and the generated EPUB stay on your device.

## Convert a PDF

Select or drop a PDF, choose a mode, then convert and download the EPUB. You can cancel while the conversion runs.

| Mode | Best for |
| --- | --- |
| Reflowable | PDFs with selectable text. Keeps raster illustrations alongside adjustable text and a table of contents. |
| Reflowable with OCR | Scanned PDFs that need text recognition on each page. |
| Fixed layout | PDFs whose original page layout needs to be preserved. |

PDFs can be up to 25 MiB. Reflowable text supports up to 500 pages, or 100 pages with OCR, and up to 8 million UTF-16 code units of extracted text. Fixed layout supports up to 100 pages. Both layouts support up to 64 MiB of rendered images. The interface is available in Brazilian Portuguese and English.

## Run locally

Install Bun 1.4, then run these commands.

```bash
git clone https://github.com/eulixir/epubgo.git
cd epubgo/web
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000](http://localhost:3000). Run `bun test` from `web/` to check the app.

## License

[MIT](LICENSE)
