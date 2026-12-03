import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// packages/core/src/cli/index.mjs
import path3 from "node:path";

// packages/core/src/cli/daemon-client.mjs
import { spawn } from "node:child_process";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";
var stateDir = process.env.TASK_FIRST_STATE_DIR || path.join(
  os.tmpdir(),
  `lingstyle-web-sse-${process.getuid?.() ?? os.userInfo().username}`
);
var stateFile = path.join(stateDir, "daemon.json");
var lock = path.join(stateDir, "start.lock");
var pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function readOrigin() {
  try {
    const state = JSON.parse(await readFile(stateFile, "utf8"));
    return /^http:\/\/127\.0\.0\.1:\d+$/.test(state.origin) ? state.origin : null;
  } catch {
    return null;
  }
}
async function discover() {
  try {
    const state = JSON.parse(await readFile(stateFile, "utf8"));
    if (state.version !== 5 || !/^http:\/\/127\.0\.0\.1:\d+$/.test(state.origin) || !/^[0-9a-f]{64}$/.test(state.secret))
      return null;
    const result = await fetch(`${state.origin}/health`, {
      headers: { authorization: `Bearer ${state.secret}` },
      signal: AbortSignal.timeout(1e3)
    });
    const health = await result.json();
    return result.ok && health.name === "task-first-daemon" && health.version === 5 ? state : null;
  } catch {
    return null;
  }
}
async function ensureDaemon() {
  await mkdir(stateDir, { recursive: true, mode: 448 });
  const existing = await discover();
  if (existing)
    return existing;
  const deadline = Date.now() + 15e3;
  while (Date.now() < deadline) {
    try {
      await mkdir(lock, { mode: 448 });
      try {
        const running = await discover();
        if (running)
          return running;
        const child = spawn(
          process.execPath,
          [fileURLToPath(new URL("./daemon.mjs", import.meta.url))],
          {
            detached: true,
            stdio: ["ignore", "ignore", "pipe"],
            env: process.env
          }
        );
        let startupError = "";
        let exited = false;
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => {
          startupError = (startupError + chunk).slice(-4e3);
        });
        child.on("error", (error) => {
          startupError = error.message;
          exited = true;
        });
        child.on("exit", () => {
          exited = true;
        });
        child.unref();
        for (let i = 0; i < 100; i++) {
          await pause(100);
          const started = await discover();
          if (started) {
            child.stderr.destroy();
            return started;
          }
          if (exited)
            break;
        }
        child.stderr.destroy();
        const detail = startupError.match(/^Error(?: \[[^\]]+\])?: .+$/m)?.[0] || startupError.trim();
        throw Error(
          `Task First daemon failed to start${detail ? `: ${detail}` : ": no response before timeout"}`
        );
      } finally {
        await rm(lock, { recursive: true, force: true });
      }
    } catch (error) {
      if (error.code !== "EEXIST")
        throw error;
      const running = await discover();
      if (running)
        return running;
      try {
        if (Date.now() - (await stat(lock)).mtimeMs > 3e4)
          await rm(lock, { recursive: true, force: true });
      } catch (e) {
        if (e.code !== "ENOENT")
          throw e;
      }
      await pause(100);
    }
  }
  throw Error("Timed out waiting for Task First daemon");
}
async function post(state, route, body) {
  const result = await fetch(`${state.origin}${route}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${state.secret}`,
      "content-type": "application/json"
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5e3)
  });
  const data = await result.json();
  if (!result.ok)
    throw Error(data.error || "\u672C\u5730\u670D\u52A1\u62D2\u7EDD\u8BF7\u6C42");
  if (typeof data.canvasUrl !== "string" || !data.canvasUrl.startsWith(`${state.origin}/canvas?session=`)) {
    throw Error(
      "Daemon returned an incompatible canvas address. Stop the existing Task First daemon and retry."
    );
  }
  return data;
}
function requestCanvas(state, { session, repos }) {
  return post(state, "/canvas-data", { session: session || void 0, repos });
}
function requestReconfig(state, id, repos) {
  return post(state, `/session/${id}/reconfig`, { repos });
}

