import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const WEB = new URL("../../web/", import.meta.url);
const html = readFileSync(new URL("index.html", WEB), "utf8");

/** The attributes of each `<tag ...>` in the page's head, as objects. */
function tags(name) {
  const head = html.slice(0, html.indexOf("</head>"));
  return [...head.matchAll(new RegExp(`<${name}\\s([^>]*)>`, "g"))].map(([, attrs]) =>
    Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])),
  );
}

/** A PNG's width and height, from its IHDR chunk. */
function pngSize(bytes) {
  assert.equal(bytes.toString("latin1", 1, 4), "PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

test("the page links a vector icon and a 180 px home-screen icon for iOS", () => {
  const links = tags("link").filter((l) => /icon/.test(l.rel));
  assert.deepEqual(links, [
    { rel: "icon", href: "icons/icon.svg", type: "image/svg+xml" },
    { rel: "apple-touch-icon", href: "icons/apple-touch-icon.png" },
  ]);
  assert.match(readFileSync(new URL(links[0].href, WEB), "utf8"), /^<svg /);
  assert.deepEqual(pngSize(readFileSync(new URL(links[1].href, WEB))), [180, 180]);
});
