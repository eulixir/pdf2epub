import type { DocumentHandle, PageDestination, PageHandle, PageLayout } from "@embedpdf/engine";
import type { PageBox } from "@embedpdf/engine-core";
import type { Worker as OcrWorker } from "tesseract.js";
import { writeEpub, type BookMetadata, type FixedPage } from "./epub";
import type { openPdfImages } from "./pdf-images";
import { cleanText, splitIntoChapters, type BookImage, type TextPage } from "./text";

export const MAX_PDF_SIZE = 25 * 1024 ** 2;
export const MAX_IMAGE_PAGES = 100;
export const MAX_TEXT_PAGES = 500;
const MAX_TEXT_LENGTH = 8_000_000;
const MAX_IMAGE_BYTES = 64 * 1024 ** 2;
export const OCR_LANGUAGES: Readonly<Record<string, string>> = {
  und: "eng", en: "eng", pt: "por", es: "spa", fr: "fra", de: "deu", it: "ita",
};

export type ConvertOptions = BookMetadata & { layout: "reflowable" | "fixed"; ocr: boolean };
export type ConversionProgress = {
  phase: "opening" | "extracting" | "rendering" | "ocr" | "packaging";
  current: number;
  total: number;
};

export type ConversionErrorCode =
  | "emptyFile"
  | "fileTooLarge"
  | "invalidPdf"
  | "invalidLanguage"
  | "unsupportedOcrLanguage"
  | "noPages"
  | "tooManyPages"
  | "tooManyTextPages"
  | "textOutputTooLarge"
  | "imageOutputTooLarge"
  | "invalidPageSize"
  | "ocrFailed"
  | "ocrNoText"
  | "noText"
  | "passwordProtected"
  | "unreadablePdf"
  | "forbidden"
  | "conversionFailed";

export class ConversionError extends Error {
  constructor(public readonly code: ConversionErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.name = "ConversionError";
  }
}

const hasText = (value: string) => /[\p{L}\p{N}]/u.test(value);
const normalize = (value: string) => cleanText(value).replace(/\s+/gu, " ").trim();

async function renderPage(page: PageHandle, info: PageLayout, longestSide: number, rect?: PageBox) {
  const { width, height } = rect ?? info.size;
  const scale = longestSide / Math.max(width, height);
  if (!Number.isFinite(scale) || scale <= 0) throw new ConversionError("invalidPageSize");
  return page.render.image({
    format: "png", rotation: info.rotation, viewport: { kind: "scale", scale },
    target: rect && { kind: "rect", rect },
  });
}

type PositionedImage = BookImage & { y: number };

async function startOcr(language: string): Promise<OcrWorker> {
  const { createWorker, OEM } = await import("tesseract.js");
  return createWorker(language, OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr",
    langPath: "/ocr",
    workerBlobURL: false,
    // Job failures already reject their promises.
    errorHandler: () => undefined,
  });
}

async function readOutline(doc: DocumentHandle, countText: (text: string) => void) {
  const bookmarks = new Map<number, { title: string; destination: PageDestination }[]>();
  const outline = await doc.outline.get().catch(() => null);
  for (const item of outline?.items ?? []) {
    if (item.target?.kind !== "goto") continue;
    countText(item.title);
    if (!normalize(item.title)) continue;
    const { destination } = item.target;
    const id = destination.page.objectNumber;
    const entries = bookmarks.get(id) ?? [];
    entries.push({ title: item.title, destination });
    bookmarks.set(id, entries);
  }
  return bookmarks;
}

