import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { THEMES } from "../../web/lib/theme.js";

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

const manifestLinks = tags("link").filter((l) => l.rel === "manifest");
const manifest = () => JSON.parse(readFileSync(new URL(manifestLinks[0].href, WEB), "utf8"));

test("the page links one manifest, which opens the page itself without the browser's bars", () => {
  assert.equal(manifestLinks.length, 1);
  const { name, short_name, start_url, scope, display } = manifest();
  // Relative, so it works wherever web/ is served from.
  assert.deepEqual({ name, short_name, start_url, scope, display }, {
    name: "Curbside",
    short_name: "Curbside",
    start_url: "./",
    scope: "./",
    display: "standalone",
  });
});

test("the page's title is the manifest's name", () => {
  assert.equal(html.match(/<title>([^<]*)<\/title>/)[1], manifest().name);
});

test("the browser's bars and the splash screen take the map's land colour, light and dark", () => {
  const { background_color, theme_color } = manifest();
  assert.deepEqual({ background_color, theme_color }, { background_color: THEMES.light.land, theme_color: THEMES.light.land });
  assert.deepEqual(
    tags("meta").filter((m) => m.name === "theme-color"),
    [
      { name: "theme-color", content: THEMES.light.land, media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: THEMES.dark.land, media: "(prefers-color-scheme: dark)" },
    ],
  );
});

test("the manifest's icons exist at the sizes it gives, with a maskable one", () => {
  const icons = manifest().icons;
  assert.deepEqual(
    icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`),
    ["192x192 any", "512x512 any", "512x512 maskable"],
  );
  for (const { src, sizes, type } of icons) {
    assert.equal(type, "image/png");
    assert.equal(pngSize(readFileSync(new URL(src, WEB))).join("x"), sizes, src);
  }
});

test("the page links a vector icon and a 180 px home-screen icon for iOS", () => {
  const links = tags("link").filter((l) => /icon/.test(l.rel));
  assert.deepEqual(links, [
    { rel: "icon", href: "icons/icon.svg", type: "image/svg+xml" },
    { rel: "apple-touch-icon", href: "icons/apple-touch-icon.png" },
  ]);
  assert.match(readFileSync(new URL(links[0].href, WEB), "utf8"), /^<svg /);
  assert.deepEqual(pngSize(readFileSync(new URL(links[1].href, WEB))), [180, 180]);
});

test("a shared link's preview has a large picture, at its whole address and the size it says", () => {
  const meta = Object.fromEntries(tags("meta").map((m) => [m.property ?? m.name, m.content]));
  assert.equal(meta["twitter:card"], "summary_large_image");
  const { href, pathname } = new URL(meta["og:image"]);
  assert.equal(href, `${JSON.parse(readFileSync(new URL("../package.json", WEB), "utf8")).homepage}${pathname.slice(1)}`);
  assert.deepEqual(pngSize(readFileSync(new URL(pathname.slice(1), WEB))), [1200, 630]);
  assert.deepEqual([meta["og:image:width"], meta["og:image:height"]], ["1200", "630"]);
});
