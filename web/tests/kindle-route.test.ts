import assert from "node:assert/strict";
import { test } from "node:test";
import { GET, POST } from "../app/api/kindle/route";

test("Kindle transfers require local USB mode, a same-origin request, and an EPUB", async () => {
  const saved = process.env.PDF2EPUB_KINDLE_USB;
  const origin = "http://127.0.0.1:3191";
  const url = origin + "/api/kindle";
  const local = { host: "127.0.0.1:3191", origin };

  try {
    delete process.env.PDF2EPUB_KINDLE_USB;
    assert.deepEqual(await GET(new Request(url, { headers: local })).json(), { enabled: false });
    const disabled = await POST(new Request(url, { method: "POST", headers: local }));
    assert.equal(disabled.status, 404);
    assert.deepEqual(await disabled.json(), { error: "disabled" });

    process.env.PDF2EPUB_KINDLE_USB = "1";
    assert.deepEqual(await GET(new Request(url, { headers: local })).json(), { enabled: true });

    const foreignHost = await POST(new Request(url, {
      method: "POST", headers: { host: "studio.example", origin: "https://studio.example" },
    }));
    assert.equal(foreignHost.status, 404);

    const foreignOrigin = await POST(new Request(url, {
      method: "POST", headers: { ...local, origin: "https://studio.example" },
    }));
    assert.equal(foreignOrigin.status, 403);

    const badBook = await POST(new Request(url, {
      method: "POST", body: "not an EPUB", headers: { ...local, "content-type": "application/epub+zip" },
    }));
    assert.equal(badBook.status, 400);
    assert.deepEqual(await badBook.json(), { error: "invalidBook" });

    const oversized = await POST(new Request(url, {
      method: "POST", body: "book", headers: {
        ...local, "content-type": "application/epub+zip", "content-length": String(201 * 1024 ** 2),
      },
    }));
    assert.equal(oversized.status, 413);
    assert.deepEqual(await oversized.json(), { error: "tooLarge" });
  } finally {
    if (saved === undefined) delete process.env.PDF2EPUB_KINDLE_USB;
    else process.env.PDF2EPUB_KINDLE_USB = saved;
  }
});
