import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { KindleUsbError } from "./kindle-errors";

declare const Bun: {
  which(name: string, options: { PATH?: string }): string | null;
  spawn(command: string[], options: {
    stdin: "ignore";
    stdout: "ignore";
    stderr: "ignore";
    timeout: number;
    signal?: AbortSignal;
    killSignal: "SIGKILL";
    windowsHide: boolean;
  }): { exited: Promise<number> };
};

export async function findCalibreTool(name: "ebook-convert" | "calibre-debug"): Promise<string> {
  const fromPath = Bun.which(name, { PATH: process.env.PATH });
  if (fromPath) return resolve(fromPath);

  const candidates = process.platform === "darwin"
    ? ["/Applications", join(homedir(), "Applications")].map((directory) => join(directory, "calibre.app", "Contents", "MacOS", name))
    : process.platform === "win32"
      ? [process.env.ProgramW6432, process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]
        .filter((directory): directory is string => Boolean(directory))
        .map((directory) => join(directory, "Calibre2", `${name}.exe`))
      : [];

  for (const candidate of candidates) {
    const executable = await access(candidate, constants.X_OK).then(() => true, () => false);
    if (executable && (await stat(candidate).catch(() => null))?.isFile()) return candidate;
  }

  throw new KindleUsbError("calibreMissing");
}

export async function convertEpubToAzw3(sourcePath: string, destinationPath: string, signal?: AbortSignal): Promise<void> {
  const tool = await findCalibreTool("ebook-convert");
  const destination = resolve(destinationPath);

  try {
    const subprocess = Bun.spawn([tool, resolve(sourcePath), destination], {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
      timeout: 120_000,
      signal,
      killSignal: "SIGKILL",
      windowsHide: true,
    });
    if ((await subprocess.exited) === 0 && !signal?.aborted) {
      const output = await stat(destination);
      if (output.isFile() && output.size > 0) return;
    }
  } catch {
    // Keep platform-specific conversion and filesystem errors inside the server.
  }

  throw new KindleUsbError("conversionFailed");
}
