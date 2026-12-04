// A plain static server for a built site, for the tests and for a
// person reading it locally: `node scripts/serve.mjs [dir] [port] [base]`.
// The base is where the site stands below the address's root, as
// the build was told (`LJOS_SITE_BASE`, `/` when unset): served
// there and nowhere else, so a page that asks outside it is caught.
//
// Each file is sent as GitHub Pages sends it, the headers a reader's
// browser caches it by included: `max-age=600`, an ETag and the time it
// was written, a 304 to a browser that asks with either, and the text
// kinds gzipped to a browser that takes it. A page opened twice in one
// browser then fetches and compiles what it already has as it would
// from ljos.dev, not every script and font again.
//
// Pages answers over HTTP/2, many requests on one connection, where
// this server's HTTP/1.1 lets a browser have six at a time; a page's
// modules come in another order over each. Given a key and its
// certificate (`LJOS_SERVE_KEY`, `LJOS_SERVE_CERT`, PEM files), the
// server speaks HTTP/2 over TLS, and HTTP/1.1 to a client that asks
// for it, so a spec can time a page over both (tests/arrival.spec.js).
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createSecureServer } from "node:http2";
import { extname, join, normalize, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const dir = resolve(process.argv[2] ?? "dist");
const port = Number(process.argv[3] ?? 4471);
const base = process.argv[4] ?? process.env.LJOS_SITE_BASE ?? "/";
// What Pages gzips: text, not pictures, fonts or recordings, which are
// compressed already.
const COMPRESSED = new Set([".html", ".js", ".css", ".svg", ".json", ".wasm", ".xml", ".txt"]);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".wasm": "application/wasm", ".xml": "application/xml", ".txt": "text/plain", ".webp": "image/webp", ".avif": "image/avif", ".webm": "video/webm", ".mp4": "video/mp4" };

// What a file is sent as, read once while it stays as it was written:
// its bytes, its validators and its gzip, made on first asking.
const sent = new Map();
function sending(file) {
  const { mtimeMs, size } = statSync(file);
  const had = sent.get(file);
  if (had && had.mtimeMs === mtimeMs && had.size === size) return had;
  const body = readFileSync(file);
  const one = { mtimeMs, size, body, etag: `"${Math.floor(mtimeMs).toString(16)}-${size.toString(16)}"`, modified: new Date(Math.floor(mtimeMs / 1000) * 1000).toUTCString(), gzipped: null };
  sent.set(file, one);
  return one;
}
const CACHE = "max-age=600";
// Whether a browser takes gzip: listed (or `*`) with a quality above 0.
function takesGzip(accepted) {
  let gzip = null;
  let any = null;
  for (const part of String(accepted ?? "").split(",")) {
    const [coding, ...params] = part.trim().toLowerCase().split(";");
    const q = params.map((param) => /^\s*q\s*=\s*([\d.]+)\s*$/.exec(param)).find(Boolean);
    const quality = q ? Number(q[1]) : 1;
    if (coding.trim() === "gzip") gzip = quality;
    else if (coding.trim() === "*") any = quality;
  }
  return (gzip ?? any ?? 0) > 0;
}
// The entity tags an If-None-Match lists, weak or strong, or `*`.
const tagsOf = (header) => String(header).match(/\*|(?:W\/)?"[^"]*"/g) ?? [];

const answer = (request, response) => {
  let path = decodeURIComponent(new URL(request.url, "http://site").pathname);
  // The bare project path is sent on to the base, as Pages does.
  if (base !== "/" && path === base.slice(0, -1)) {
    response.writeHead(301, { location: base }).end();
    return;
  }
  if (!path.startsWith(base)) {
    response.writeHead(404).end(`not here: the site stands at ${base}\n`);
    return;
  }
  path = `/${path.slice(base.length)}`;
  if (path.endsWith("/")) path += "index.html";
  const file = normalize(join(dir, path));
  if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) {
    // What Pages does for an address below the site that names no file:
    // the site's own `404.html`, whatever the depth.
    const missing = join(dir, "404.html");
    if (existsSync(missing)) response.writeHead(404, { "content-type": "text/html" }).end(readFileSync(missing));
    else response.writeHead(404).end("not here\n");
    return;
  }
  const type = TYPES[extname(file)] ?? "application/octet-stream";
  const one = sending(file);
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
  const ranged = range && (range[1] !== "" || range[2] !== "");
  // Which of the file's two forms is sent: a part is of the bytes as
  // written. The gzip has a tag of its own, as its bytes are not the
  // file's.
  const zipped = COMPRESSED.has(extname(file)) && !ranged && takesGzip(request.headers["accept-encoding"]);
  const etag = zipped ? `${one.etag.slice(0, -1)}-gz"` : one.etag;
  // A 304 says what its 200 would: the validators, and for a kind sent
  // gzipped, that what is sent depends on Accept-Encoding.
  const kept = { "cache-control": CACHE, etag, "last-modified": one.modified, ...(COMPRESSED.has(extname(file)) ? { vary: "Accept-Encoding" } : {}) };
  // Asked again by a browser that has it: unchanged, as Pages answers.
  // If-None-Match compares tags weakly, so W/ is set aside.
  const match = request.headers["if-none-match"];
  const since = request.headers["if-modified-since"];
  if (match ? tagsOf(match).some((tag) => tag === "*" || tag.replace(/^W\//, "") === etag) : since && Date.parse(since) >= Date.parse(one.modified)) {
    response.writeHead(304, kept).end();
    return;
  }
  // A part of a file, as Pages sends one: what a browser asks of a
  // recording it plays, and Safari plays none it cannot ask a part of.
  if (ranged) {
    const body = one.body;
    const start = range[1] === "" ? Math.max(0, body.length - Number(range[2])) : Number(range[1]);
    const end = range[1] === "" || range[2] === "" ? body.length - 1 : Math.min(Number(range[2]), body.length - 1);
    if (start > end || start >= body.length) {
      response.writeHead(416, { "content-range": `bytes */${body.length}` }).end();
      return;
    }
    response.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${body.length}`, ...kept }).end(body.subarray(start, end + 1));
    return;
  }
  if (zipped) {
    one.gzipped ??= gzipSync(one.body);
    response.writeHead(200, { "content-type": type, "content-encoding": "gzip", ...kept }).end(one.gzipped);
    return;
  }
  response.writeHead(200, { "content-type": type, "accept-ranges": "bytes", ...kept }).end(one.body);
};

const key = process.env.LJOS_SERVE_KEY;
const cert = process.env.LJOS_SERVE_CERT;
const server = key && cert ? createSecureServer({ allowHTTP1: true, key: readFileSync(key), cert: readFileSync(cert) }, answer) : createServer(answer);
const scheme = key && cert ? "https" : "http";
server.listen(port, "127.0.0.1", () => console.log(`site-ljos: ${dir} at ${scheme}://127.0.0.1:${server.address().port}${base}`));
