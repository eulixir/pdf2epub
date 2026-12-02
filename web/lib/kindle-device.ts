import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { lstat, open, realpath, stat, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, parse, resolve } from "node:path";
import { findCalibreTool } from "./kindle-convert";
import { KindleUsbError } from "./kindle-errors";

const mtpErrors = {
  10: "deviceMissing",
  11: "multipleDevices",
  12: "deviceBusy",
  13: "alreadyExists",
  15: "calibreMissing",
} as const;

async function mountedDocuments(configured: string) {
  if (!isAbsolute(configured)) throw new KindleUsbError("deviceMissing");

  try {
    const directory = await realpath(configured);
    if (basename(directory).toLowerCase() !== "documents") throw new KindleUsbError("deviceMissing");

    const volume = dirname(directory);
    const [folderInfo, volumeInfo] = await Promise.all([stat(directory, { bigint: true }), stat(volume, { bigint: true })]);
    if (!folderInfo.isDirectory() || folderInfo.dev !== volumeInfo.dev) throw new KindleUsbError("deviceMissing");

    if (process.platform === "win32") {
      const systemDrive = parse(process.env.SystemRoot ?? "C:\\Windows").root;
      if (volume !== parse(volume).root || volume.toLowerCase() === systemDrive.toLowerCase()) {
        throw new KindleUsbError("deviceMissing");
      }
    } else if (volume === dirname(volume) || volumeInfo.dev === (await stat(dirname(volume), { bigint: true })).dev) {
      throw new KindleUsbError("deviceMissing");
    }

    return { directory, volumeDevice: volumeInfo.dev };
  } catch {
    throw new KindleUsbError("deviceMissing");
  }
}

async function copyToMounted(source: string, destination: string, volumeDevice: bigint, signal?: AbortSignal) {
  if (signal?.aborted) throw new KindleUsbError("transferFailed");
  // shortcut: unplugging can leave an incomplete file, use atomic no-replace publishing when supported on FAT.
  const output = await open(destination, "wx").catch((error: NodeJS.ErrnoException) => {
    throw new KindleUsbError(error.code === "EEXIST" ? "alreadyExists" : "transferFailed");
  });
  const initialIdentity = await output.stat({ bigint: true }).catch(() => null);
  let complete = false;

  try {
    if (!initialIdentity || initialIdentity.dev !== volumeDevice) throw new KindleUsbError("transferFailed");
    for await (const chunk of createReadStream(source, { signal })) {
      let offset = 0;
      while (offset < chunk.length) {
        signal?.throwIfAborted();
        const { bytesWritten } = await output.write(chunk, offset, chunk.length - offset);
        if (bytesWritten === 0) throw new KindleUsbError("transferFailed");
        offset += bytesWritten;
      }
    }
    await output.sync();
    complete = true;
  } catch {
    throw new KindleUsbError("transferFailed");
  } finally {
    // FAT can assign the inode only after the first write allocates storage.
    const identity = await output.stat({ bigint: true }).catch(() => {
      complete = false;
      return initialIdentity;
    });
    await output.close().catch(() => { complete = false; });
    const current = await lstat(destination, { bigint: true }).catch(() => null);
    const ownsFile = current && identity && current.dev === identity.dev && current.ino === identity.ino;
    complete = Boolean(complete && ownsFile && current.size === identity.size && !signal?.aborted);
    if (!complete && ownsFile) await unlink(destination).catch(() => {});
  }

  if (!complete) throw new KindleUsbError("transferFailed");
}

async function copyUsingMtp(source: string, filename: string, signal?: AbortSignal) {
  if (process.platform !== "darwin" && process.platform !== "linux") throw new KindleUsbError("deviceMissing");
  const tool = await findCalibreTool("calibre-debug");
  if (signal?.aborted) throw new KindleUsbError("transferFailed");

  const script = join(process.cwd(), "scripts", "kindle-mtp.py");
  const processHandle = spawn(tool, ["--exec-file", script, "--", source, filename], {
    env: { ...process.env, CALIBRE_CONFIG_DIRECTORY: dirname(source) },
    stdio: "ignore",
  });
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    processHandle.kill("SIGTERM");
    graceTimer ??= setTimeout(() => processHandle.kill("SIGKILL"), 10_000);
  };
  const timeout = setTimeout(cancel, 120_000);
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();

  try {
    const code = await new Promise<number | null>((settle) => {
      processHandle.once("error", () => settle(null));
      processHandle.once("close", settle);
    });
    if (code === 0 && !signal?.aborted && !graceTimer) return;
    throw new KindleUsbError(mtpErrors[code as keyof typeof mtpErrors] ?? "transferFailed");
  } finally {
    signal?.removeEventListener("abort", cancel);
    clearTimeout(timeout);
    clearTimeout(graceTimer);
  }
}

export async function copyToKindle(sourceAzw3: string, filename: string, signal?: AbortSignal): Promise<void> {
  if (!/^[^<>:"/\\|?*\u0000-\u001f]+\.azw3$/iu.test(filename) || signal?.aborted) {
    throw new KindleUsbError("transferFailed");
  }

  const configured = process.env.PDF2EPUB_KINDLE_DOCUMENTS;
  if (configured) {
    const { directory, volumeDevice } = await mountedDocuments(configured);
    await copyToMounted(sourceAzw3, join(directory, filename), volumeDevice, signal);
  } else {
    await copyUsingMtp(resolve(sourceAzw3), filename, signal);
  }
}
