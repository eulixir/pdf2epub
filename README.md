# EpubGo

EpubGo converts PDFs to EPUB 3 in your browser. Your PDF and the generated EPUB stay on your device.

**Domain** — `epubgo.com`

## Convert a PDF

Select or drop a PDF, choose a mode, then convert and download the EPUB.

| Mode | Best for |
| --- | --- |
| Reflowable | PDFs with selectable text. Produces adjustable text and a table of contents. |
| Reflowable with OCR | Scanned PDFs that need text recognition on each page. |
| Fixed layout | PDFs whose original page layout needs to be preserved. |

PDFs can be up to 25 MiB. Fixed layout and OCR support up to 100 pages, and fixed layout allows up to 64 MiB of rendered images. Choose fixed layout to preserve illustrations and page appearance. The interface is available in Brazilian Portuguese and English.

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
