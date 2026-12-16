// The page has no build step to catch a broken import or a missing file: a
// browser finds out only when it loads the page. Most of web/ touches the DOM
// and can't be imported under Node, so its imports are checked as text.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("../../web/", import.meta.url));
const VENDOR = join(WEB, "vendor");

/** Every `.js` module under web/, the vendored files left out. */
function modules(dir = WEB) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return path === VENDOR ? [] : modules(path);
    return entry.name.endsWith(".js") ? [path] : [];
  });
}

/** A module's named imports: `{from, names}`, `names` as the target exports them. */
function importsOf(source) {
  const found = [...source.matchAll(/^import\s*\{([^}]*)\}\s*from\s*"([^"]+)";/gm)];
  return found.map(([, list, from]) => ({
    from,
    names: list.split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter((n) => n !== ""),
  }));
}

/** The names a module exports, by declaration or in an `export { ... }` list. */
function exportsOf(source) {
  const declared = [...source.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([\w$]+)/gm)].map(([, name]) => name);
  const listed = [...source.matchAll(/^export\s*\{([^}]*)\}/gm)].flatMap(([, list]) =>
    list.split(",").map((n) => n.trim().split(/\s+as\s+/).at(-1)).filter((n) => n !== ""),
  );
  return new Set([...declared, ...listed]);
}

test("every module imports only names its target exports", () => {
  const problems = [];
  for (const path of modules()) {
    const source = readFileSync(path, "utf8");
    // Every import in the page is a named one; another form would be missed here.
    assert.doesNotMatch(source, /^import\s+(?!\{)/m, `${relative(WEB, path)} has an import that isn't \`import { ... } from\``);
    for (const { from, names } of importsOf(source)) {
      const target = join(dirname(path), from);
      if (!existsSync(target)) {
        problems.push(`${relative(WEB, path)}: ${from} doesn't exist`);
        continue;
      }
      // MapLibre's build is minified; its exports aren't checked.
      if (target.startsWith(VENDOR)) continue;
      const exported = exportsOf(readFileSync(target, "utf8"));
      for (const name of names) {
        if (!exported.has(name)) problems.push(`${relative(WEB, path)}: ${from} doesn't export ${name}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("every module is imported by the page, from main.js down", () => {
  const seen = new Set();
  const visit = (path) => {
    if (seen.has(path) || path.startsWith(VENDOR)) return;
    seen.add(path);
    for (const { from } of importsOf(readFileSync(path, "utf8"))) visit(join(dirname(path), from));
  };
  visit(join(WEB, "main.js"));
  assert.deepEqual(modules().filter((path) => !seen.has(path)).map((path) => relative(WEB, path)), []);
});

test("every stylesheet, script and icon the page links exists", () => {
  const html = readFileSync(join(WEB, "index.html"), "utf8");
  const linked = [...html.matchAll(/<(?:link|script)\s[^>]*(?:href|src)="([^"]+)"/g)].map(([, url]) => url);
  assert.ok(linked.length > 0);
  assert.deepEqual(linked.filter((url) => !/^https?:/.test(url) && !existsSync(join(WEB, url))), []);
});
