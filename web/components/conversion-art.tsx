import type { CSSProperties } from "react";
import styles from "./conversion-art.module.css";

export type ConversionArtProps = {
  phase: "idle" | "opening" | "extracting" | "rendering" | "ocr" | "packaging" | "ready" | "error";
  progress: number;
};

export function ConversionArt({ phase, progress }: ConversionArtProps) {
  const fraction = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;

  return (
    <div
      aria-hidden="true"
      className={`${styles.artwork} relative isolate aspect-[430/335] w-full max-w-[430px] overflow-hidden`}
      data-phase={phase}
      style={{ "--conversion-progress": fraction } as CSSProperties}
    >
      <div className={`${styles.glow} absolute`} />

      <div className={`${styles.pdf} absolute`}>
        <div className={`${styles.pdfFront} relative flex flex-col`}>
          <span className={`${styles.label} font-mono`}>PDF</span>
          <div className={`${styles.pdfLines} flex flex-col`}>
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>

      <div className={`${styles.page} absolute flex flex-col`}>
        <span />
        <span />
        <span />
      </div>

      <div className={`${styles.epub} absolute`}>
        <div className={`${styles.cover} relative`}>
          <span className={`${styles.label} absolute font-mono`}>EPUB</span>
          <div className={`${styles.bookIcon} absolute`}>
            <span />
            <span />
          </div>
          <div className={`${styles.coverLines} absolute flex flex-col items-center`}>
            <span />
            <span />
          </div>
        </div>
      </div>
    </div>
  );
}
