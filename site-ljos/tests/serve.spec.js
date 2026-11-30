// scripts/serve.mjs, the server every spec reads the site through,
// answers as GitHub Pages does, so a page opened twice in one browser
// costs what it costs a reader of ljos.dev: cached for ten minutes,
// asked again with its validators and answered 304, text gzipped to a
// browser that takes it, and a part of a file when one is asked for.
import { expect, test } from "@playwright/test";

const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");

test("a page is sent as Pages sends it: cached, validated, gzipped when taken, and in parts", async ({ request }) => {
  const first = await request.get(base, { headers: { "accept-encoding": "gzip" } });
  expect(first.status()).toBe(200);
  const sent = first.headers();
  expect(sent["content-encoding"], "gzipped to a browser that takes it").toBe("gzip");
  expect(sent.vary).toBe("Accept-Encoding");
  expect(sent["cache-control"]).toBe("max-age=600");
  expect(sent.etag).toMatch(/^"[0-9a-f]+-[0-9a-f]+-gz"$/);
  expect(Date.parse(sent["last-modified"])).not.toBeNaN();
  const words = await first.text();
  expect(words.toLowerCase()).toContain("<!doctype html>");

  const plain = await request.get(base, { headers: { "accept-encoding": "identity" } });
  expect(plain.headers()["content-encoding"], "as written to one that does not").toBeUndefined();
  expect(await plain.text()).toBe(words);
  expect(plain.headers().etag, "the gzip's tag is not the file's").toBe(sent.etag.replace(/-gz"$/u, '"'));
  const refused = await request.get(base, { headers: { "accept-encoding": "gzip;q=0, identity" } });
  expect(refused.headers()["content-encoding"], "nor to one that refuses it").toBeUndefined();

  const gzip = { "accept-encoding": "gzip" };
  for (const asked of [{ "if-none-match": sent.etag }, { "if-none-match": `"0-0" , W/${sent.etag}` }, { "if-modified-since": sent["last-modified"] }]) {
    const again = await request.get(base, { headers: { ...gzip, ...asked } });
    expect(again.status(), `asked again with ${JSON.stringify(asked)}`).toBe(304);
    expect(again.headers().etag).toBe(sent.etag);
    expect(again.headers().vary, "a 304 says what its 200 would").toBe("Accept-Encoding");
  }
  expect((await request.get(base, { headers: { ...gzip, "if-none-match": '"0-0"' } })).status(), "another version is sent whole").toBe(200);
  expect((await request.get(base, { headers: { "accept-encoding": "identity", "if-none-match": sent.etag } })).status(), "the gzip's tag does not stand for the file as written").toBe(200);

  const part = await request.get(base, { headers: { range: "bytes=0-99" } });
  expect(part.status()).toBe(206);
  expect(part.headers()["content-range"]).toMatch(/^bytes 0-99\/\d+$/);
  expect((await part.body()).length).toBe(100);
});
