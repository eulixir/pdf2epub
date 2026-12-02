"use client";

import { BookOpen, ChevronDown, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export function KindleHelp() {
  const t = useTranslations("Kindle");
  const linkClassName = "inline-flex items-center gap-1.5 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

  return (
    <Collapsible className="mt-2">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="group h-9 rounded-full px-3 text-muted-foreground">
          <BookOpen aria-hidden="true" />
          {t("title")}
          <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 grid gap-4 rounded-[15px] border border-border bg-card p-5 text-sm">
        <div>
          <p className="font-semibold">{t("onlineTitle")}</p>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">{t("onlineInstructions")}</p>
          <a className={`mt-2 ${linkClassName}`} href="https://www.amazon.com/sendtokindle" target="_blank" rel="noopener noreferrer">
            {t("openAmazon")}
            <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
          </a>
        </div>
        <div className="border-t border-border pt-4">
          <p className="font-semibold">{t("usbTitle")}</p>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">{t("usbInstructions")}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            <a className={linkClassName} href="https://manual.calibre-ebook.com/conversion.html" target="_blank" rel="noopener noreferrer">
              {t("calibreGuide")}
            </a>
            <a className={linkClassName} href="https://digprjsurvey.amazon.com/csad/help/node/TCUBEdEkbIhK07ysFu" target="_blank" rel="noopener noreferrer">
              {t("usbGuide")}
            </a>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
