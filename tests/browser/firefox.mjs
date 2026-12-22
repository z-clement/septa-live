// Headless Firefox in a profile of its own, driven over WebDriver BiDi with
// Node's own WebSocket.

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** How long Firefox may take to start, and to answer a command, in ms. */
const START_MS = 60_000;
const COMMAND_MS = 30_000;

/**
 * The profile's preferences. Every address but this machine's goes to the
 * test's server as a proxy, which refuses it, so neither the page nor
 * Firefox itself reaches the network. Firefox's own requests would go
 * around a proxy that refuses them, were they allowed to.
 */
const preferences = (proxyPort) => ({
  "network.proxy.type": 1,
  "network.proxy.allow_bypass": false,
  "network.proxy.http": "127.0.0.1",
  "network.proxy.http_port": proxyPort,
  "network.proxy.ssl": "127.0.0.1",
  "network.proxy.ssl_port": proxyPort,
  "ui.systemUsesDarkTheme": 0,
});

/**
 * Start Firefox: `firefox` on the PATH, or the one the FIREFOX environment
 * variable names. It is closed, and its profile removed, when this process
 * exits, whatever the reason.
 *
 * @param proxyPort the test's server's port.
 * @returns `{send, on}`: `send(method, params)` runs a BiDi command and
 *   resolves to its result; `on(event, listener)` calls `listener` with the
 *   `params` of each `event`.
 */
export async function startFirefox(proxyPort) {
  if (typeof WebSocket === "undefined") {
    throw new Error("this needs Node.js 22 or later, for its WebSocket (Node.js 20 has it with --experimental-websocket)");
  }
  const profile = mkdtempSync(join(tmpdir(), "septa-live-firefox-"));
  const lines = Object.entries(preferences(proxyPort)).map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`);
  writeFileSync(join(profile, "user.js"), lines.join(""));
  const firefox = spawn(process.env.FIREFOX ?? "firefox", ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "0", "about:blank"], {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, HOME: profile },
    // A process group of its own, so closing it reaches every process it starts and no other Firefox.
    detached: true,
  });
  process.once("exit", () => {
    if (firefox.pid !== undefined) killGroup(firefox.pid);
    // Retried, as a process may still be writing to the profile as it dies.
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const connection = await connect(`${await address(firefox)}/session`);
  await connection.send("session.new", { capabilities: {} });
  return connection;
}

/** Kill a process group; one already gone is no error. */
function killGroup(pid) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

/** The BiDi address Firefox prints once it listens; rejects when it doesn't start. */
function address(firefox) {
  return new Promise((resolve, reject) => {
    let log = "";
    const failed = (why) => reject(new Error(`Firefox didn't start: ${why}\n${log}`));
    setTimeout(() => failed(`no address in ${START_MS / 1000} s`), START_MS).unref();
    firefox.once("error", (error) => failed(error.message));
    firefox.once("exit", (code, signal) => failed(`it exited (${code ?? signal})`));
    firefox.stderr.on("data", (data) => {
      log += data;
      const found = /WebDriver BiDi listening on (ws:\/\/\S+)/.exec(log);
      if (found !== null) resolve(found[1]);
    });
  });
}

/** Open a BiDi connection, as startFirefox()'s `{send, on}`. */
async function connect(url) {
  const socket = new WebSocket(url);
  const waiting = new Map();
  const listeners = new Map();
  let lastId = 0;
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error(`no BiDi connection at ${url}`));
  });
  socket.onclose = () => {
    for (const { reject } of waiting.values()) reject(new Error("Firefox closed the connection"));
  };
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === "event") listeners.get(message.method)?.(message.params);
    else if (message.type === "error") waiting.get(message.id)?.reject(new Error(`${message.error}: ${message.message}`));
    else waiting.get(message.id)?.resolve(message.result);
  };

  return {
    async send(method, params) {
      const id = ++lastId;
      let timer;
      try {
        return await new Promise((resolve, reject) => {
          waiting.set(id, { resolve, reject });
          timer = setTimeout(() => reject(new Error(`${method} took over ${COMMAND_MS / 1000} s`)), COMMAND_MS);
          socket.send(JSON.stringify({ id, method, params }));
        });
      } finally {
        clearTimeout(timer);
        waiting.delete(id);
      }
    },
    on(event, listener) {
      listeners.set(event, listener);
    },
  };
}
