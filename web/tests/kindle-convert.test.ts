import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { convertEpubToAzw3, findCalibreTool } from "../lib/kindle-convert";
import { KindleUsbError } from "../lib/kindle-errors";

test("discovers a local converter and requires a completed, nonempty output", { skip: process.platform === "win32" }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "pdf2epub-test-"));
  const originalPath = process.env.PATH;

  try {
    const tool = join(directory, "ebook-convert");
    await writeFile(tool, `#!/bin/sh
case "$1" in
  */empty.epub) : > "$2" ;;
  */missing.epub) exit 0 ;;
  */failed.epub) printf 'private conversion details' >&2; exit 1 ;;
  */wait.epub) exec /bin/sleep 30 ;;
  *) /bin/cp "$1" "$2" ;;
esac
`, { mode: 0o700 });
    process.env.PATH = [directory, originalPath].filter(Boolean).join(delimiter);
    assert.equal(await findCalibreTool("ebook-convert"), tool);

    const source = join(directory, "Livro & notas.epub");
    const output = join(directory, "Livro & notas.azw3");
    await writeFile(source, "converted fixture");
    await convertEpubToAzw3(source, output);
    assert.equal(await readFile(output, "utf8"), "converted fixture");

    const isConversionFailure = (error: unknown) => error instanceof KindleUsbError && error.code === "conversionFailed";
    for (const sample of ["empty", "missing", "failed"]) {
      await assert.rejects(convertEpubToAzw3(join(directory, `${sample}.epub`), join(directory, `${sample}.azw3`)), isConversionFailure);
    }

    await assert.rejects(
      convertEpubToAzw3(join(directory, "wait.epub"), join(directory, "wait.azw3"), AbortSignal.timeout(100)),
      isConversionFailure,
    );
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    await rm(directory, { recursive: true, force: true });
  }
});
