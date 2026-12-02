"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronDown, ExternalLink, LoaderCircle, Usb } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { isKindleUsbErrorCode, type KindleUsbErrorCode } from "@/lib/kindle-errors";

type KindleBook = { url: string; filename: string; blob: Blob };
type TransferStatus =
  | { state: "idle" | "pending" }
  | { state: "success"; filename: string }
  | { state: "error"; code: KindleUsbErrorCode };

const linkClassName = "inline-flex items-center gap-1.5 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

function KindleTransfer({ book, onPendingChange }: { book: KindleBook; onPendingChange: (pending: boolean) => void }) {
  const t = useTranslations("Kindle");
  const inFlight = useRef(false);
  const [status, setStatus] = useState<TransferStatus>({ state: "idle" });
  const pending = status.state === "pending";

  async function transfer() {
    if (inFlight.current || status.state === "success") return;

    inFlight.current = true;
    setStatus({ state: "pending" });
    onPendingChange(true);
    try {
      const response = await fetch("/api/kindle", {
        method: "POST",
        headers: { "Content-Type": "application/epub+zip", "X-Book-Name": encodeURIComponent(book.filename) },
        body: book.blob,
        redirect: "error",
      });
      const payload: unknown = await response.json();
      if (payload && typeof payload === "object") {
        if (response.ok && "ok" in payload && payload.ok === true && "filename" in payload && typeof payload.filename === "string") {
          setStatus({ state: "success", filename: payload.filename });
          return;
        }
        if ("error" in payload && isKindleUsbErrorCode(payload.error)) {
          setStatus({ state: "error", code: payload.error });
          return;
        }
      }
      setStatus({ state: "error", code: "transferFailed" });
    } catch {
      setStatus({ state: "error", code: "transferFailed" });
    } finally {
      inFlight.current = false;
      onPendingChange(false);
    }
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button type="button" variant="outline" className="h-10 rounded-full border-primary/45 px-4 text-primary" disabled={pending || status.state === "success"} onClick={transfer}>
        {pending ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <Usb aria-hidden="true" />}
        {t(pending ? "transferring" : status.state === "success" ? "transferred" : "transferUsb")}
      </Button>
      {status.state === "error" ? (
        <p role="alert" className="text-[13px] leading-5 text-destructive">{t(`errors.${status.code}`)}</p>
      ) : (
        <p role="status" className="wrap-break-word text-[13px] leading-5 text-muted-foreground">
          {status.state === "success" ? t("usbSuccess", { filename: status.filename }) : t(pending ? "usbProgress" : "usbReady")}
        </p>
      )}
    </div>
  );
}

export function KindleHelp({ book, onPendingChange }: { book?: KindleBook; onPendingChange: (pending: boolean) => void }) {
  const t = useTranslations("Kindle");
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) return;

    const controller = new AbortController();
    void fetch("/api/kindle", { cache: "no-store", redirect: "error", signal: controller.signal })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!controller.signal.aborted && response.ok && payload && typeof payload === "object" && "enabled" in payload) {
          setEnabled(payload.enabled === true);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <div className="mt-3">
      {book && enabled ? <KindleTransfer key={book.url} book={book} onPendingChange={onPendingChange} /> : (
        <p className="flex items-start gap-2 text-[13px] leading-5 text-muted-foreground">
          <Usb aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t(enabled ? "usbAfterConversion" : "usbLocalMode")}
        </p>
      )}
      <Collapsible className="mt-1">
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" className="group h-9 rounded-full px-3 text-muted-foreground">
            <BookOpen aria-hidden="true" />
            {t("title")}
            <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2 grid gap-4 rounded-[15px] border border-border bg-card p-5 text-sm">
          <div>
            <p className="font-semibold">{t("usbTitle")}</p>
            <p className="mt-1.5 leading-relaxed text-muted-foreground">
              {t.rich("usbInstructions", { command: (chunks) => <code className="font-mono text-foreground">{chunks}</code> })}
            </p>
            <p className="mt-1.5 wrap-break-word leading-relaxed text-muted-foreground">
              {t.rich("usbMountInstructions", { command: (chunks) => <code className="font-mono text-foreground">{chunks}</code> })}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              <a className={linkClassName} href="https://calibre-ebook.com/download" target="_blank" rel="noopener noreferrer">
                {t("calibreGuide")}
              </a>
              <a className={linkClassName} href="https://digprjsurvey.amazon.com/csad/help/node/TCUBEdEkbIhK07ysFu" target="_blank" rel="noopener noreferrer">
                {t("usbGuide")}
              </a>
            </div>
          </div>
          <div className="border-t border-border pt-4">
            <p className="font-semibold">{t("onlineTitle")}</p>
            <p className="mt-1.5 leading-relaxed text-muted-foreground">{t("onlineInstructions")}</p>
            <a className={`mt-2 ${linkClassName}`} href="https://www.amazon.com/sendtokindle" target="_blank" rel="noopener noreferrer">
              {t("openAmazon")}
              <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
            </a>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
