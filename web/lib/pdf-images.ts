import { pageBoxOf, type PageBox, type PageLayout } from "@embedpdf/engine-core";
import { createPdfRuntime, NULL_PTR, type Ptr } from "@embedpdf/engine-runtime";

const imageObject = 3;
const formObject = 5;
type Point = { x: number; y: number };
const identity = (point: Point) => point;

export async function openPdfImages(bytes: ArrayBuffer) {
  const runtime = await createPdfRuntime({ prefer: "wasm" });
  const { fn, mem } = runtime;
  let input = NULL_PTR;
  let scratch = NULL_PTR;
  let doc: Ptr;
  try {
    fn.FPDF_InitLibrary();
    input = mem.alloc(bytes.byteLength);
    scratch = mem.alloc(24);
    if (!input || !scratch) throw new Error("Could not allocate memory for image extraction");
    mem.writeBytes(input, new Uint8Array(bytes));
    doc = fn.FPDF_LoadMemDocument64(input, bytes.byteLength, "");
    if (!doc) throw new Error("Could not open the PDF for image extraction");
  } catch (error) {
    mem.free(scratch);
    mem.free(input);
    await runtime.destroy();
    throw error;
  }

  return {
    boxes(info: PageLayout): PageBox[] {
      const page = fn.FPDF_LoadPage(doc, info.index);
      if (!page) throw new Error("Could not load the PDF page for image extraction");
      const images: PageBox[] = [];
      const readFloat = (index: number) => Number(mem.peek(scratch, "f32", index * 4));
      let visited = 0;

      function visit(object: Ptr, transform: (point: Point) => Point, depth: number) {
        if (++visited > 100_000 || depth > 32) throw new Error("PDF page image traversal exceeded its limits");
        if (!object) return;
        const type = fn.FPDFPageObj_GetType(object);
        if (type === formObject && fn.FPDFPageObj_GetMatrix(object, scratch)) {
          const [a, b, c, d, e, f] = Array.from({ length: 6 }, (_, index) => readFloat(index));
          const count = fn.FPDFFormObj_CountObjects(object);
          for (let index = 0; index < count; index++) {
            visit(fn.FPDFFormObj_GetObject(object, index), ({ x, y }) =>
              transform({ x: a * x + c * y + e, y: b * x + d * y + f }), depth + 1);
          }
          return;
        }
        if (type !== imageObject || !fn.FPDFPageObj_GetRotatedBounds(object, scratch)) {
          return;
        }
        const corners = [0, 2, 4, 6].map((index) => transform({ x: readFloat(index), y: readFloat(index + 1) }));
        const xs = corners.map(({ x }) => x);
        const ys = corners.map(({ y }) => y);
        const { x, y, width, height } = pageBoxOf({
          left: Math.min(...xs), right: Math.max(...xs),
          bottom: Math.min(...ys), top: Math.max(...ys),
        }, info.pdfCropBox);
        const left = Math.max(0, x);
        const top = Math.max(0, y);
        const clippedWidth = Math.min(x + width, info.size.width) - left;
        const clippedHeight = Math.min(y + height, info.size.height) - top;
        if (clippedWidth > 0 && clippedHeight > 0) images.push({ x: left, y: top, width: clippedWidth, height: clippedHeight });
      }

      try {
        const count = fn.FPDFPage_CountObjects(page);
        for (let index = 0; index < count; index++) visit(fn.FPDFPage_GetObject(page, index), identity, 0);
      } finally {
        fn.FPDF_ClosePage(page);
      }
      return images.sort((first, second) => first.y - second.y || first.x - second.x);
    },
    async close() {
      fn.FPDF_CloseDocument(doc);
      mem.free(scratch);
      mem.free(input);
      await runtime.destroy();
    },
  };
}
