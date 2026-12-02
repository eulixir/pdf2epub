# EpubGo

EpubGo is a PDF-to-EPUB 3 converter that runs in your browser. Your PDF and the generated EPUB stay on your device.

**Production domain** — `epubgo.com`. See [Deploy to Vercel](#deploy-to-vercel) for setup.

## Convert a PDF

1. Select or drop a PDF of up to 25 MiB.
2. Choose a conversion mode and optionally set the book title, author, and language.
3. Convert and download the EPUB when it is ready.

| Mode | Best for | Output |
| --- | --- | --- |
| Reflowable | PDFs with selectable text | Adjustable text, chapters, and a table of contents. Complex layouts can lose their reading order or structure, and embedded images are omitted. |
| Reflowable with OCR | Scanned PDFs | Recognized text in English, Portuguese, Spanish, French, German, or Italian. |
| Fixed layout | Tables, diagrams, and multi-column layouts | One image per page to preserve the original appearance. Page text is neither selectable nor adjustable. |

Fixed layout and OCR support PDFs of up to 100 pages. The interface is available in Brazilian Portuguese and English. You can choose the book language separately.

## Run locally

Install Bun 1.4, then clone and start the Next.js app.

```bash
git clone https://github.com/eulixir/epubgo.git
cd epubgo/web
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000](http://localhost:3000). From `web/`, run `bun test` for the web tests or `bun run build && bun run start` to test the production build locally.

## Deploy to Vercel

1. Push the branch containing `web/` to GitHub, then import [`eulixir/epubgo`](https://github.com/eulixir/epubgo) into Vercel. Choose **Next.js** as the framework preset and `web` as the root directory. Use `bun install --frozen-lockfile` for installation and `bun run build` for the build. [Vercel build settings](https://vercel.com/docs/builds/configure-a-build)
2. Add `epubgo.com` in **Settings → Domains** and copy the DNS records Vercel provides into Cloudflare. Set those records to **DNS only**, then wait for Vercel to verify the domain and provision HTTPS. [Vercel domain setup](https://vercel.com/docs/domains/set-up-custom-domain) · [Cloudflare proxy configuration](https://vercel.com/kb/guide/vercel-waf-vs-cloudflare-waf)
3. Open the site over HTTPS, check `GET /api/health`, and convert a sample PDF.

## Project structure

- [`web/app/`](web/app/) contains the Next.js site and health endpoint. The TypeScript UI uses Tailwind CSS, shadcn/ui, and next-intl.
- [`web/lib/`](web/lib/) contains browser-side conversion and EPUB generation. PDFium runs in WebAssembly inside a Web Worker.
- [`web/scripts/ocr-assets.mjs`](web/scripts/ocr-assets.mjs) prepares the Tesseract worker, WebAssembly, and language models during installation. The browser loads those assets from the site when OCR is needed.
- [`app/`](app/) contains the original Python API.

## Legacy Python API

The original FastAPI service is available for standalone use. It supports layout-aware extraction for common column layouts and embedded raster images.

<details>
<summary>Python setup, API reference, and tests</summary>

### Requirements

- CPython 3.12
- Poppler (`pdftoppm`) for fixed layout or OCR
- Tesseract (`tesseract`) and the relevant language data for OCR

### Installation

From the repository root, install the pinned runtime dependencies in a virtual environment.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

### Usage

Start the server with `make run`. The interactive API documentation is at [localhost:8000/docs](http://localhost:8000/docs).

Convert a PDF with selectable text.

```bash
curl --fail-with-body -o document.epub \
  -F "file=@document.pdf" \
  -F "title=My Document" \
  -F "author=John Doe" \
  -F "language=en" \
  http://localhost:8000/convert/
```

### API endpoints

- `GET /health/` returns the service status.
- `POST /convert/` accepts a multipart form and returns an `application/epub+zip` download.

| Field | Value |
| --- | --- |
| `file` | Required PDF, up to 25 MiB. The full multipart request is limited to 26 MiB. |
| `title` | Required document title, up to 300 characters. |
| `author` | Required document author, up to 300 characters. |
| `output_format` | Optional. The supported value and default is `epub`. |
| `language` | Optional two- or three-letter language code with an optional script and region, such as `pt-BR` or `en`. Defaults to `und` for undetermined. |
| `layout` | `reflowable` by default. Set `fixed` to render the original pages as images, up to 100 pages. |
| `ocr` | Defaults to `false`. Set `true` to recognize text on scanned pages in reflowable output. |

The API returns `413` for oversized uploads, `422` for invalid inputs or a PDF without readable text in reflowable mode, and `503` when required local rendering or OCR tools are unavailable.

### Choosing a conversion mode

- **Reflowable** fits the reader's screen and works best for PDFs with selectable text. Complex tables, vector illustrations, and unusual column layouts may lose structure or visual fidelity.
- **Reflowable with OCR** uses a local Poppler and Tesseract installation on pages that need text recognition. Use `ocr=true` with the document language and install its Tesseract language data. OCR supports English, Portuguese, Spanish, French, German, and Italian. If the language is `und`, OCR uses English. `tesseract --list-langs` shows the installed language data.
- **Fixed layout** uses Poppler to render each page as an image. It preserves the appearance of tables, diagrams, and columns, with the reading trade-off that the page text is no longer selectable or adjustable.

### Python project structure

```
app/
├── domain/
│   └── services/
│       ├── convert.py          # Main conversion orchestration
│       ├── extract_pdf.py      # PDF blocks, images, bookmarks, and OCR
│       ├── fixed_layout.py     # PDF page rendering
│       ├── text_processor.py   # Text cleaning and formatting
│       ├── chapter_processor.py # Chapter detection and splitting
│       └── epub.py            # EPUB file generation
├── infra/
│   └── controllers/
│       ├── convert.py         # API endpoints for conversion
│       └── healthcheck.py     # Health check endpoint
└── main.py                    # Application entry point
```

### Python development

```bash
python -m pip install -r requirements-dev.txt
make lint
make test
```

To check EPUB conformance locally, unzip [EPUBCheck 5.4.0](https://github.com/w3c/epubcheck/releases/tag/v5.4.0), add Java 17 to `PATH`, and run `EPUBCHECK_JAR=/path/to/epubcheck.jar make test`. CI enables EPUBCheck and installs Poppler and Tesseract with English and Portuguese data for conversion tests.

</details>

## Contributing

Run the relevant tests before opening a pull request. Use `bun test` from `web/` for the site and `make test` from the repository root for the Python API.

## License

[MIT](LICENSE)
