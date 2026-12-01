import re
import subprocess
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from zlib import error as ZlibError

from pdfminer.converter import PDFPageAggregator
from pdfminer.layout import (
    LAParams,
    LTContainer,
    LTCurve,
    LTImage,
    LTTextContainer,
    LTTextLine,
)
from pdfminer.pdfdocument import PDFDocument, PDFTextExtractionNotAllowed
from pdfminer.pdfinterp import PDFPageInterpreter, PDFResourceManager
from pdfminer.pdfpage import PDFPage
from pdfminer.pdfparser import PDFParser
from pdfminer.pdftypes import (
    LITERALS_DCT_DECODE,
    LITERALS_JPX_DECODE,
    PDFObjRef,
    PDFStream,
    resolve1,
)
from pdfminer.psexceptions import PSException
from pdfminer.psparser import PSLiteral
from PIL import Image

_PAGE_NUMBER = re.compile(r"(?:page|página|pág\.)?\s*[0-9]{1,4}", re.IGNORECASE)
_IMAGE_MODES = {
    (1, "DeviceGray"): "1",
    (8, "DeviceGray"): "L",
    (8, "DeviceRGB"): "RGB",
    (8, "DeviceCMYK"): "CMYK",
}
_INLINE_COLORSPACES = {"G": "DeviceGray", "RGB": "DeviceRGB", "CMYK": "DeviceCMYK"}
_MAX_IMAGE_PIXELS = 20_000_000


class OcrUnavailableError(RuntimeError):
    pass


@dataclass
class PdfImage:
    data: bytes
    media_type: str


@dataclass
class PdfPage:
    blocks: list[str | PdfImage]
    bookmarks: list[tuple[int, str]] = field(default_factory=list)


@dataclass
class _Block:
    x0: float
    y0: float
    x1: float
    y1: float
    content: str | PdfImage
    line_bottoms: tuple[float, ...] = ()


@dataclass
class _Bookmark:
    title: str
    left: float | None
    top: float | None


def extract_pdf(
    file_content: bytes, *, ocr_language: str | None = None
) -> list[PdfPage]:
    layouts = []
    pdf_pages = {}
    with BytesIO(file_content) as source:
        document = PDFDocument(PDFParser(source))
        if not document.is_extractable:
            raise PDFTextExtractionNotAllowed
        resources = PDFResourceManager()
        with PDFPageAggregator(resources, laparams=LAParams(all_texts=True)) as device:
            interpreter = PDFPageInterpreter(resources, device)
            for index, page in enumerate(PDFPage.create_pages(document)):
                pdf_pages[page.pageid] = index, page
                interpreter.process_page(page)
                layout = device.get_result()
                elements = list(_elements(layout))
                blocks = [
                    _Block(*element.bbox, content, _line_bottoms(element))
                    for element in elements
                    if (content := _content(element))
                ]
                has_graphics = any(isinstance(e, (LTImage, LTCurve)) for e in elements)
                layouts.append((layout.width, layout.height, blocks, has_graphics))
        bookmarks = _document_bookmarks(document, pdf_pages)

    margins = Counter()
    for _, height, blocks, _ in layouts:
        margins.update({key for block in blocks if (key := _margin_key(height, block))})

    pages = []
    needs_ocr = []
    for index, (width, height, blocks, has_graphics) in enumerate(layouts):
        retained = [
            block for block in blocks if margins[_margin_key(height, block)] < 2
        ]
        if has_graphics and not any(
            isinstance(block.content, str)
            and any(char.isalnum() for char in block.content)
            and _margin_key(height, block) not in {("top", ""), ("bottom", "")}
            for block in retained
        ):
            needs_ocr.append(index)
            retained = [
                block
                for block in retained
                if _margin_key(height, block) not in {("top", ""), ("bottom", "")}
            ]
        ordered = _reading_order(width, retained)
        pages.append(_bookmarked_page(ordered, bookmarks.get(index, [])))

    if ocr_language and needs_ocr:
        _add_ocr(file_content, pages, needs_ocr, ocr_language)
    return pages


def _elements(container):
    for element in container:
        if isinstance(element, (LTTextContainer, LTImage, LTCurve)):
            yield element
        elif isinstance(element, LTContainer):
            yield from _elements(element)


def _document_bookmarks(document, pdf_pages):
    bookmarks = defaultdict(list)
    try:
        for _, title, destination, action, _ in document.get_outlines():
            try:
                target = _outline_destination(document, destination, action)
            except PSException:
                continue
            if target is not None and title.strip() and target[0].objid in pdf_pages:
                index, page = pdf_pages[target[0].objid]
                left, top = _bookmark_position(target, page)
                bookmarks[index].append(_Bookmark(title.strip(), left, top))
    except (PSException, RecursionError):
        pass
    return bookmarks


