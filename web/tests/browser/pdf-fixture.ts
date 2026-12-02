import { deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";

const width = 600;
const height = 160;

function pdfStream(content: string | Buffer, attributes = "") {
  const bytes = Buffer.from(content);
  return Buffer.concat([
    Buffer.from(`<< /Length ${bytes.length} ${attributes} >>\nstream\n`), bytes, Buffer.from("\nendstream"),
  ]);
}

function pdf(resources: string, commands: string, ...resourceObjects: (string | Buffer)[]) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources ${resources} /Contents 4 0 R >>`,
    pdfStream(commands),
    ...resourceObjects,
  ];
  const offsets: number[] = [];
  const parts = [Buffer.from("%PDF-1.4\n")];
  let size = parts[0].length;
  objects.forEach((object, index) => {
    const part = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), Buffer.from(object), Buffer.from("\nendobj\n")]);
    offsets.push(size);
    size += part.length;
    parts.push(part);
  });
  const entries = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  const objectCount = objects.length + 1;
  parts.push(Buffer.from(`xref\n0 ${objectCount}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${objectCount} /Root 1 0 R >>\nstartxref\n${size}\n%%EOF\n`));
  return Buffer.concat(parts);
}

export function illustratedPdf() {
  const pixels = Buffer.from([210, 25, 40, 210, 25, 40, 210, 25, 40, 210, 25, 40]);
  return pdf("<< /Font << /F1 5 0 R >> /XObject << /Figure 7 0 R >> >>",
    "BT /F1 18 Tf 24 125 Td (Before illustration) Tj ET\n" +
    "q 1 0 0 1 24 45 cm /Figure Do Q\n" +
    "BT /F1 18 Tf 24 20 Td (After illustration) Tj ET",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    pdfStream(pixels, "/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8"),
    pdfStream("q 80 0 0 48 0 0 cm /Photo Do Q", "/Type /XObject /Subtype /Form /BBox [0 0 80 48] /Resources << /XObject << /Photo 6 0 R >> >>"));
}

export function textPdf() {
  return pdf("<< /Font << /F1 5 0 R >> >>", "BT /F1 36 Tf 24 66 Td (LOCAL TEXT CHECK) Tj ET",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
}

export async function scannedPdf(page: Page) {
  const pixels = await page.evaluate(({ width, height }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "black";
    context.font = "bold 44px sans-serif";
    context.fillText("LOCAL SCAN CHECK", 24, 95);
    const pixels = context.getImageData(0, 0, width, height).data;
    return Array.from({ length: width * height }, (_, index) => pixels[index * 4]);
  }, { width, height });
  const image = pdfStream(deflateSync(Buffer.from(pixels)),
    `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`);
  return pdf("<< /XObject << /Scan 5 0 R >> >>", `q ${width} 0 0 ${height} 0 0 cm /Scan Do Q`, image);
}
