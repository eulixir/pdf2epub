"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { DragEvent, FormEvent, MouseEvent } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, FileText, Globe2, LockKeyhole } from "lucide-react";
import { hasLocale, useFormatter, useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { localePaths, locales, type Locale } from "@/i18n/locales";
import {
  MAX_IMAGE_PAGES,
  MAX_PDF_SIZE,
  MAX_TEXT_PAGES,
  type ConversionErrorCode,
  type ConversionProgress,
  type ConvertOptions,
} from "@/lib/convert";
import type { ConversionMessage, ConversionRequest } from "@/lib/convert.worker";
import { maintainerUrl } from "@/lib/site";

const ConversionArt = dynamic(() => import("@/components/conversion-art").then((module) => module.ConversionArt), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="aspect-[430/335] w-full max-w-[430px]" />,
});

const initialOptions: ConvertOptions = { title: "", author: "", language: "und", layout: "reflowable", ocr: false };
const bookLanguages = ["und", "pt", "en", "es", "fr", "de", "it"] as const;
const languageNames: Record<Locale, string> = { "pt-BR": "Português", en: "English" };
const mib = 1024 ** 2;
const opening: ConversionProgress = { phase: "opening", current: 0, total: 0 };

type Session =
  | { state: "idle" }
  | { state: "cancelled" }
  | { state: "busy"; progress: ConversionProgress }
  | { state: "ready"; url: string; filename: string; total: number }
  | { state: "error"; code: ConversionErrorCode | "multipleFiles" };

