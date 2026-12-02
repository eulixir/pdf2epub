import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { writeEpub } from "../lib/epub";
import { cleanText, splitIntoChapters } from "../lib/text";

const metadata = { title: "Café & <livros>", author: "Pessoa", language: "pt-BR" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAsTj2FAAAAABJRU5ErkJggg==", "base64");

test("cleans line wraps and finds chapters from headings or bookmarks", () => {
  assert.equal(cleanText("terça-\nfeira e infor\u00AD\nmação.\u0001 🌱\n\n— Sim"),
    "terça-feira e informação. 🌱\n\n— Sim");
  assert.deepEqual(splitIntoChapters([
    { blocks: ["Capítulo I\nChapter 2 - The Road\n3.14 é um número.\n\n1. Item\nParte 3: Fim"] },
  ], "Livro"), [
    { title: "Capítulo I", blocks: [] },
    { title: "Chapter 2 - The Road", blocks: ["3.14 é um número.", "1. Item"] },
    { title: "Parte 3: Fim", blocks: [] },
  ]);
  assert.deepEqual(splitIntoChapters([
    { blocks: ["Nota inicial", "A chuva\nPrimeiro texto", "Capítulo 2\nSegundo texto"], bookmarks: [{ index: 1, title: "A chuva" }] },
  ], "Livro"), [
    { title: "Livro", blocks: ["Nota inicial"] },
    { title: "A chuva", blocks: ["Primeiro texto", "Capítulo 2 Segundo texto"] },
  ]);
});

test("packages reflowable chapters, lists, images and the table of contents", async () => {
  const bytes = await writeEpub(metadata, {
    layout: "reflowable",
    chapters: [{ title: "Parte 1", blocks: ["Texto & imagens", "2. Café <quente>", { data: png, mediaType: "image/png" }] }],
  });
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(header.getUint32(0, true), 0x04034b50);
  assert.equal(header.getUint16(8, true), 0);
  assert.equal(header.getUint16(28, true), 0);
  assert.equal(strFromU8(bytes.subarray(30, 38)), "mimetype");

  const files = unzipSync(bytes);
  assert.equal(strFromU8(files.mimetype), "application/epub+zip");
  assert.match(strFromU8(files["META-INF/container.xml"]), /full-path="EPUB\/book\.opf"/);
  assert.match(strFromU8(files["EPUB/book.opf"]), /<dc:title>Café &amp; &lt;livros&gt;<\/dc:title>/);
  assert.match(strFromU8(files["EPUB/book.opf"]), /<dc:creator>Pessoa<\/dc:creator>/);
  assert.match(strFromU8(files["EPUB/nav.xhtml"]), /<a href="chapter-1\.xhtml">Parte 1<\/a>/);
  assert.match(strFromU8(files["EPUB/chapter-1.xhtml"]), /<ol>\s*<li value="2">Café &lt;quente&gt;<\/li>\s*<\/ol>/);
  assert.deepEqual(files["EPUB/images/chapter-1-image-1.png"], new Uint8Array(png));
});

test("packages fixed layout pages with a viewport and an optional author", async () => {
  const files = unzipSync(await writeEpub({ ...metadata, author: "" }, {
    layout: "fixed",
    pages: [{ data: png, width: 1, height: 1 }],
  }));
  const opf = strFromU8(files["EPUB/book.opf"]);
  assert.match(opf, /property="rendition:layout">pre-paginated<\/meta>/);
  assert.match(opf, /href="images\/page-1-image\.png" media-type="image\/png"/);
  assert.doesNotMatch(opf, /dc:creator/);
  assert.match(strFromU8(files["EPUB/page-1.xhtml"]), /name="viewport" content="width=1, height=1"/);
  assert.match(strFromU8(files["EPUB/page-1.xhtml"]), /alt="Página 1"/);
});
