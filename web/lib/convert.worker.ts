/// <reference lib="webworker" />

import { ConversionError, convertPdf, type ConversionErrorCode, type ConversionProgress, type ConvertOptions } from "./convert";

export type ConversionRequest = { file: File; options: ConvertOptions };
export type ConversionMessage =
  | { type: "progress"; progress: ConversionProgress }
  | { type: "result"; blob: Blob; filename: string }
  | { type: "error"; code: ConversionErrorCode };

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener("message", async ({ data }: MessageEvent<ConversionRequest>) => {
  try {
    const result = await convertPdf(data.file, data.options, (progress) => {
      self.postMessage({ type: "progress", progress } satisfies ConversionMessage);
    });
    self.postMessage({ type: "result", ...result } satisfies ConversionMessage);
  } catch (error) {
    const code = error instanceof ConversionError ? error.code : "conversionFailed";
    self.postMessage({ type: "error", code } satisfies ConversionMessage);
  }
}, { once: true });
