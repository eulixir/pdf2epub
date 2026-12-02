import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { ConversionError, MAX_TEXT_PAGES, convertPdf } from "../lib/convert";

function numericPdf(pageCount = 1): File {
  const content = "BT /F1 24 Tf 20 100 Td (2026) Tj ET\n";
  const pages = Array.from({ length: pageCount }, (_, index) => `${index + 5} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages}] /Count ${pageCount} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    ...Array.from({ length: pageCount }, () =>
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>"),
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset.toString().padStart(10, "0") + " 00000 n \n";
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new File([pdf], "numeric.pdf", { type: "application/pdf" });
}

test("converts a PDF whose selectable content is entirely numeric", async () => {
  // Force EmbedPDF's inline runtime in Bun, which lacks the browser worker location.
  const worker = globalThis.Worker;
  Object.defineProperty(globalThis, "Worker", { value: undefined });
  try {
    const result = await convertPdf(numericPdf(), {
      title: "", author: "", language: "en", layout: "reflowable", ocr: false,
    }, () => {});
    const files = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
    assert.match(strFromU8(files["EPUB/chapter-1.xhtml"]), /<p>2026<\/p>/);
  } finally {
    Object.defineProperty(globalThis, "Worker", { value: worker });
  }
});

test("rejects oversized reflowable PDFs before starting extraction", async () => {
  const worker = globalThis.Worker;
  Object.defineProperty(globalThis, "Worker", { value: undefined });
  const phases: string[] = [];
  try {
    await assert.rejects(convertPdf(numericPdf(MAX_TEXT_PAGES + 1), {
      title: "", author: "", language: "en", layout: "reflowable", ocr: false,
    }, ({ phase }) => { phases.push(phase); }), (error) =>
      error instanceof ConversionError && error.code === "tooManyTextPages");
    assert.deepEqual(phases, ["opening"]);
  } finally {
    Object.defineProperty(globalThis, "Worker", { value: worker });
  }
});
