from html import escape
from io import BytesIO
from itertools import groupby

from ebooklib import epub
from PIL import Image

from app.domain.services.chapter_processor import Chapter
from app.domain.services.extract_pdf import PdfImage
from app.domain.services.text_processor import LIST_ITEM


def _block_kind(block: str | PdfImage) -> str:
    if isinstance(block, str):
        marker = LIST_ITEM.match(block)
        if marker:
            return "ol" if marker["number"] else "ul"
        return "p"
    return "img"


def write_epub(
    chapters: list[Chapter],
    title: str,
    author: str,
    language: str,
    *,
    fixed_layout: bool = False,
) -> bytes:
    book = epub.EpubBook()
    book.set_title(title)
    book.add_author(author)
    book.set_language(language)
    portuguese = language.split("-", 1)[0].lower() == "pt"
    image_alt = "Imagem do PDF original" if portuguese else "Image from the source PDF"
    if fixed_layout:
        book.add_metadata(
            None, "meta", "pre-paginated", {"property": "rendition:layout"}
        )
    css = b"img { max-width: 100%; height: auto; }"
    if fixed_layout:
        css += b" html, body { margin: 0; padding: 0; } img { display: block; width: 100%; }"
    style = epub.EpubItem(file_name="reading.css", media_type="text/css", content=css)
    book.add_item(style)

    epub_chapters = []
    for idx, chapter in enumerate(chapters, start=1):
        page = epub.EpubHtml(title=chapter.title, file_name=f"chap_{idx}.xhtml")
        page.add_item(style)
        content = [] if fixed_layout else [f"<h1>{escape(chapter.title)}</h1>"]
        image_index = 0
        for kind, blocks in groupby(chapter.blocks, _block_kind):
            if kind in {"ol", "ul"}:
                content.append(f"<{kind}>")
            for block in blocks:
                if isinstance(block, PdfImage):
                    image_index += 1
                    extension = {
                        "image/jpeg": "jpg",
                        "image/png": "png",
                        "image/gif": "gif",
                    }[block.media_type]
                    image = epub.EpubImage(
                        file_name=f"images/{idx}-{image_index}.{extension}",
                        media_type=block.media_type,
                        content=block.data,
                    )
                    book.add_item(image)
                    if fixed_layout:
                        with Image.open(BytesIO(block.data)) as raster:
                            width, height = raster.size
                        page.add_meta(
                            name="viewport", content=f"width={width}, height={height}"
                        )
                    alt = chapter.title if fixed_layout else image_alt
                    content.append(
                        f'<img src="{image.file_name}" alt="{escape(alt)}" />'
                    )
                elif kind == "p":
                    content.append(f"<p>{escape(block)}</p>")
                else:
                    marker = LIST_ITEM.match(block)
                    item = escape(block[marker.end() :])
                    if kind == "ol":
                        content.append(f'<li value="{marker["number"]}">{item}</li>')
                    else:
                        content.append(f"<li>{item}</li>")
            if kind in {"ol", "ul"}:
                content.append(f"</{kind}>")
        page.content = "\n".join(content)
        book.add_item(page)
        epub_chapters.append(page)

    book.toc = tuple(epub_chapters)
    book.spine = epub_chapters
    book.add_item(epub.EpubNcx())
    book.add_item(epub.EpubNav(title="Sumário" if portuguese else "Table of Contents"))
    output = BytesIO()
    epub.write_epub(output, book, {"raise_exceptions": True})
    return output.getvalue()
