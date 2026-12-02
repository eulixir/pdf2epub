# PDF to EPUB Converter

PDF2EPUB Studio converts PDFs into EPUB 3 in the browser. The TypeScript app uses Next.js, Tailwind CSS, and shadcn/ui. PDFium runs in WebAssembly inside a Web Worker. The PDF and the generated EPUB stay on the device, and Next.js serves the app and its assets.

## Run locally

Use Bun 1.4 to install dependencies and run the Next.js app. Run these commands from the repository root.

```bash
cd web
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000](http://localhost:3000), then select or drop a PDF. Choose a layout and add book details or enable OCR if needed. The studio shows how many pages it has processed and enables the download when the EPUB is ready. The interface supports Brazilian Portuguese and English. The book language is set separately.

## Transfer to a Kindle by USB

Install [Calibre](https://calibre-ebook.com/download) on the computer with the connected Kindle. From `web/`, run `bun run dev:usb` in development or `bun run start:usb` after a production build. Open the Studio at `http://127.0.0.1:3000`, convert the PDF, and select **Transfer via USB** once the EPUB is ready. The local Studio converts the EPUB to AZW3 with Calibre and copies the book to the Kindle.

- For MTP Kindles with USB ID `1949:9981` on macOS or Linux, connect one device and close other apps that are using it over USB.
- If the Kindle mounts as a drive, set `PDF2EPUB_KINDLE_DOCUMENTS` to the Documents folder on the mounted drive before starting Studio, for example `PDF2EPUB_KINDLE_DOCUMENTS="/Volumes/Kindle/documents" bun run dev:usb`.

USB mode listens on loopback and accepts EPUBs up to 200 MiB. It passes the generated EPUB to the Studio process on your computer for AZW3 conversion. Existing books on the Kindle are kept in place. If the cable disconnects during a copy, check the Documents folder for an incomplete AZW3 before retrying. The [Amazon USB guide](https://digprjsurvey.amazon.com/csad/help/node/TCUBEdEkbIhK07ysFu) explains how to connect different Kindle models.

## Deploy

Set the project root to `web/` on a host with Bun 1.4. Install, build, and start the app from that directory.

```bash
bun install --frozen-lockfile
bun run build && bun run start
```

Use `GET /api/health` for the deployment health check. The app serves the PDFium worker and WebAssembly from its own origin. The install step prepares the Tesseract worker, WebAssembly, and language models for the same host. The browser loads OCR assets when it needs to recognize text.

## Conversion modes

- **Reflowable** produces adjustable text, chapters, and a navigable table of contents. It works best with selectable text. Complex layouts can lose their reading order or structure, and embedded images are omitted.
- **Reflowable with OCR** recognizes text from scanned pages. OCR supports English, Portuguese, Spanish, French, German, and Italian.
- **Fixed layout** renders each page as an image to preserve the appearance of tables, diagrams, and columns. Text in these page images is not selectable or adjustable.

The browser accepts PDFs up to 25 MiB. Fixed layout and OCR are limited to documents of up to 100 pages. The conversion form lets you set the EPUB title, author, and language.

Run the web tests from `web/` with `bun test`.

## Legacy Python API

The FastAPI service remains available as a reference during the migration. It converts PDFs into EPUB 3 and also supports layout-aware extraction for common column layouts and embedded raster images.

### Requirements

- CPython 3.12
- Poppler (`pdftoppm`) for fixed layout or OCR
- Tesseract (`tesseract`) and the relevant language data for OCR

### Installation

Clone the repository and install the pinned runtime dependencies in a virtual environment.

```bash
git clone https://github.com/eulixir/pdf2epub.git
cd pdf2epub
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

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## License

MIT License