def _outline_destination(document, destination, action):
    if destination is None:
        action = resolve1(action)
        if (
            not isinstance(action, dict)
            or getattr(action.get("S"), "name", None) != "GoTo"
        ):
            return None
        destination = action.get("D")
    destination = resolve1(destination)
    if isinstance(destination, (bytes, PSLiteral)):
        name = destination.name if isinstance(destination, PSLiteral) else destination
        destination = resolve1(document.get_dest(name))
    if isinstance(destination, dict):
        destination = resolve1(destination.get("D"))
    if (
        isinstance(destination, list)
        and destination
        and isinstance(destination[0], PDFObjRef)
    ):
        return destination
    return None


def _bookmark_position(destination, page):
    fit = getattr(destination[1], "name", None) if len(destination) > 1 else None
    left = top = None
    if fit == "XYZ" and len(destination) >= 4:
        left, top = destination[2:4]
    elif fit in {"FitH", "FitBH"} and len(destination) >= 3:
        top = destination[2]
    elif fit == "FitR" and len(destination) >= 6:
        left, top = destination[2], destination[5]
    if not isinstance(top, (int, float)):
        return None, None
    left = left if isinstance(left, (int, float)) else None
    x0, y0, x1, y1 = page.mediabox
    if page.rotate == 90:
        return (top - y0, x1 - left) if left is not None else (None, None)
    if page.rotate == 180:
        return x1 - left if left is not None else None, y1 - top
    if page.rotate == 270:
        return (y1 - top, left - x0) if left is not None else (None, None)
    return left - x0 if left is not None else None, top - y0


def _line_bottoms(element):
    if isinstance(element, LTTextContainer):
        return tuple(line.y0 for line in element if isinstance(line, LTTextLine))
    return ()


def _bookmarked_page(blocks, bookmarks):
    if not bookmarks:
        return PdfPage([block.content for block in blocks])

    boundaries = defaultdict(lambda: defaultdict(list))
    for bookmark in bookmarks:
        index, line = _bookmark_offset(blocks, bookmark)
        boundaries[index][line].append(bookmark.title)

    result = PdfPage([])
    for index, block in enumerate(blocks):
        if index not in boundaries:
            result.blocks.append(block.content)
            continue
        if not isinstance(block.content, str):
            result.bookmarks.extend(
                (len(result.blocks), title) for title in boundaries[index][0]
            )
            result.blocks.append(block.content)
            continue
        lines = block.content.splitlines()
        start = 0
        for line, titles in sorted(boundaries[index].items()):
            if line > start:
                result.blocks.append("\n".join(lines[start:line]))
            result.bookmarks.extend((len(result.blocks), title) for title in titles)
            start = line
        result.blocks.append("\n".join(lines[start:]))
    result.bookmarks.extend(
        (len(result.blocks), title) for title in boundaries[len(blocks)][0]
    )
    return result


def _bookmark_offset(blocks, bookmark):
    index = 0
    line = 0
    if bookmark.top is not None:
        index = min(
            (i for i, block in enumerate(blocks) if block.y0 <= bookmark.top),
            key=lambda i: _bookmark_distance(blocks[i], bookmark.left, bookmark.top),
            default=len(blocks),
        )
        if index < len(blocks) and isinstance(blocks[index].content, str):
            target = blocks[index]
            if len(target.line_bottoms) == len(target.content.splitlines()):
                line = next(
                    (
                        i
                        for i, bottom in enumerate(target.line_bottoms)
                        if bottom <= bookmark.top
                    ),
                    0,
                )

    title = " ".join(bookmark.title.casefold().split())
    return min(
        (
            (i, row)
            for i, block in enumerate(blocks)
            if isinstance(block.content, str)
            for row, text in enumerate(block.content.splitlines())
            if " ".join(text.casefold().split()) == title
        ),
        key=lambda match: (abs(match[0] - index), abs(match[1] - line)),
        default=(index, line),
    )


def _bookmark_distance(block, left, top):
    horizontal = max(block.x0 - left, left - block.x1, 0) if left is not None else 0
    return horizontal + max(top - block.y1, 0)


def _margin_key(height, block):
    if not isinstance(block.content, str):
        return None
    if block.y0 >= height * 0.91:
        edge = "top"
    elif block.y1 <= height * 0.09:
        edge = "bottom"
    else:
        return None
    value = " ".join(block.content.casefold().split())
    return edge, "" if _PAGE_NUMBER.fullmatch(value) else value


