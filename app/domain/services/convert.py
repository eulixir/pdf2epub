import asyncio

from pdfminer.psexceptions import PSException

from app.domain.services.chapter_processor import Chapter, split_into_chapters
from app.domain.services.epub import write_epub
from app.domain.services.extract_pdf import extract_pdf
from app.domain.services.fixed_layout import render_pdf_pages
from app.domain.services.text_processor import clean_text


class InvalidPdfError(ValueError):
    pass


class NoTextError(ValueError):
    pass


async def convert_pdf(
    file_content: bytes,
    format: str,
    title: str,
    author: str,
    *,
    language: str = "und",
    ocr_language: str | None = None,
    fixed_layout: bool = False,
) -> bytes:
    if format != "epub":
        raise ValueError(f"Invalid format: {format}")
    return await asyncio.to_thread(
        _convert_pdf, file_content, title, author, language, ocr_language, fixed_layout
    )


def _convert_pdf(
    file_content: bytes,
    title: str,
    author: str,
    language: str,
    ocr_language: str | None,
    fixed_layout: bool,
) -> bytes:
    try:
        if fixed_layout:
            page_label = (
                "Página" if language.split("-", 1)[0].lower() == "pt" else "Page"
            )
            chapters = [
                Chapter(f"{page_label} {index}", [image])
                for index, image in enumerate(render_pdf_pages(file_content), start=1)
            ]
        else:
            pages = extract_pdf(file_content, ocr_language=ocr_language)
            if not any(
                isinstance(block, str) and clean_text(block)
                for page in pages
                for block in page.blocks
            ):
                raise NoTextError("The PDF has no readable text.")
            chapters = split_into_chapters(pages, title)
    except PSException as exc:
        raise InvalidPdfError("Invalid or unreadable PDF.") from exc

    return write_epub(chapters, title, author, language, fixed_layout=fixed_layout)
