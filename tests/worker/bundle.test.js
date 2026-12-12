import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

import { BundleError, bundle } from "../../worker/bundle.js";
import { FEEDS } from "../../worker/feeds.js";

const ROOT = new URL("../../", import.meta.url).pathname;
const readRepo = (path) => readFile(join(ROOT, path), "utf8");

test("the real Worker bundles into one script that answers requests", async (t) => {
  const merged = await bundle("worker/index.js", readRepo);
  assert.deepEqual(
    [...merged.matchAll(/^\/\/ --- (.*) ---$/gm)].map((m) => m[1]),
    ["worker/api.js", "worker/gtfsrt.js", "worker/feeds.js", "worker/index.js"],
  );
  assert.doesNotMatch(merged, /^import /m);
  assert.deepEqual(merged.match(/^export .*$/gm), ["export default {"]);

  const dir = await mkdtemp(join(tmpdir(), "septa-live-bundle-"));
  t.after(() => rm(dir, { recursive: true }));
  const file = join(dir, "worker.js");
  await writeFile(file, merged);
  const { default: worker } = await import(pathToFileURL(file).href);

  const vehicles = await readFile(new URL("../fixtures/vehicle-positions/20261212T213011Z.pb", import.meta.url));
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, FEEDS.vehicles.url);
    return new Response(vehicles);
  });
  const response = await worker.fetch(new Request("https://live-api.example/bus/vehicles"), {}, { waitUntil() {} });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.feed_timestamp, 1797111000);
  assert.equal(body.vehicles.length, 906);
});

/** A read function over in-memory modules. */
const modules = (files) => async (path) => {
  if (!(path in files)) throw new Error(`no module ${path}`);
  return files[path];
};

test("a module imported twice is included once, before its importers", async () => {
  const merged = await bundle(
    "w/index.js",
    modules({
      "w/index.js": 'import { a } from "./a.js";\nimport { b } from "./b.js";\nexport default { a, b };\n',
      "w/a.js": 'import { base } from "./base.js";\nexport const a = base + 1;\n',
      "w/b.js": 'import { base } from "./base.js";\nexport function b() {\n  return base + 2;\n}\n',
      "w/base.js": "export const base = 40;\n",
    }),
  );
  assert.equal(
    merged,
    [
      "// --- w/base.js ---\n\nconst base = 40;\n",
      "// --- w/a.js ---\n\nconst a = base + 1;\n",
      "// --- w/b.js ---\n\nfunction b() {\n  return base + 2;\n}\n",
      "// --- w/index.js ---\n\nexport default { a, b };\n",
    ].join("\n"),
  );
});

async function refuses(files, message) {
  await assert.rejects(bundle("w/index.js", modules(files)), (err) => {
    assert.ok(err instanceof BundleError);
    assert.equal(err.message, message);
    return true;
  });
}

test("modules that can't be merged safely are refused", async () => {
  const lib = { "w/lib.js": "export const x = 1;\nfunction helper() {}\n" };
  await refuses(
    { ...lib, "w/index.js": 'import { x } from "./lib.js";\nfunction helper() {}\nexport default {};\n' },
    "helper is declared in both w/lib.js and w/index.js",
  );
  await refuses(
    { ...lib, "w/index.js": 'import { x as y } from "./lib.js";\nexport default {};\n' },
    'w/index.js: can\'t bundle the import "x as y"',
  );
  await refuses(
    { ...lib, "w/index.js": 'import { helper } from "./lib.js";\nexport default {};\n' },
    "w/index.js: ./lib.js doesn't export helper",
  );
  await refuses(
    { "w/index.js": 'import { readFile } from "node:fs";\nexport default {};\n' },
    "w/index.js: can't bundle node:fs",
  );
  await refuses(
    { ...lib, "w/index.js": 'import lib from "./lib.js";\nexport default {};\n' },
    "w/index.js: only \"import { a, b } from './x.js'\" is supported",
  );
  await refuses(
    { "w/lib.js": "export default 1;\n", "w/index.js": 'import { } from "./lib.js";\nexport default {};\n' },
    "w/lib.js: export default outside the entry",
  );
  await refuses(
    {
      "w/index.js": 'import { a } from "./a.js";\nexport default {};\n',
      "w/a.js": 'import { b } from "./b.js";\nexport const a = 1;\n',
      "w/b.js": 'import { a } from "./a.js";\nexport const b = 2;\n',
    },
    "import cycle through w/a.js",
  );
});
