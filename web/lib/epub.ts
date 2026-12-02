import { strToU8, zip, type AsyncZippable } from "fflate";
import { listItem, stripInvalidXmlText, type BookImage, type Chapter } from "./text";

export type BookMetadata = { title: string; author: string; language: string };
export type FixedPage = { data: Uint8Array; width: number; height: number };

type BookContent =
  | { layout: "reflowable"; chapters: Chapter[] }
  | { layout: "fixed"; pages: FixedPage[] };

const xmlDeclaration = '<?xml version="1.0" encoding="UTF-8"?>';
const xhtmlType = "application/xhtml+xml";
const imageExtensions = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif" };

function escapeXml(text: string): string {
  return stripInvalidXmlText(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function xhtml(title: string, language: string, body: string, viewport = ""): string {
  return `${xmlDeclaration}
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}" xml:lang="${language}">
  <head>
    <title>${escapeXml(title)}</title>
    <link rel="stylesheet" href="reading.css"/>
    ${viewport}
  </head>
  <body>${body}</body>
</html>`;
}

function chapterBody(chapter: Chapter, image: (image: BookImage) => string): string {
  const html = [`<h1>${escapeXml(chapter.title)}</h1>`];
  let list: "ol" | "ul" | undefined;

  for (const block of chapter.blocks) {
    const marker = typeof block === "string" ? listItem.exec(block) : null;
    const kind = marker ? (marker[1] ? "ol" : "ul") : undefined;
    if (kind !== list) {
      if (list) html.push(`</${list}>`);
      if (kind) html.push(`<${kind}>`);
      list = kind;
    }

    if (typeof block !== "string") {
      html.push(image(block));
    } else if (marker) {
      const value = marker[1] ? ` value="${marker[1]}"` : "";
      html.push(`<li${value}>${escapeXml(block.slice(marker[0].length))}</li>`);
    } else {
      html.push(`<p>${escapeXml(block)}</p>`);
    }
  }

  if (list) html.push(`</${list}>`);
  return html.join("\n");
}

export function writeEpub(metadata: BookMetadata, content: BookContent): Promise<Uint8Array<ArrayBuffer>> {
  const language = escapeXml(metadata.language);
  const portuguese = language.split("-")[0].toLowerCase() === "pt";
  const fixed = content.layout === "fixed";
  const files: AsyncZippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`${xmlDeclaration}
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
  };
  const manifest = [
    `<item id="nav" href="nav.xhtml" media-type="${xhtmlType}" properties="nav"/>`,
    '<item id="style" href="reading.css" media-type="text/css"/>',
  ];
  const spine: string[] = [];
  const toc: string[] = [];

  files["EPUB/reading.css"] = strToU8(fixed
    ? "html, body { margin: 0; padding: 0; } img { display: block; width: 100%; height: auto; }"
    : "img { max-width: 100%; height: auto; }");

  function addDocument(id: string, title: string, body: string, viewport?: string) {
    const href = `${id}.xhtml`;
    files[`EPUB/${href}`] = strToU8(xhtml(title, language, body, viewport));
    manifest.push(`<item id="${id}" href="${href}" media-type="${xhtmlType}"/>`);
    spine.push(`<itemref idref="${id}"/>`);
    toc.push(`<li><a href="${href}">${escapeXml(title)}</a></li>`);
  }

  function addImage(id: string, image: BookImage, alt: string) {
    const href = `images/${id}.${imageExtensions[image.mediaType]}`;
    files[`EPUB/${href}`] = [image.data, { level: 0 }];
    manifest.push(`<item id="${id}" href="${href}" media-type="${image.mediaType}"/>`);
    return `<img src="${href}" alt="${escapeXml(alt)}"/>`;
  }

  if (content.layout === "fixed") {
    for (const [index, page] of content.pages.entries()) {
      const id = `page-${index + 1}`;
      const title = `${portuguese ? "Página" : "Page"} ${index + 1}`;
      const image = addImage(`${id}-image`, { data: page.data, mediaType: "image/png" }, title);
      addDocument(id, title, image, `<meta name="viewport" content="width=${page.width}, height=${page.height}"/>`);
    }
  } else {
    const alt = portuguese ? "Imagem do PDF original" : "Image from the source PDF";
    for (const [index, chapter] of content.chapters.entries()) {
      const id = `chapter-${index + 1}`;
      let imageIndex = 0;
      const body = chapterBody(chapter, (image) => addImage(`${id}-image-${++imageIndex}`, image, alt));
      addDocument(id, chapter.title, body);
    }
  }

  const tocTitle = portuguese ? "Sumário" : "Table of Contents";
  files["EPUB/nav.xhtml"] = strToU8(xhtml(tocTitle, language,
    `<nav epub:type="toc"><h1>${tocTitle}</h1><ol>${toc.join("\n")}</ol></nav>`));
  files["EPUB/book.opf"] = strToU8(`${xmlDeclaration}
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">urn:uuid:${crypto.randomUUID()}</dc:identifier>
    <dc:title>${escapeXml(metadata.title)}</dc:title>
    ${metadata.author ? `<dc:creator>${escapeXml(metadata.author)}</dc:creator>` : ""}
    <dc:language>${language}</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, "Z")}</meta>
    ${fixed ? '<meta property="rendition:layout">pre-paginated</meta>' : ""}
  </metadata>
  <manifest>${manifest.join("\n")}</manifest>
  <spine>${spine.join("\n")}</spine>
</package>`);

  return new Promise((resolve, reject) => {
    zip(files, (error, bytes) => error ? reject(error) : resolve(bytes));
  });
}