def _reading_order(width, blocks):
    ordered = sorted(blocks, key=lambda block: (-block.y1, block.x0))
    midpoint = width / 2
    tolerance = width * 0.05
    left = [
        block
        for block in ordered
        if isinstance(block.content, str)
        and block.x0 < midpoint - tolerance
        and block.x1 <= midpoint + tolerance
    ]
    right = [
        block
        for block in ordered
        if isinstance(block.content, str)
        and block.x0 >= midpoint - tolerance
        and block.x1 > midpoint + tolerance
    ]
    if not left or not right:
        return ordered
    left_edge = max(block.x1 for block in left)
    right_edge = min(block.x0 for block in right)
    overlap = min(left[0].y1, right[0].y1) - max(
        min(block.y0 for block in left), min(block.y0 for block in right)
    )
    if right_edge - left_edge < width * 0.01 or overlap <= 0:
        return ordered
    midpoint = (left_edge + right_edge) / 2

    # shortcut: centered two-column pages, improve gutter detection when the
    # corpus includes asymmetric or more than two columns.
    result = []
    band = []
    for block in ordered:
        if block.x0 < midpoint < block.x1:
            result.extend(sorted(band, key=lambda item: item.x0 >= midpoint))
            band.clear()
            result.append(block)
        else:
            band.append(block)
    result.extend(sorted(band, key=lambda item: item.x0 >= midpoint))
    return result


def _content(element):
    if isinstance(element, LTTextContainer):
        return element.get_text().strip()
    if not isinstance(element, LTImage) or element.imagemask:
        return None
    try:
        width, height = map(resolve1, element.srcsize)
        if not all(isinstance(side, int) and side > 0 for side in (width, height)):
            return None
        if width * height > _MAX_IMAGE_PIXELS:
            return None
        filters = element.stream.get_filters()
        encoding = filters[-1][0] if filters else None
        if encoding in LITERALS_DCT_DECODE or encoding in LITERALS_JPX_DECODE:
            data = element.stream.get_data()
            with Image.open(BytesIO(data), formats=["JPEG", "JPEG2000"]) as image:
                if image.width * image.height > _MAX_IMAGE_PIXELS:
                    return None
                if image.format == "JPEG" and image.mode in ("L", "RGB"):
                    image.load()
                    return PdfImage(data, "image/jpeg")
                return _as_png(image, element.stream)
        colorspace = (
            getattr(element.colorspace[0], "name", None) if element.colorspace else None
        )
        colorspace = _INLINE_COLORSPACES.get(colorspace, colorspace)
        mode = _IMAGE_MODES.get((element.bits, colorspace))
        if mode:
            with Image.frombytes(
                mode, (width, height), element.stream.get_data()
            ) as image:
                return _as_png(image, element.stream)
    except (Image.DecompressionBombError, OSError, PSException, ValueError, ZlibError):
        return None
    # shortcut: common raster encodings only, rasterize complex PDF graphics
    # when graphic fidelity is required.
    return None


def _as_png(image, stream):
    with BytesIO() as out, image.convert("RGB") as rgb:
        _apply_alpha(rgb, stream)
        rgb.save(out, format="PNG")
        return PdfImage(out.getvalue(), "image/png")


def _apply_alpha(image, stream):
    mask = resolve1(stream.get("SMask"))
    if not isinstance(mask, PDFStream) or (
        mask.get("Width"),
        mask.get("Height"),
        mask.get("BitsPerComponent"),
    ) != (*image.size, 8):
        return
    try:
        with Image.frombytes("L", image.size, mask.get_data()) as alpha:
            image.putalpha(alpha)
    except (OSError, PSException, ValueError, ZlibError):
        pass


def _add_ocr(file_content, pages, page_indices, language):
    if not re.fullmatch(r"[a-z0-9_]+(?:\+[a-z0-9_]+)*", language):
        raise OcrUnavailableError("Invalid Tesseract language")

    deadline = monotonic() + 120
    with TemporaryDirectory(prefix="pdf2epub-ocr-") as directory:
        source = Path(directory, "document.pdf")
        prefix = Path(directory, "page")
        source.write_bytes(file_content)
        for index in page_indices:
            page_number = str(index + 1)
            try:
                subprocess.run(
                    [
                        "pdftoppm",
                        "-png",
                        "-singlefile",
                        "-scale-to",
                        "3000",
                        "-f",
                        page_number,
                        "-l",
                        page_number,
                        str(source),
                        str(prefix),
                    ],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=max(0, min(30, deadline - monotonic())),
                    check=True,
                )
                recognized = subprocess.run(
                    [
                        "tesseract",
                        str(prefix.with_suffix(".png")),
                        "stdout",
                        "-l",
                        language,
                    ],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    encoding="utf-8",
                    errors="replace",
                    timeout=max(0, min(30, deadline - monotonic())),
                    check=True,
                )
            except (OSError, subprocess.SubprocessError) as error:
                raise OcrUnavailableError(
                    "OCR requires pdftoppm, Tesseract and the requested language data"
                ) from error
            for block in re.split(r"\n[ \t]*\n", recognized.stdout):
                if block.strip():
                    pages[index].blocks.append(block.strip())
