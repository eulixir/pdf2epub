import { copyFile, mkdir, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const output = new URL("../public/ocr/", import.meta.url);
const core = dirname(require.resolve("tesseract.js-core/package.json"));

await mkdir(output, { recursive: true });

const sources = [
  join(dirname(require.resolve("tesseract.js/package.json")), "dist", "worker.min.js"),
  ...(await readdir(core))
    .filter((name) => /^tesseract-core.*-lstm\.wasm\.js$/.test(name))
    .map((name) => join(core, name)),
];

for (const language of ["eng", "por", "spa", "fra", "deu", "ita"]) {
  const data = dirname(require.resolve(`@tesseract.js-data/${language}/package.json`));
  sources.push(join(data, "4.0.0_best_int", `${language}.traineddata.gz`));
}

await Promise.all(sources.map((source) => copyFile(source, new URL(basename(source), output))));
