import { ArrowDownToLine, ArrowRight, FileText } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { MAX_IMAGE_PAGES, MAX_PDF_SIZE } from "@/lib/convert";
import { ocrGuidePath, siteOrigin } from "@/lib/site";

const title = "Como converter PDF digitalizado para EPUB com OCR";
const description =
  "Converta um PDF digitalizado para EPUB com OCR grátis no navegador. Compare um PDF de exemplo com o EPUB gerado, sem enviar arquivos.";

export const metadata: Metadata = {
  title: `${title} | EpubGo`,
  description,
  alternates: { canonical: `${siteOrigin}${ocrGuidePath}` },
  openGraph: {
    type: "article",
    siteName: "EpubGo",
    locale: "pt_BR",
    url: `${siteOrigin}${ocrGuidePath}`,
    title,
    description,
  },
};

export default function OcrGuide() {
  return (
    <>
      <header className="border-b border-border">
        <div className="studio-shell flex h-[77px] items-center">
          <a href="/" className="inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight">
            <span className="grid size-7 place-items-center rounded-[7px] bg-accent text-accent-foreground">
              <FileText aria-hidden="true" className="size-4" />
            </span>
            EpubGo
          </a>
        </div>
      </header>

      <main className="studio-shell pb-16 pt-10 sm:pt-16">
        <article className="mx-auto max-w-4xl space-y-12 sm:space-y-16">
          <header className="space-y-5">
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Se você não consegue selecionar uma frase no PDF, ela provavelmente faz parte de uma imagem. O
              reconhecimento óptico de caracteres (OCR) recupera o texto dessas páginas para criar um EPUB com
              fonte ajustável. O EpubGo processa o arquivo no navegador, de graça.
            </p>
            <Button asChild className="h-11 rounded-full px-5">
              <a href="/">Testar no EpubGo <ArrowRight aria-hidden="true" /></a>
            </Button>
          </header>

          <section aria-labelledby="comparacao" className="space-y-4">
            <h2 id="comparacao" className="text-2xl font-semibold tracking-tight">O mesmo trecho antes e depois da conversão</h2>
            <p className="max-w-2xl leading-relaxed text-muted-foreground">
              O PDF de exemplo tem uma página digitalizada. Convertemos a página com OCR em português. No EPUB
              resultante, você pode selecionar o trecho e ajustar o tamanho da letra no leitor.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <figure className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
                <figcaption className="text-sm font-semibold">Antes · PDF digitalizado</figcaption>
                <Image
                  src="/examples/pdf-ocr.webp"
                  alt="Trecho digitalizado de Uma manhã na serra, com letras impressas na imagem."
                  width={960}
                  height={380}
                  unoptimized
                  className="h-auto w-full rounded-lg"
                />
                <Button asChild variant="outline" className="mt-auto h-10 self-start px-3.5">
                  <a href="/examples/pdf-ocr.pdf" download><ArrowDownToLine aria-hidden="true" /> Baixar PDF original</a>
                </Button>
              </figure>

              <figure className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
                <figcaption className="text-sm font-semibold">Depois · EPUB com texto adaptável</figcaption>
                <blockquote className="space-y-2 rounded-lg bg-background p-4 font-serif leading-relaxed">
                  <p className="font-semibold">Uma manhã na serra</p>
                  <p>Às seis da manhã, Clara abriu a janela e viu a névoa sobre o vale.</p>
                </blockquote>
                <Button asChild variant="outline" className="mt-auto h-10 self-start px-3.5">
                  <a href="/examples/pdf-ocr.epub" download><ArrowDownToLine aria-hidden="true" /> Baixar EPUB gerado</a>
                </Button>
              </figure>
            </div>
          </section>

          <section aria-labelledby="passos" className="space-y-4">
            <h2 id="passos" className="text-2xl font-semibold tracking-tight">Como converter seu PDF</h2>
            <ol className="max-w-3xl list-decimal space-y-3 ps-6 leading-relaxed text-muted-foreground marker:font-medium marker:text-primary">
              <li>Abra o EpubGo e selecione um PDF de até {MAX_PDF_SIZE / 1024 ** 2} MiB e {MAX_IMAGE_PAGES} páginas.</li>
              <li>Escolha <strong className="text-foreground">Texto adaptável</strong> e ative <strong className="text-foreground">Reconhecer texto (OCR)</strong>.</li>
              <li>Abra <strong className="text-foreground">Dados do livro</strong> e selecione o idioma do texto em <strong className="text-foreground">Idioma do livro</strong>. Para reproduzir o exemplo, selecione Português.</li>
              <li>Clique em <strong className="text-foreground">Converter para EPUB</strong> e depois em <strong className="text-foreground">Baixar EPUB</strong>.</li>
            </ol>
          </section>

          <section aria-labelledby="qualidade" className="max-w-3xl space-y-4">
            <h2 id="qualidade" className="text-2xl font-semibold tracking-tight">Quando usar OCR ou layout fixo</h2>
            <p className="leading-relaxed text-muted-foreground">
              Use OCR para ler com fonte ajustável. Páginas tortas, desfocadas ou com pouco contraste podem ter
              palavras reconhecidas incorretamente. Revise o EPUB e, se puder, tente uma digitalização mais nítida.
            </p>
            <p className="leading-relaxed text-muted-foreground">
              Se a posição de tabelas, ilustrações ou colunas for mais importante, escolha <strong className="text-foreground">Layout fixo</strong>.
              Esse modo mantém a aparência de cada página como imagem.
            </p>
          </section>
        </article>
      </main>
    </>
  );
}
