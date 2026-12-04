# EpubGo

**Convierte un PDF en un libro electrónico cómodo de leer.** EpubGo convierte PDF a EPUB 3 gratis desde tu navegador. El PDF y el EPUB se quedan en tu dispositivo.

**[Convertir un PDF](https://www.epubgo.com/es)** · [English](../README.md) · [Português (Brasil)](README.pt-BR.md)

[![Interfaz de EpubGo con un área para arrastrar el PDF, opciones de conversión y un panel de descarga del EPUB](epubgo.webp)](https://www.epubgo.com/es)

## Elige cómo quieres leer

| Modo | Cuándo usarlo |
| --- | --- |
| **Texto adaptable** | Para PDF con texto seleccionable. Ajusta el tamaño de letra en tu lector y conserva las ilustraciones rasterizadas, los capítulos y el índice. |
| **Texto adaptable con OCR** | Para PDF escaneados. Reconoce el texto de cada página y conviértelo en texto ajustable. |
| **Diseño fijo** | Para páginas con tablas, diagramas o columnas cuya posición importa. Cada página conserva su aspecto original. |

Selecciona o arrastra un PDF de hasta **25 MiB**, elige el modo y descarga el EPUB. El texto adaptable admite hasta 500 páginas. El OCR y el diseño fijo admiten hasta 100 páginas.

## Guarda EpubGo para tu próximo PDF

Si EpubGo te sirvió, pulsa **Star** en la parte superior del repositorio para volver a encontrarlo fácilmente. ¿Un PDF salió mal después de la conversión? [Abre una incidencia](https://github.com/eulixir/epubgo/issues/new) e indica el modo elegido y qué pasó.

## Ejecuta EpubGo localmente

Con [Bun](https://bun.sh/) 1.4:

```bash
git clone https://github.com/eulixir/epubgo.git
cd epubgo/web
bun install --frozen-lockfile
bun run dev
```

Abre [localhost:3000](http://localhost:3000). Ejecuta `bun test` desde `web/` para probar la aplicación.

[Licencia MIT](../LICENSE)