async function readTextPage(
  page: PageHandle,
  info: PageLayout,
  bookmarks: Awaited<ReturnType<typeof readOutline>>,
  countText: (text: string) => void,
  images: PositionedImage[],
  recognizedText?: string,
): Promise<TextPage> {
  const starts = new Map<number, { x: number; y: number; height: number }>();
  let text = recognizedText ?? "";
  countText(text);
  if (!hasText(text)) {
    const snapshot = await page.text.get();
    text = snapshot.text;
    countText(text);
    const visual = await page.text.layout();
    const { boundaryTextOffset } = await import("@embedpdf/engine-core");
    for (const run of visual.runs) {
      starts.set(boundaryTextOffset(snapshot, run.start), run.rect);
    }
  }

  const blocks: TextPage["blocks"] = [];
  const markers: NonNullable<TextPage["bookmarks"]> = [];
  const pending = [...(bookmarks.get(info.ref.objectNumber) ?? [])];
  let paragraph: string[] = [];
  let offset = 0;
  let previous: ReturnType<typeof starts.get>;
  let nextImage = 0;

  function flush() {
    if (paragraph.length) blocks.push(paragraph.join("\n"));
    paragraph = [];
  }

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const position = starts.get(offset + raw.length - raw.trimStart().length) ?? starts.get(offset);
    offset += raw.length + 1;
    if (!line) {
      flush();
      continue;
    }

    while (position && nextImage < images.length && images[nextImage].y <= position.y) {
      flush();
      blocks.push(images[nextImage++]);
    }

    if (pending.length) {
      const title = normalize(line).toLowerCase();
      const matched = pending.filter((item) => {
        if (normalize(item.title).toLowerCase() === title) return true;
        const { destination } = item;
        return position && "y" in destination && destination.y !== null && position.y + position.height >= destination.y
          && (!previous || previous.y + previous.height < destination.y);
      });
      if (matched.length) {
        flush();
        for (const item of matched) markers.push({ index: blocks.length, title: item.title });
        for (const item of matched) pending.splice(pending.indexOf(item), 1);
      }
    }

    // shortcut: reconstruct paragraph breaks from horizontal text; complex layouts use fixed mode.
    if (position && previous) {
      const lineHeight = Math.max(position.height, previous.height);
      if (position.y - previous.y > lineHeight * 1.6 || position.y < previous.y - lineHeight ||
          Math.abs(position.x - previous.x) > lineHeight * 1.6) flush();
    }
    paragraph.push(line);
    previous = position;
  }
  flush();
  for (; nextImage < images.length; nextImage++) blocks.push(images[nextImage]);

  return { blocks, bookmarks: [...pending.map(({ title }) => ({ index: 0, title })), ...markers] };
}