export default function Converter() {
  const t = useTranslations("Studio");
  const format = useFormatter();
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [changingLocale, startLocaleChange] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const downloadLink = useRef<HTMLAnchorElement>(null);
  const convertButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const converting = useRef<Worker | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [options, setOptions] = useState(initialOptions);
  const [session, setSession] = useState<Session>({ state: "idle" });
  const [dragging, setDragging] = useState(false);

  const busy = session.state === "busy";
  const ready = session.state === "ready";
  const canRetry = (session.state === "error" || session.state === "cancelled") && file !== null;
  const progress = busy ? session.progress : null;
  const downloadUrl = ready ? session.url : null;
  const total = ready ? session.total : progress?.total ?? 0;
  const current = ready ? total : progress?.current ?? 0;
  const artPhase = progress?.phase ?? (ready ? "ready" : session.state === "error" ? "error" : "idle");
  const size = file && (file.size >= mib
    ? `${format.number(file.size / mib, { maximumFractionDigits: 1 })} MiB`
    : `${format.number(Math.ceil(file.size / 1024))} KiB`);

  function stageCopy() {
    if (progress) return { title: t(`phases.${progress.phase}.title`), detail: t(`phases.${progress.phase}.description`) };
    if (ready) return { title: t("outputReady"), detail: t("readyDescription") };
    if (session.state === "error") return { title: t("errorTitle"), detail: t(`errors.${session.code}`) };
    if (session.state === "cancelled") return { title: t("cancelledTitle"), detail: t("selectedDescription") };
    return { title: file ? file.name : t("dropTitle"), detail: t(file ? "selectedDescription" : "idleDescription") };
  }

  const stage = stageCopy();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    // Both URLs share a route, so navigation can reuse the previous server locale.
    if (pathname !== localePaths[locale]) router.refresh();
  }, [locale, pathname, router]);

  useEffect(() => {
    if (!downloadUrl) return;
    downloadLink.current?.focus();
    return () => URL.revokeObjectURL(downloadUrl);
  }, [downloadUrl]);

  useEffect(() => {
    if (busy) cancelButton.current?.focus();
    if (canRetry) convertButton.current?.focus();
  }, [busy, canRetry]);

  useEffect(() => () => {
    converting.current?.terminate();
    converting.current = null;
  }, []);

  function changeLocale(nextLocale: string) {
    if (!hasLocale(locales, nextLocale)) return;
    startLocaleChange(() => router.push(localePaths[nextLocale], { scroll: false }));
  }

  function selectFile(selected: File) {
    if (converting.current) return;
    const code = selected.size === 0 ? "emptyFile"
      : selected.size > MAX_PDF_SIZE ? "fileTooLarge"
      : selected.type !== "application/pdf" && !/\.pdf$/iu.test(selected.name) ? "invalidPdf"
      : null;
    setFile(code ? null : selected);
    setOptions((previous) => ({ ...previous, title: "", author: "" }));
    setSession(code ? { state: "error", code } : { state: "idle" });
  }

  function dropFile(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    if (converting.current) return;
    const files = event.dataTransfer.files;
    if (files.length === 1) selectFile(files[0]);
    if (files.length > 1) {
      setFile(null);
      setSession({ state: "error", code: "multipleFiles" });
    }
  }

  function stopConversion(worker: Worker) {
    if (converting.current !== worker) return false;
    converting.current = null;
    worker.terminate();
    return true;
  }

  function cancelConversion(event: MouseEvent<HTMLButtonElement>) {
    // React restores the submit button before the click's default action.
    event.preventDefault();
    const worker = converting.current;
    if (worker && stopConversion(worker)) setSession({ state: "cancelled" });
  }

  function convert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || ready || converting.current) return;

    let worker: Worker;
    try {
      worker = new Worker(new URL("../lib/convert.worker.ts", import.meta.url));
    } catch {
      setSession({ state: "error", code: "conversionFailed" });
      return;
    }

    converting.current = worker;
    setSession({ state: "busy", progress: opening });
    let total = 0;
    const fail = () => {
      if (stopConversion(worker)) setSession({ state: "error", code: "conversionFailed" });
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }: MessageEvent<ConversionMessage>) => {
      if (converting.current !== worker) return;
      if (data.type === "progress") {
        total = data.progress.total;
        setSession({ state: "busy", progress: data.progress });
        return;
      }

      stopConversion(worker);
      if (data.type === "error") {
        setSession({ state: "error", code: data.code });
        return;
      }
      setSession({ state: "ready", url: URL.createObjectURL(data.blob), filename: data.filename, total });
    };
    try {
      worker.postMessage({ file, options: { ...options, ocr: options.layout === "reflowable" && options.ocr } } satisfies ConversionRequest);
    } catch {
      fail();
    }
  }

  return (
    <>
      <header className="border-b border-[#30353f]">
        <div className="studio-shell flex h-[77px] items-center justify-between gap-2 sm:gap-4">
          <div className="flex shrink-0 items-center gap-2.5 text-[17px] font-semibold tracking-[-0.045em]">
            <span className="grid size-7 place-items-center rounded-[7px] bg-[#293545] text-[#bbd8ff]">
              <FileText aria-hidden="true" className="size-4" />
            </span>
            EpubGo
          </div>
          <div className="flex items-center gap-2 sm:gap-5">
            <span className="hidden items-center gap-2 text-[13px] font-medium text-[#cad1dc] sm:inline-flex">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
              {t("labelLocal")}
            </span>
            <Select value={locale} onValueChange={changeLocale}>
              <SelectTrigger
                aria-label={t("language")}
                aria-busy={changingLocale}
                className="h-9 rounded-full px-2.5 text-[13px] sm:min-w-[8.5rem] sm:px-3"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Globe2 aria-hidden="true" className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" />
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent align="end">
                {locales.map((code) => (
                  <SelectItem key={code} value={code} lang={code}>{languageNames[code]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button asChild variant="outline" size="icon" className="size-9 rounded-full">
              <a
                href="https://github.com/eulixir/epubgo"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("repository")}
                title={t("repository")}
              >
                <svg aria-hidden="true" className="size-[18px]" fill="currentColor" viewBox="0 0 16 16">
                  <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
                </svg>
              </a>
            </Button>
          </div>
        </div>
      </header>

      <main className="studio-shell pt-8 pb-8 sm:pt-12">
        <form onSubmit={convert}>
          <div className="mb-7 flex flex-col justify-between gap-4 md:mb-9 md:flex-row md:items-end">
            <h1 className="text-[clamp(2rem,4.5vw,3rem)] leading-[1.12] font-semibold tracking-[-0.055em]">{t("pageTitle")}</h1>
            {file && (
              <div className="min-w-0 max-w-md pb-1 md:text-right">
                <p className="truncate leading-5 font-medium" title={file.name}>{file.name}</p>
                <p className="mt-1 font-mono text-[13px] text-muted-foreground">PDF · {size}</p>
              </div>
            )}
          </div>

          <input
            ref={fileInput}
            type="file"
            accept=".pdf,application/pdf"
            disabled={busy}
            hidden
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0];
              if (selected) selectFile(selected);
              event.currentTarget.value = "";
            }}
          />

          <section
            aria-labelledby="stage-title"
            data-dragging={dragging}
            className="studio-stage overflow-hidden rounded-[24px] border border-border bg-card px-5 pt-5 pb-6 data-[dragging=true]:border-primary sm:px-8 sm:pt-6 sm:pb-9 xl:px-12 xl:pb-[43px]"
            onDragOver={(event) => {
              event.preventDefault();
              if (converting.current || !event.dataTransfer.types.includes("Files")) return;
              event.dataTransfer.dropEffect = "copy";
              setDragging(true);
            }}
            onDragLeave={(event) => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
            }}
            onDrop={dropFile}
          >
            <div className="grid items-center gap-x-6 md:min-h-[346px] md:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)]">
              <div className="relative z-10 py-3 md:py-8">
                <div aria-live="polite" aria-atomic="true">
                  <h2 id="stage-title" className="wrap-break-word text-[clamp(1.75rem,4vw,2.94rem)] leading-[1.12] font-semibold tracking-[-0.055em]">{stage.title}</h2>
                  {session.state === "error"
                    ? <p role="alert" className="mt-3 max-w-lg text-[17px] leading-[26px] text-destructive">{stage.detail}</p>
                    : <p className="mt-3 max-w-lg text-[17px] leading-[26px] text-[#b8c2d1]">{stage.detail}</p>}
                </div>
                {!busy && !ready && (
                  <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button variant="outline" type="button" onClick={() => fileInput.current?.click()} className="h-10 rounded-full px-4">
                      <ArrowUpFromLine aria-hidden="true" />
                      {t(file ? "changePdf" : "choosePdf")}
                    </Button>
                    {!file && <span className="text-[13px] text-muted-foreground">{t("fileLimit", { max: MAX_PDF_SIZE / mib })}</span>}
                  </div>
                )}
              </div>
              <div className="grid w-full min-w-0 justify-items-center max-md:max-w-[290px] max-md:justify-self-center">
                <ConversionArt phase={artPhase} progress={total ? current / total : 0} />
              </div>
            </div>

            <div className="mt-1.5 border-t border-border pt-[17px] md:mt-0">
              <div className="mb-3.5 flex items-center justify-between gap-3">
                <span id="progress-label" className="text-[15px] font-medium text-[#d5dfeb]">{t("pages")}</span>
                <span className="font-mono text-base tabular-nums sm:text-[19px]">
                  {total ? t("pagesValue", { current, total }) : "—"}
                </span>
              </div>
              <Progress
                aria-hidden={!busy && !ready}
                aria-labelledby="progress-label"
                aria-valuetext={total ? t("pagesValue", { current, total }) : undefined}
                value={total ? current : null}
                max={total || 100}
                className="h-[7px] rounded-full bg-[#3b4658]"
              />
            </div>
          </section>

          <section aria-labelledby="settings-title" className="mt-7 grid items-start gap-6 lg:mt-[34px] lg:grid-cols-[minmax(0,1fr)_minmax(326px,0.7fr)] lg:gap-9">
            <div className="min-w-0">
              <div className="mb-4 flex min-h-7 flex-wrap items-center justify-between gap-x-3">
                <h2 id="settings-title" className="text-[17px] leading-6 font-semibold">{t("options")}</h2>
                {ready && (
                  <Button type="button" variant="ghost" size="sm" className="rounded-full text-muted-foreground" onClick={() => setSession({ state: "idle" })}>
                    {t("editOptions")}
                  </Button>
                )}
              </div>

              {busy || ready ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm sm:grid-cols-[1.05fr_0.8fr_1.55fr_1.08fr]">
                  {[
                    [t("layout"), t(`formats.${options.layout}`)],
                    [t("ocrShort"), t(options.ocr && options.layout === "reflowable" ? "ocrOn" : "ocrOff")],
                    [t("metadata"), [options.title.trim(), options.author.trim()].filter(Boolean).join(" · ") || t("autoMetadata")],
                    [t("bookLanguage"), t(`languages.${options.language as (typeof bookLanguages)[number]}`)],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="mb-1.5 text-[13px] text-muted-foreground">{label}</dt>
                      <dd className="wrap-break-word leading-5 text-[#dce3ed]">{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                    <ToggleGroup
                      type="single"
                      aria-label={t("layout")}
                      value={options.layout}
                      onValueChange={(value) => {
                        if (value === "reflowable" || value === "fixed") setOptions({ ...options, layout: value });
                      }}
                      className="w-fit rounded-full border border-border bg-card p-1"
                    >
                      <ToggleGroupItem value="reflowable" className="h-8 rounded-full px-3.5 text-[13px] data-[state=on]:bg-accent">{t("formats.reflowable")}</ToggleGroupItem>
                      <ToggleGroupItem value="fixed" className="h-8 rounded-full px-3.5 text-[13px] data-[state=on]:bg-accent">{t("formats.fixed")}</ToggleGroupItem>
                    </ToggleGroup>
                    {options.layout === "reflowable" && (
                      <div className="flex items-center gap-2">
                        <Switch id="ocr" checked={options.ocr} onCheckedChange={(ocr) => setOptions({ ...options, ocr })} aria-describedby={options.ocr ? "mode-hint" : undefined} />
                        <Label htmlFor="ocr" className="cursor-pointer">{t("ocr")}</Label>
                      </div>
                    )}
                  </div>
                  <p id="mode-hint" className="mt-2 text-[13px] text-muted-foreground">
                    {options.layout === "fixed" ? t("fixedLimit", { max: MAX_IMAGE_PAGES })
                      : options.ocr ? t("ocrHint", { max: MAX_IMAGE_PAGES })
                        : t("textLimit", { max: MAX_TEXT_PAGES })}
                  </p>
                  <Collapsible className="mt-3.5">
                    <CollapsibleTrigger asChild>
                      <Button type="button" variant="ghost" className="group -ml-2.5 h-8 rounded-full px-2.5">
                        {t("metadata")}
                        <span className="text-[13px] font-normal text-muted-foreground">{t("optional")}</span>
                        <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div className="grid gap-2">
                        <Label htmlFor="book-title">{t("title")}</Label>
                        <Input id="book-title" value={options.title} maxLength={300} onChange={(event) => setOptions({ ...options, title: event.target.value })} />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="book-author">{t("author")}</Label>
                        <Input id="book-author" value={options.author} maxLength={300} onChange={(event) => setOptions({ ...options, author: event.target.value })} />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="book-language">{t("bookLanguage")}</Label>
                        <Select value={options.language} onValueChange={(language) => setOptions({ ...options, language })}>
                          <SelectTrigger id="book-language" className="h-8 w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {bookLanguages.map((code) => <SelectItem key={code} value={code}>{t(`languages.${code}`)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </>
              )}
            </div>

            <div className="flex min-h-[113px] flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-[15px] border border-border bg-card p-5 min-[460px]:flex-nowrap">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-[#293545] text-[#bbd8ff]">
                  <FileText aria-hidden="true" className="size-[17px]" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold" title={ready ? session.filename : undefined}>{ready ? session.filename : t("documentName")}</p>
                  <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">{t(ready ? "outputReady" : "outputWaiting")}</p>
                </div>
              </div>
              {ready ? (
                <Button asChild className="studio-download h-10 shrink-0 rounded-full px-4">
                  <a ref={downloadLink} href={session.url} download={session.filename}><ArrowDownToLine aria-hidden="true" />{t("download")}</a>
                </Button>
              ) : busy ? (
                <Button ref={cancelButton} type="button" variant="outline" onClick={cancelConversion} className="h-10 shrink-0 rounded-full px-4">
                  {t("cancelConversion")}
                </Button>
              ) : (
                <Button ref={convertButton} type="submit" disabled={!file} className="h-10 shrink-0 rounded-full px-4">{t("convert")}</Button>
              )}
            </div>
          </section>
        </form>

        <div className="mt-10 space-y-8 border-t border-border pt-6 lg:mt-12 lg:space-y-10 lg:pt-8">
          <section aria-labelledby="guide-title">
            <h2 id="guide-title" className="text-2xl font-semibold tracking-tight">{t("guide.title")}</h2>
            <ol className="mt-3 grid list-inside list-decimal gap-2 text-sm leading-relaxed text-muted-foreground marker:font-medium marker:text-primary sm:grid-cols-3 sm:gap-5">
              <li>{t("guide.selectStep", { max: MAX_PDF_SIZE / mib })}</li>
              <li>{t("guide.convertStep")}</li>
              <li>{t("guide.downloadStep")}</li>
            </ol>
          </section>

          <section aria-labelledby="guide-modes-title">
            <h2 id="guide-modes-title" className="text-xl font-semibold tracking-tight">{t("guide.modes")}</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-3">
              {([
                ["formats.reflowable", "guide.reflowable"],
                ["formats.fixed", "guide.fixed"],
                ["guide.scannedTitle", "guide.scanned"],
              ] as const).map(([heading, description]) => (
                <li key={heading} className="rounded-xl border border-border bg-card p-4">
                  <h3 className="font-semibold">{t(heading)}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(description)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="guide-questions-title">
            <h2 id="guide-questions-title" className="text-xl font-semibold tracking-tight">{t("guide.questions")}</h2>
            <div className="mt-3 divide-y divide-border rounded-xl border border-border">
              {([
                ["guide.imageQuestion", "guide.imageAnswer"],
                ["guide.uploadQuestion", "guide.uploadAnswer"],
              ] as const).map(([question, answer]) => (
                <details key={question} className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    {t(question)}
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
                  </summary>
                  <p className="max-w-3xl px-4 pb-4 text-sm leading-relaxed text-muted-foreground">{t(answer)}</p>
                </details>
              ))}
            </div>
          </section>
        </div>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#30353f] pt-4.5 text-[13px] leading-5 text-[#c4cdd9] lg:mt-10">
          <p className="flex items-center gap-2"><LockKeyhole aria-hidden="true" className="size-3.5 shrink-0" />{t("privacy")}</p>
          {process.env.NEXT_PUBLIC_VERCEL_ENV === "production" && <p>{t("pageAnalytics")}</p>}
          <p>{t("maintainedBy")} <a className="underline underline-offset-4" href={maintainerUrl}>eulixir</a></p>
          {ready && <Button type="button" size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>{t("anotherPdf")}</Button>}
        </footer>
      </main>
    </>
  );
}
