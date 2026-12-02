export type BookImage = {
  data: Uint8Array;
  mediaType: "image/jpeg" | "image/png" | "image/gif";
};

export type Chapter = { title: string; blocks: (string | BookImage)[] };

export type TextPage = {
  blocks: Chapter["blocks"];
  bookmarks?: { index: number; title: string }[];
};

export const listItem = /^(?:([0-9]+)[.)]|[•◦▪‣-])\s+/u;

// shortcut: unnumbered headings stay in the body unless the PDF supplies bookmarks.
const chapterTitle =
  /^[ \t]*(?:chapter|cap[ií]tulo|part|parte|section|se[cç][aã]o)[ \t]+(?:[0-9]+|[IVXLCDM]+)(?:[ \t]*(?:[:–—-]|\.(?=[ \t]|$))[^\r\n]{0,120})?[ \t]*$/gimu;

export function stripInvalidXmlText(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, "");
}

function paragraphs(text: string): string[] {
  const result: string[] = [];
  let paragraph = "";

  for (const raw of stripInvalidXmlText(text).split(/\r\n|[\n\r\u0085\u2028\u2029]/u)) {
    const line = raw.trim();
    if (!line || listItem.test(line) || line.startsWith("— ")) {
      if (paragraph) result.push(paragraph);
      paragraph = line;
      continue;
    }

    if (paragraph.endsWith("\u00AD")) {
      paragraph = paragraph.slice(0, -1);
    } else if (paragraph && !(/[\p{L}\p{N}_]-$/u.test(paragraph) && /^[\p{L}\p{N}]/u.test(line))) {
      paragraph += " ";
    }
    paragraph += line;
  }

  if (paragraph) result.push(paragraph);
  return result;
}

export function cleanText(text: string): string {
  return paragraphs(text).join("\n\n");
}

export function splitIntoChapters(pages: TextPage[], defaultTitle: string): Chapter[] {
  let chapter: Chapter = { title: defaultTitle, blocks: [] };
  const chapters = [chapter];
  const hasBookmarks = pages.some((page) => page.bookmarks?.some(({ title }) => cleanText(title)));

  function startChapter(title: string) {
    chapter = { title, blocks: [] };
    chapters.push(chapter);
  }

  function appendText(text: string) {
    for (const paragraph of paragraphs(text)) chapter.blocks.push(paragraph);
  }

  for (const page of pages) {
    if (hasBookmarks) {
      let start = 0;
      let bookmark = "";

      function appendBlocks(end: number) {
        for (let index = start; index < end; index++) {
          let block = page.blocks[index];
          if (typeof block === "string") {
            if (index === start && bookmark) {
              block = block.trimStart();
              const [firstLine] = block.split(/[\r\n]/u, 1);
              if (cleanText(firstLine) === bookmark) block = block.slice(firstLine.length);
            }
            appendText(block);
          } else {
            chapter.blocks.push(block);
          }
        }
      }

      for (const { index, title } of page.bookmarks ?? []) {
        const heading = cleanText(title);
        if (!heading) continue;
        appendBlocks(index);
        startChapter(heading);
        start = index;
        bookmark = heading;
      }
      appendBlocks(page.blocks.length);
      continue;
    }

    for (const block of page.blocks) {
      if (typeof block !== "string") {
        chapter.blocks.push(block);
        continue;
      }

      let start = 0;
      for (const heading of block.matchAll(chapterTitle)) {
        appendText(block.slice(start, heading.index));
        startChapter(cleanText(heading[0]));
        start = heading.index + heading[0].length;
      }
      appendText(block.slice(start));
    }
  }

  if (chapters.length > 1 && !chapters[0].blocks.length) chapters.shift();
  return chapters;
}