export async function convertPdf(
  file: File,
  options: ConvertOptions,
  onProgress: (progress: ConversionProgress) => void,
): Promise<{ blob: Blob; filename: string }> {
  let doc: DocumentHandle | undefined;
  let ocr: OcrWorker | undefined;
  let engine: ReturnType<typeof import("@embedpdf/engine")["localEngine"]> | undefined;
  let imageSource: Awaited<ReturnType<typeof openPdfImages>> | undefined;
  try {
    onProgress({ phase: "opening", current: 0, total: 0 });
    if (!file.size) throw new ConversionError("emptyFile");
    if (file.size > MAX_PDF_SIZE) throw new ConversionError("fileTooLarge");
    const header = await file.slice(0, 1024).text();
    if (!header.includes("%PDF-")) throw new ConversionError("invalidPdf");

    const language = options.language || "und";
    if (!/^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?$/iu.test(language)) {
      throw new ConversionError("invalidLanguage");
    }
    const ocrLanguage = options.ocr && options.layout === "reflowable" ? OCR_LANGUAGES[language.split("-")[0].toLowerCase()] : undefined;
    if (options.ocr && !ocrLanguage) throw new ConversionError("unsupportedOcrLanguage");

    const { localEngine } = await import("@embedpdf/engine");
    engine = localEngine();
    doc = await engine.open({ kind: "bytes", bytes: await file.arrayBuffer() }, { scope: ["pdf.permissions"] });
    const { pages } = await doc.pages.list();
    const total = pages.length;
    if (!total) throw new ConversionError("noPages");
    const usesImages = options.layout === "fixed" || !!ocrLanguage;
    if (total > (usesImages ? MAX_IMAGE_PAGES : MAX_TEXT_PAGES)) {
      throw new ConversionError(usesImages ? "tooManyPages" : "tooManyTextPages");
    }

    const pdfMetadata = await doc.metadata.get();
    const metadata = {
      title: normalize(options.title) || normalize(pdfMetadata.title ?? "") || normalize(file.name.replace(/\.pdf$/iu, "")) || "PDF",
      author: normalize(options.author) || normalize(pdfMetadata.author ?? ""),
      language,
    };
    const fixedPages: FixedPage[] = [];
    let imageBytes = 0;
    async function packImage(image: Awaited<ReturnType<typeof renderPage>>) {
      const data = image.source.kind === "bytes" ? image.source.bytes : new Uint8Array(await (await image.blob()).arrayBuffer());
      imageBytes += data.byteLength;
      if (imageBytes > MAX_IMAGE_BYTES) throw new ConversionError("imageOutputTooLarge");
      return data;
    }
    let textLength = 0;
    const countText = (text: string) => {
      textLength += text.length;
      if (textLength > MAX_TEXT_LENGTH) throw new ConversionError("textOutputTooLarge");
    };
    const textPages: TextPage[] = [];
    const bookmarks = options.layout === "reflowable" ? await readOutline(doc, countText) : new Map();
    const phase = options.layout === "fixed" ? "rendering" : ocrLanguage ? "ocr" : "extracting";
    if (options.layout === "reflowable") {
      const { openPdfImages } = await import("./pdf-images");
      imageSource = await openPdfImages(await file.arrayBuffer());
    }
    onProgress({ phase, current: 0, total });

    for (const [index, info] of pages.entries()) {
      const page = doc.page(info.ref);
      if (options.layout === "fixed") {
        const image = await renderPage(page, info, 1600);
        fixedPages.push({ data: await packImage(image), width: image.width, height: image.height });
      } else {
        let recognizedText: string | undefined;
        if (ocrLanguage) {
          try {
            ocr ??= await startOcr(ocrLanguage);
            const image = await renderPage(page, info, 3000);
            recognizedText = (await ocr.recognize(await image.blob())).data.text;
          } catch (error) {
            throw new ConversionError("ocrFailed", { cause: error });
          }
        }
        const images: PositionedImage[] = [];
        for (const box of imageSource!.boxes(info)) {
          // Full-page scans are already represented by their recognized text.
          if (recognizedText && hasText(recognizedText) && box.width >= info.size.width * 0.9 && box.height >= info.size.height * 0.9) continue;
          const longestSide = Math.min(1600, Math.max(box.width, box.height) * 2);
          images.push({ data: await packImage(await renderPage(page, info, longestSide, box)), y: box.y });
        }
        textPages.push(await readTextPage(page, info, bookmarks, countText, images, recognizedText));
      }
      onProgress({ phase, current: index + 1, total });
    }

    if (options.layout === "reflowable" && !textPages.some((page) => page.blocks.some((block) => typeof block === "string" && hasText(block)))) {
      throw new ConversionError(options.ocr ? "ocrNoText" : "noText");
    }

    onProgress({ phase: "packaging", current: total, total });
    const bytes = await writeEpub(metadata, options.layout === "fixed"
      ? { layout: "fixed", pages: fixedPages }
      : { layout: "reflowable", chapters: splitIntoChapters(textPages, metadata.title) });
    const stem = metadata.title.replace(/[<>:"/\\|?*]/gu, "-").slice(0, 120).toWellFormed().replace(/[ .]+$/u, "") || "pdf";
    return { blob: new Blob([bytes], { type: "application/epub+zip" }), filename: `${stem}.epub` };
  } catch (error) {
    if (error instanceof ConversionError) throw error;
    const code = typeof error === "object" && error && "code" in error ? error.code : undefined;
    if (code === "DocPasswordRequired" || code === "DocPasswordIncorrect") throw new ConversionError("passwordProtected");
    if (code === "DocOpenFailed" || code === "MalformedPdf") throw new ConversionError("unreadablePdf");
    if (code === "Forbidden") throw new ConversionError("forbidden");
    throw new ConversionError("conversionFailed", { cause: error });
  } finally {
    await ocr?.terminate().catch(() => undefined);
    await imageSource?.close().catch(() => undefined);
    await doc?.close().catch(() => undefined);
    await engine?.destroy().catch(() => undefined);
  }
}
