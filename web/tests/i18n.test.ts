import assert from "node:assert/strict";
import { test } from "node:test";
import { createTranslator } from "next-intl";
import { ConversionError, convertPdf, type ConversionProgress } from "../lib/convert";
import english from "../messages/en.json";
import spanish from "../messages/es.json";
import portuguese from "../messages/pt-BR.json";

test("all languages format page counts and translate conversion errors", async () => {
  const file = new File(["Invalid PDF"], "file.pdf", { type: "application/pdf" });
  const progress: ConversionProgress[] = [];
  const en = createTranslator({ locale: "en", messages: english, namespace: "Studio" });
  const es = createTranslator({ locale: "es", messages: spanish, namespace: "Studio" });
  const pt = createTranslator({ locale: "pt-BR", messages: portuguese, namespace: "Studio" });

  await assert.rejects(
    convertPdf(file, { title: "", author: "", language: "und", layout: "reflowable", ocr: false }, (state) => progress.push(state)),
    (error) => {
      assert.ok(error instanceof ConversionError);
      assert.equal(error.code, "invalidPdf");
      assert.equal(es("errors.invalidPdf"), "Selecciona un archivo PDF válido.");
      assert.equal(en(`errors.${error.code}`), "Choose a valid PDF file.");
      assert.equal(pt(`errors.${error.code}`), "Selecione um arquivo PDF válido.");
      return true;
    },
  );
  assert.deepEqual(progress, [{ phase: "opening", current: 0, total: 0 }]);
  assert.equal(en("pagesValue", { current: 2, total: 5 }), "2 of 5");
  assert.equal(es("pagesValue", { current: 2, total: 5 }), "2 de 5");
  assert.equal(pt("pagesValue", { current: 2, total: 5 }), "2 de 5");
});
