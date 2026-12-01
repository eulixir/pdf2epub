# PDF to EPUB Converter

A FastAPI service that converts PDFs into EPUB 3. The default output adapts to the reader's screen and font settings. Choose fixed layout when the appearance of each original page matters.

## Features

- Text paragraphs, chapters, and a navigable table of contents
- Layout-aware extraction for common column layouts and embedded raster images
- Title, author, and language metadata
- Optional local OCR for scanned pages
- Optional fixed-layout output for page fidelity

## Requirements

- CPython 3.12
- Poppler (`pdftoppm`) for fixed layout or OCR
- Tesseract (`tesseract`) and the relevant language data for OCR

## Installation

Clone the repository and install the pinned runtime dependencies in a virtual environment.

```bash
git clone https://github.com/eulixir/pdf2epub.git
cd pdf2epub
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

## Usage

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

## API Endpoints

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

## Choosing a conversion mode

- **Reflowable** fits the reader's screen and works best for PDFs with selectable text. Complex tables, vector illustrations, and unusual column layouts may lose structure or visual fidelity.
- **Reflowable with OCR** uses a local Poppler and Tesseract installation on pages that need text recognition. Use `ocr=true` with the document language and install its Tesseract language data. OCR supports English, Portuguese, Spanish, French, German, and Italian. If the language is `und`, OCR uses English. `tesseract --list-langs` shows the installed language data.
- **Fixed layout** uses Poppler to render each page as an image. It preserves the appearance of tables, diagrams, and columns, with the reading trade-off that the page text is no longer selectable or adjustable.

## Project Structure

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

## Development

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
