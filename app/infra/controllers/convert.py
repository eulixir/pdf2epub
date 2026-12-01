from typing import Annotated, Literal
from unicodedata import normalize
from urllib.parse import quote

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from app.domain.services import convert_pdf
from app.domain.services.convert import InvalidPdfError, NoTextError
from app.domain.services.extract_pdf import OcrUnavailableError
from app.domain.services.fixed_layout import (
    FixedLayoutInputError,
    FixedLayoutUnavailableError,
)
from app.domain.services.text_processor import clean_text

MAX_PDF_SIZE = 25 * 1024**2
EPUB_CONTENT_TYPE = "application/epub+zip"
OCR_LANGUAGES = {
    "und": "eng",
    "en": "eng",
    "pt": "por",
    "es": "spa",
    "fr": "fra",
    "de": "deu",
    "it": "ita",
}

router = APIRouter(prefix="/convert", tags=["convert"])


@router.post(
    "/",
    max_body_size=MAX_PDF_SIZE + 1024**2,
    response_class=Response,
    summary="Convert PDF to EPUB",
    responses={
        200: {
            "description": "Successful conversion",
            "content": {
                EPUB_CONTENT_TYPE: {"schema": {"type": "string", "format": "binary"}}
            },
        },
        413: {"description": "PDF or multipart request exceeds the upload limit"},
        503: {"description": "The optional PDF rendering or OCR tools are unavailable"},
    },
)
async def convert_file(
    file: Annotated[UploadFile, File(description="PDF file, up to 25 MiB")],
    title: Annotated[str, Form(min_length=1, max_length=300)],
    author: Annotated[str, Form(min_length=1, max_length=300)],
    output_format: Annotated[Literal["epub"], Form()] = "epub",
    language: Annotated[
        str,
        Form(pattern=r"^[a-zA-Z]{2,3}(?:-[a-zA-Z]{4})?(?:-(?:[a-zA-Z]{2}|[0-9]{3}))?$"),
    ] = "und",
    ocr: Annotated[bool, Form(description="Recognize text on scanned pages")] = False,
    layout: Annotated[Literal["reflowable", "fixed"], Form()] = "reflowable",
) -> Response:
    title = " ".join(clean_text(title).split())
    author = " ".join(clean_text(author).split())
    if not title or not author:
        raise HTTPException(422, "Title and author must contain text.")

    if file.size is not None and file.size > MAX_PDF_SIZE:
        raise HTTPException(413, "PDF must be at most 25 MiB.")
    file_content = await file.read(MAX_PDF_SIZE + 1)
    if len(file_content) > MAX_PDF_SIZE:
        raise HTTPException(413, "PDF must be at most 25 MiB.")
    if b"%PDF-" not in file_content[:1024]:
        raise HTTPException(422, "Invalid or unreadable PDF.")

    ocr_language = None
    if ocr:
        if layout == "fixed":
            raise HTTPException(422, "OCR is available for reflowable EPUB only.")
        ocr_language = OCR_LANGUAGES.get(language.split("-", 1)[0].lower())
        if ocr_language is None:
            raise HTTPException(422, "OCR is unavailable for the selected language.")

    try:
        result = await convert_pdf(
            file_content,
            output_format,
            title,
            author,
            language=language,
            ocr_language=ocr_language,
            fixed_layout=layout == "fixed",
        )
    except NoTextError as exc:
        message = "The PDF has no readable text."
        if not ocr:
            message += " Enable OCR for scanned pages."
        raise HTTPException(422, message) from exc
    except (InvalidPdfError, FixedLayoutInputError) as exc:
        raise HTTPException(422, str(exc)) from exc
    except (OcrUnavailableError, FixedLayoutUnavailableError) as exc:
        raise HTTPException(503, str(exc)) from exc

    download_title = title.replace("/", "-").replace("\\", "-")
    fallback = (
        "".join(
            char
            for char in normalize("NFKD", download_title)
            if char.isascii() and (char.isalnum() or char in " ._-")
        ).strip(" .")
        or "document"
    )
    filename = quote(f"{download_title}.epub", safe="")
    return Response(
        result,
        media_type=EPUB_CONTENT_TYPE,
        headers={
            "Content-Disposition": (
                f"attachment; filename=\"{fallback}.epub\"; filename*=UTF-8''{filename}"
            )
        },
    )
