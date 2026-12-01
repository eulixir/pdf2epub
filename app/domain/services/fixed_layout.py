import subprocess
from io import BytesIO
from itertools import islice
from pathlib import Path
from tempfile import TemporaryDirectory

from pdfminer.pdfpage import PDFPage

from app.domain.services.extract_pdf import PdfImage

MAX_FIXED_PAGES = 100


class FixedLayoutUnavailableError(RuntimeError):
    pass


class FixedLayoutInputError(ValueError):
    pass


def render_pdf_pages(file_content: bytes) -> list[PdfImage]:
    page_count = sum(
        1 for _ in islice(PDFPage.get_pages(BytesIO(file_content)), MAX_FIXED_PAGES + 1)
    )
    if not 0 < page_count <= MAX_FIXED_PAGES:
        raise FixedLayoutInputError(
            f"Fixed layout requires 1 to {MAX_FIXED_PAGES} pages."
        )

    with TemporaryDirectory() as directory:
        parent = Path(directory)
        pdf = parent / "source.pdf"
        pdf.write_bytes(file_content)
        try:
            subprocess.run(
                [
                    "pdftoppm",
                    "-l",
                    str(page_count),
                    "-cropbox",
                    "-scale-to",
                    "1600",
                    "-jpeg",
                    str(pdf),
                    str(parent / "page"),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=120,
            )
        except FileNotFoundError as exc:
            raise FixedLayoutUnavailableError(
                "Fixed layout requires the Poppler pdftoppm command."
            ) from exc
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            raise FixedLayoutInputError(
                "Could not render the PDF pages for fixed layout."
            ) from exc

        pages = sorted(parent.glob("page-*.jpg"))
        if len(pages) != page_count:
            raise FixedLayoutInputError(
                "Could not render all PDF pages for fixed layout."
            )
        return [PdfImage(page.read_bytes(), "image/jpeg") for page in pages]
