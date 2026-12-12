// Parse protoc's text format (the output of `protoc --decode`) for tests.
//
// Handles only what that output holds for GTFS-RT feeds: nested messages,
// and scalars that are bare tokens or quoted strings without escapes.
// Anything else throws, so a test never compares against a misread file.

/**
 * @returns {object} each message as `{field: [value, ...]}`. A value is a
 *   nested message, a string's contents, or a bare token (number or enum
 *   name) as text.
 */
export function parseTextProto(text) {
  const root = {};
  const stack = [root];
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (line === "") continue;
    const top = stack.at(-1);
    let m;
    if (line === "}") {
      if (stack.length === 1) throw new Error(`line ${i + 1}: unmatched }`);
      stack.pop();
    } else if ((m = /^(\w+) \{$/.exec(line))) {
      const child = {};
      (top[m[1]] ??= []).push(child);
      stack.push(child);
    } else if ((m = /^(\w+): (.*)$/.exec(line))) {
      (top[m[1]] ??= []).push(scalar(m[2], i + 1));
    } else {
      throw new Error(`line ${i + 1}: can't read ${JSON.stringify(line)}`);
    }
  }
  if (stack.length !== 1) throw new Error("unclosed message at end of text");
  return root;
}

function scalar(token, lineNo) {
  if (!token.startsWith('"')) {
    if (!/^[\w.+-]+$/.test(token)) throw new Error(`line ${lineNo}: odd token ${token}`);
    return token;
  }
  if (token.length < 2 || !token.endsWith('"') || /[\\"]/.test(token.slice(1, -1))) {
    throw new Error(`line ${lineNo}: unsupported string ${token}`);
  }
  return token.slice(1, -1);
}
