from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from app.domain.services.text_processor import clean_text, process_paragraphs

if TYPE_CHECKING:
    from app.domain.services.extract_pdf import PdfImage, PdfPage

# shortcut: unnumbered or unlabelled headings stay in the body until layout supplies heading evidence.
_CHAPTER_TITLE = re.compile(
    r"^[ \t]*(?:chapter|cap[ií]tulo|part|parte|section|se[cç][aã]o)"
    r"[ \t]+(?:[0-9]+|[IVXLCDM]+)"
    r"(?:[ \t]*(?:[:–—-]|\.(?=[ \t]|\r?$))[^\r\n]{0,120})?[ \t]*\r?$",
    re.IGNORECASE | re.MULTILINE,
)


@dataclass
class Chapter:
    title: str
    blocks: list[str | PdfImage] = field(default_factory=list)


def split_into_chapters(pages: list[PdfPage], default_title: str) -> list[Chapter]:
    chapters = [Chapter(default_title)]
    has_bookmarks = any(
        clean_text(title) for page in pages for _, title in page.bookmarks
    )

    for page in pages:
        if has_bookmarks:
            _add_bookmarked_page(chapters, page)
            continue

        for block in page.blocks:
            if not isinstance(block, str):
                chapters[-1].blocks.append(block)
                continue

            start = 0
            for heading in _CHAPTER_TITLE.finditer(block):
                chapters[-1].blocks.extend(
                    process_paragraphs(block[start : heading.start()])
                )
                chapters.append(Chapter(clean_text(heading.group())))
                start = heading.end()
            chapters[-1].blocks.extend(process_paragraphs(block[start:]))

    if len(chapters) > 1 and not chapters[0].blocks:
        del chapters[0]
    return chapters


def _add_bookmarked_page(chapters: list[Chapter], page: PdfPage) -> None:
    start = 0
    bookmark = ""
    for index, title in page.bookmarks:
        title = clean_text(title)
        if not title:
            continue
        _append_blocks(chapters[-1], page.blocks[start:index], bookmark)
        chapters.append(Chapter(title))
        start, bookmark = index, title
    _append_blocks(chapters[-1], page.blocks[start:], bookmark)


def _append_blocks(
    chapter: Chapter, blocks: list[str | PdfImage], bookmark: str
) -> None:
    for index, block in enumerate(blocks):
        if isinstance(block, str):
            if bookmark and index == 0:
                first_line, _, remaining = block.lstrip().partition("\n")
                if clean_text(first_line) == bookmark:
                    block = remaining
            chapter.blocks.extend(process_paragraphs(block))
        else:
            chapter.blocks.append(block)
