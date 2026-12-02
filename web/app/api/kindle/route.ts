import { createWriteStream } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { convertEpubToAzw3 } from "@/lib/kindle-convert";
import { copyToKindle } from "@/lib/kindle-device";
import { KindleUsbError, type KindleUsbErrorCode } from "@/lib/kindle-errors";

export const dynamic = "force-dynamic";

const epubMimeType = "application/epub+zip";
const maxBookSize = 200 * 1024 ** 2;
const errorStatus: Record<KindleUsbErrorCode, number> = {
  disabled: 404,
  requestNotAllowed: 403,
  invalidBook: 400,
  tooLarge: 413,
  calibreMissing: 503,
  deviceMissing: 404,
  multipleDevices: 409,
  deviceBusy: 409,
  alreadyExists: 409,
  conversionFailed: 422,
  transferFailed: 500,
};

let transferring = false;

function localOrigin(request: Request): string | null {
  const host = request.headers.get("host");
  if (process.env.PDF2EPUB_KINDLE_USB !== "1" || !host ||
      !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/iu.test(host)) return null;
  return URL.parse(`http://${host}`)?.origin ?? null;
}

function errorResponse(code: KindleUsbErrorCode) {
  return Response.json({ error: code }, { status: errorStatus[code], headers: { "Cache-Control": "no-store" } });
}

function makeFilename(encodedName: string | null) {
  let name: string;
  try {
    name = decodeURIComponent(encodedName ?? "book");
  } catch {
    throw new KindleUsbError("invalidBook");
  }
  let stem = name.replace(/\.epub$/iu, "")
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/gu, "-")
    .trim().slice(0, 60).toWellFormed().replace(/^[ .]+|[ .]+$/gu, "") || "book";
  if (/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/iu.test(stem)) stem = `book-${stem}`;
  return `${stem}.azw3`;
}

async function saveEpub(request: Request, destination: string) {
  if (request.headers.get("content-type") !== epubMimeType || !request.body) {
    throw new KindleUsbError("invalidBook");
  }
  if (Number(request.headers.get("content-length")) > maxBookSize) throw new KindleUsbError("tooLarge");

  let total = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.length;
      if (total > maxBookSize) callback(new KindleUsbError("tooLarge"));
      else callback(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(request.body as import("node:stream/web").ReadableStream<Uint8Array>),
    limit,
    createWriteStream(destination, { flags: "wx", mode: 0o600 }),
    { signal: request.signal },
  );

  const file = await open(destination, "r");
  try {
    // EPUB opens with a stored, unpadded mimetype entry.
    const header = Buffer.alloc(58);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    if (bytesRead !== header.length || header.readUInt32LE(0) !== 0x04034b50 ||
        header.readUInt16LE(8) !== 0 || header.readUInt16LE(26) !== 8 || header.readUInt16LE(28) !== 0 ||
        header.subarray(30, 38).toString() !== "mimetype" || header.subarray(38).toString() !== epubMimeType) {
      throw new KindleUsbError("invalidBook");
    }
  } finally {
    await file.close();
  }
}

export function GET(request: Request) {
  return Response.json({ enabled: Boolean(localOrigin(request)) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const origin = localOrigin(request);
  if (!origin) return errorResponse("disabled");
  if (request.headers.get("origin") !== origin) return errorResponse("requestNotAllowed");
  if (transferring) return errorResponse("deviceBusy");

  transferring = true;
  let workspace: string | undefined;
  try {
    const filename = makeFilename(request.headers.get("x-book-name"));
    workspace = await mkdtemp(join(tmpdir(), "pdf2epub-kindle-"));
    const epub = join(workspace, "book.epub");
    const azw3 = join(workspace, "book.azw3");
    await saveEpub(request, epub);
    await convertEpubToAzw3(epub, azw3, request.signal);
    await copyToKindle(azw3, filename, request.signal);
    return Response.json({ ok: true, filename }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error instanceof KindleUsbError ? error.code : "transferFailed");
  } finally {
    if (workspace) {
      await rm(workspace, { force: true, recursive: true }).catch(() => {
        console.error("Could not clean up the temporary Kindle transfer directory.");
      });
    }
    transferring = false;
  }
}