// packages/core/src/daemon/session.mjs
import { mkdir as mkdir2, readFile as readFile2, readdir, rename, rm as rm2, writeFile } from "node:fs/promises";
import path2 from "node:path";
var STALE_MS = 7 * 24 * 60 * 60 * 1e3;
var sessionsDir = (stateDir2) => path2.join(stateDir2, "sessions");
var sessionFile = (stateDir2, id) => path2.join(sessionsDir(stateDir2), `${id}.json`);
var missing = () => Error("\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u6267\u884C open");
var isValidSessionId = (id) => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);
async function readSession(stateDir2, id) {
  if (!isValidSessionId(id))
    throw missing();
  try {
    return JSON.parse(await readFile2(sessionFile(stateDir2, id), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT")
      throw missing();
    throw error;
  }
}
async function sessionExists(stateDir2, id) {
  if (!isValidSessionId(id))
    return false;
  try {
    await readSession(stateDir2, id);
    return true;
  } catch {
    return false;
  }
}
async function listSessions(stateDir2) {
  let names = [];
  try {
    names = await readdir(sessionsDir(stateDir2));
  } catch (error) {
    if (error.code !== "ENOENT")
      throw error;
  }
  const docs = [];
  for (const name of names) {
    const id = name.replace(/\.json$/, "");
    if (!isValidSessionId(id))
      continue;
    try {
      docs.push(await readSession(stateDir2, id));
    } catch {
    }
  }
  return docs.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
function formatTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()))
    return "-";
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function formatSession(doc, canvasUrl) {
  const updated = formatTime(doc.updatedAt);
  const lines = [
    `session: ${doc.id}`,
    `canvas:  ${canvasUrl}`,
    `updated: ${updated}`,
    "repos:"
  ];
  for (const repo of doc.repos) {
    const branch = repo.branch ? `(${repo.branch})` : "(\u65E0\u5206\u652F)";
    lines.push(`  - ${repo.projectDir} ${branch} -> ${repo.taskPath}`);
  }
  return lines.join("\n");
}

// packages/core/src/cli/index.mjs
var help = `Usage:
  node cli.mjs session create [--session <id>] --project <absolute-directory> [--branch <name>] [--task <relative-file>] [--project ...]
  node cli.mjs session reconfig --session <id> --project <absolute-directory> [--branch <name>] [--task <relative-file>] [--project ...]
  node cli.mjs session get <id>
  node cli.mjs session list

create \u521B\u5EFA\u4F1A\u8BDD\u6216\u590D\u7528\u5DF2\u6709\u4F1A\u8BDD\uFF0Creconfig \u6574\u4F53\u66FF\u6362\u4F1A\u8BDD\u914D\u7F6E\uFF0Cget \u4E0E list \u67E5\u8BE2\u672C\u673A\u4F1A\u8BDD\u3002
--branch \u5FC5\u586B\uFF0C\u6CA1\u6709\u5206\u652F\u7684\u4ED3\u5E93\u4F20\u7A7A\u5B57\u7B26\u4E32\u3002`;
function parseFlags(input) {
  const args2 = [...input];
  const repos = [];
  let session;
  while (args2.length) {
    const flag = args2.shift();
    if (flag === "--session") {
      const value = args2.shift();
      if (!value || value.startsWith("--"))
        throw new Error("Missing value for --session");
      session = value;
    } else if (flag === "--project") {
      const value = args2.shift();
      if (!value || value.startsWith("--"))
        throw new Error("Missing value for --project");
      if (!path3.isAbsolute(value))
        throw new Error("--project must be absolute");
      repos.push({ projectDir: value });
    } else if (flag === "--branch" || flag === "--task") {
      const value = args2.shift();
      if (value === void 0 || value.startsWith("--"))
        throw new Error(`Missing value for ${flag}`);
      if (!repos.length)
        throw new Error(`${flag} \u5FC5\u987B\u8DDF\u5728 --project \u4E4B\u540E`);
      const repo = repos[repos.length - 1];
      if (flag === "--branch")
        repo.branch = value;
      else if (path3.isAbsolute(value))
        throw new Error("--task must be project-relative");
      else
        repo.taskPath = value;
    } else {
      throw new Error(`Unknown option: ${flag}`);
    }
  }
  if (!repos.length)
    throw new Error(help);
  return { session, repos };
}
var canvasUrlOf = (origin, id) => origin ? `${origin}/canvas?session=${id}` : "(\u672C\u5730\u670D\u52A1\u672A\u8FD0\u884C)";
async function currentOrigin() {
  const known = await readOrigin();
  if (known)
    return known;
  try {
    return (await ensureDaemon()).origin;
  } catch {
    return null;
  }
}
var args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(help);
  process.exit(0);
}
try {
  if (args.shift() !== "session")
    throw new Error(help);
  const action = args.shift();
  if (action === "create") {
    const { session, repos } = parseFlags(args);
    const state = await ensureDaemon();
    const data = session && await sessionExists(stateDir, session) ? await readSession(stateDir, session) : await requestCanvas(state, { session, repos });
    console.log(
      formatSession(data, data.canvasUrl || canvasUrlOf(state.origin, data.id))
    );
  } else if (action === "reconfig") {
    const { session, repos } = parseFlags(args);
    if (!isValidSessionId(session))
      throw new Error("reconfig \u9700\u8981\u6709\u6548\u7684 --session <id>");
    const state = await ensureDaemon();
    const data = await requestReconfig(state, session, repos);
    console.log(formatSession(data, data.canvasUrl));
  } else if (action === "get") {
    const id = args.shift();
    const doc = await readSession(stateDir, id);
    console.log(formatSession(doc, canvasUrlOf(await currentOrigin(), doc.id)));
  } else if (action === "list") {
    const origin = await currentOrigin();
    const docs = await listSessions(stateDir);
    if (!docs.length)
      console.log("(\u65E0\u4F1A\u8BDD)");
    for (const doc of docs) {
      console.log(
        `${doc.id}  repos=${doc.repos.length}  updated=${formatTime(doc.updatedAt)}  ${canvasUrlOf(origin, doc.id)}`
      );
    }
  } else {
    throw new Error(help);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
