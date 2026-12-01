import re

LIST_ITEM = re.compile(r"^(?:(?P<number>[0-9]+)[.)]|[•◦▪‣-])\s+")
_INVALID_XML_TEXT = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]")
_WORD_WITH_HYPHEN = re.compile(r"\w-$")


def clean_text(text: str) -> str:
    return "\n\n".join(process_paragraphs(text))


def process_paragraphs(text: str) -> list[str]:
    paragraphs = []
    paragraph = []
    for line in _INVALID_XML_TEXT.sub("", text).splitlines():
        line = line.strip()
        if not line or LIST_ITEM.match(line) or line.startswith("— "):
            if paragraph:
                paragraphs.append("".join(paragraph))
            paragraph = [line] if line else []
            continue

        if paragraph:
            if paragraph[-1].endswith("\u00ad"):
                paragraph[-1] = paragraph[-1][:-1]
            elif not (_WORD_WITH_HYPHEN.search(paragraph[-1]) and line[0].isalnum()):
                paragraph.append(" ")
        paragraph.append(line)

    if paragraph:
        paragraphs.append("".join(paragraph))
    return paragraphs
