# EpubGo

**Transforme um PDF em um e-book confortável de ler.** O EpubGo converte PDFs para EPUB 3 de graça, direto no navegador. O PDF e o EPUB ficam no seu dispositivo.

**[Converter um PDF](https://www.epubgo.com/)** · [English](../README.md) · [Español](README.es.md)

[![Interface do EpubGo com área para soltar PDFs, opções de conversão e painel de download do EPUB](epubgo.webp)](https://www.epubgo.com/)

## Escolha como você quer ler

| Modo | Quando usar |
| --- | --- |
| **Texto adaptável** | Para PDFs com texto selecionável. Ajuste o tamanho da fonte no leitor e mantenha ilustrações raster, capítulos e sumário. |
| **Texto adaptável com OCR** | Para PDFs digitalizados. Reconheça o texto de cada página e transforme-o em texto ajustável. |
| **Layout fixo** | Para páginas com tabelas, diagramas ou colunas cuja posição importa. Cada página mantém a aparência original. |

Selecione ou arraste um PDF de até **25 MiB**, escolha o modo e baixe o EPUB. Texto adaptável aceita até 500 páginas. OCR e layout fixo aceitam até 100 páginas.

## Favorite o EpubGo para o próximo PDF

Se o EpubGo ajudou, clique em **Star** no topo do repositório para encontrá-lo de novo. Algum PDF ficou ruim depois da conversão? [Abra uma issue](https://github.com/eulixir/epubgo/issues/new) com o modo escolhido e o que aconteceu.

## Rode localmente

Com o [Bun](https://bun.sh/) 1.4:

```bash
git clone https://github.com/eulixir/epubgo.git
cd epubgo/web
bun install --frozen-lockfile
bun run dev
```

Abra [localhost:3000](http://localhost:3000). Rode `bun test` em `web/` para testar a aplicação.

[Licença MIT](../LICENSE)
