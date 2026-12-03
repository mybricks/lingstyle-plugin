import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// packages/core/src/daemon/index.mjs
import { createServer } from "node:http";
import { randomBytes as randomBytes2, timingSafeEqual, createHash } from "node:crypto";
import { mkdir as mkdir2, writeFile as writeFile3, rename as rename2, unlink, readFile as readFile3, stat as stat2 } from "node:fs/promises";
import path4 from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

// packages/core/src/daemon/data.mjs
import { readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
function normalizeBranch(value) {
  return String(value ?? "").replace(/[^a-zA-Z0-9]/g, "_");
}
function resolveTaskPath(projectDir, branch) {
  if (typeof projectDir !== "string" || !path.isAbsolute(projectDir)) {
    throw Error("projectDir must be absolute");
  }
  const scoped = normalizeBranch(branch);
  return path.posix.join(".lingchuang", ...scoped ? [scoped] : [], "tasks/TASKS.md");
}
async function resolveFile(root, rel) {
  if (!path.isAbsolute(root) || !rel || path.isAbsolute(rel))
    throw Error("projectDir must be absolute and path must be relative");
  const base = await realpath(root);
  const target = path.resolve(base, rel);
  if (!target.startsWith(base + path.sep))
    throw Error("Path is outside project");
  let probe = target;
  while (true) {
    try {
      const resolved = await realpath(probe);
      if (resolved !== base && !resolved.startsWith(base + path.sep))
        throw Error("Symlink escapes project");
      break;
    } catch (e) {
      if (e.code === "ENOENT") {
        const parent = path.dirname(probe);
        if (parent === probe)
          throw e;
        probe = parent;
        continue;
      }
      throw e;
    }
  }
  return target;
}
async function read(root, rel) {
  return readFile(await resolveFile(root, rel), "utf8");
}
async function getTaskData(a) {
  const taskPath = a.taskPath || resolveTaskPath(a.projectDir, a.branch);
  const overviewPath = path.join(path.dirname(taskPath), "overview.yaml");
  const optional = async (p) => {
    try {
      return await read(a.projectDir, p);
    } catch (e) {
      if (e.code === "ENOENT")
        return null;
      throw e;
    }
  };
  const overview = await optional(overviewPath);
  const overviewDoc = null, overviewError = null;
  const data = {
    projectDir: a.projectDir,
    taskPath,
    overviewPath,
    tasks: await optional(taskPath),
    overview,
    overviewDoc,
    overviewError
  };
  return data;
}
var updates = /* @__PURE__ */ new Map();
var statusLine = /^(\s*-\s*(?:\*{1,2})?\s*状态\s*(?:\*{1,2})?\s*[：:]\s*)([^\r\n]+)(\r?)$/m;
var updatedAtLine = /^(\s*-\s*(?:\*{1,2})?\s*更新时间\s*(?:\*{1,2})?\s*[：:]\s*)([^\r\n]+)(\r?)$/m;
async function getMultiRepoData(items) {
  if (!Array.isArray(items) || !items.length || items.some((item) => !item || typeof item.projectDir !== "string" || !path.isAbsolute(item.projectDir))) {
    throw Error("projectDirs must be a non-empty array of absolute paths");
  }
  const repos = await Promise.all(items.map(async ({ projectDir, taskPath }) => {
    try {
      return await getTaskData({ projectDir, taskPath });
    } catch (e) {
      return { projectDir, taskPath: null, overviewPath: null, tasks: null, overview: null, overviewDoc: null, overviewError: e.message };
    }
  }));
  return { repos };
}
async function updateTaskStatuses(project, input) {
  if (typeof input.expectedContent !== "string" || !Array.isArray(input.transitions) || !input.transitions.length || input.transitions.length > 1e3 || input.transitions.some((item) => !item || typeof item.taskId !== "string" || !/^T-\d+$/.test(item.taskId) || !["\u5DF2\u5B8C\u6210", "\u5F85\u4EA4\u63A5"].includes(item.status)) || new Set(input.transitions.map((item) => item.taskId)).size !== input.transitions.length) {
    throw Error("\u4EFB\u52A1\u72B6\u6001\u66F4\u65B0\u53C2\u6570\u65E0\u6548");
  }
  const taskPath = project.taskPath || resolveTaskPath(project.projectDir, project.branch);
  const file = await resolveFile(project.projectDir, taskPath);
  const previous = updates.get(file) || Promise.resolve();
  const operation = previous.catch(() => {
  }).then(async () => {
    const content = await readFile(file, "utf8");
    if (content !== input.expectedContent)
      throw Error("\u4EFB\u52A1\u6587\u6863\u5DF2\u66F4\u65B0\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u8BD5");
    const sections = content.split(/(?=^##\s)/m);
    const now = /* @__PURE__ */ new Date();
    const pad = (value) => String(value).padStart(2, "0");
    const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    for (const { taskId, status } of input.transitions) {
      const matches = sections.map((section2, index2) => ({ section: section2, index: index2 })).filter(({ section: section2 }) => section2.match(/^##\s+(T-\d+)\b/)?.[1] === taskId);
      if (matches.length !== 1)
        throw Error("\u4EFB\u52A1\u4E0D\u5B58\u5728\u6216 ID \u91CD\u590D\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u8BD5");
      const { section, index } = matches[0];
      const current = section.match(statusLine)?.[2].replace(/[*_`]/g, "").trim();
      const handover = /^\s*-\s*(?:\*{1,2})?\s*交接给\s*(?:\*{1,2})?\s*[：:]\s*\S/m.test(section);
      if (!["\u5F85\u9A8C\u8BC1", "\u5F85\u9A8C\u6536"].includes(current) || status !== (handover ? "\u5F85\u4EA4\u63A5" : "\u5DF2\u5B8C\u6210")) {
        throw Error("\u5F53\u524D\u4EFB\u52A1\u4E0D\u652F\u6301\u8BE5\u72B6\u6001\u53D8\u66F4\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u8BD5");
      }
      let updated = section.replace(statusLine, (_, prefix, _value, ending) => `${prefix}${status}${ending}`);
      if (updatedAtLine.test(updated)) {
        updated = updated.replace(updatedAtLine, (_, prefix, _value, ending) => `${prefix}${timestamp}${ending}`);
      } else {
        const newline = updated.includes("\r\n") ? "\r\n" : "\n";
        const lines = updated.split(newline);
        lines.splice(1, 0, `- **\u66F4\u65B0\u65F6\u95F4**\uFF1A${timestamp}`);
        updated = lines.join(newline);
      }
      sections[index] = updated;
    }
    if (await readFile(file, "utf8") !== content)
      throw Error("\u4EFB\u52A1\u6587\u6863\u5DF2\u66F4\u65B0\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u8BD5");
    await writeFile(file, sections.join(""), "utf8");
    return getTaskData({ ...project, taskPath });
  });
  updates.set(file, operation);
  try {
    return await operation;
  } finally {
    if (updates.get(file) === operation)
      updates.delete(file);
  }
}

// packages/core/src/daemon/watch.mjs
import { watch } from "node:fs";
import { realpath as realpath2, stat } from "node:fs/promises";
import path2 from "node:path";
var DEBOUNCE_MS = 80;
async function watchProjects(projects, onChange, onError) {
  const targets = [];
  for (const { projectDir, taskPath } of projects) {
    const root = await realpath2(projectDir);
    const task = await resolveFile(root, taskPath);
    const overview = await resolveFile(root, path2.join(path2.dirname(taskPath), "overview.yaml"));
    targets.push({ root, files: [task, overview] });
  }
  let closed = false;
  let timer;
  let running = null;
  const watchers = /* @__PURE__ */ new Map();
  const dirNames = /* @__PURE__ */ new Map();
  function plannedDirs() {
    const dirs = /* @__PURE__ */ new Map();
    for (const { root, files } of targets)
      for (const file of files) {
        let dir = root;
        const components = path2.relative(root, file).split(path2.sep);
        for (const component of components) {
          if (!dirs.has(dir))
            dirs.set(dir, { names: /* @__PURE__ */ new Set(), roots: /* @__PURE__ */ new Set() });
          dirs.get(dir).names.add(component);
          dirs.get(dir).roots.add(root);
          dir = path2.join(dir, component);
        }
      }
    return dirs;
  }
  async function arm() {
    const dirs = plannedDirs();
    for (const [dir, { names }] of dirs)
      dirNames.set(dir, names);
    for (const [dir, roots] of [...dirs].map(([dir2, value]) => [dir2, value.roots])) {
      if (closed)
        return;
      if (watchers.has(dir))
        continue;
      try {
        const resolved = await realpath2(dir);
        if (![...roots].some((root) => resolved === root || resolved.startsWith(root + path2.sep))) {
          throw Error("\u76D1\u542C\u8DEF\u5F84\u8D85\u51FA\u9879\u76EE\u8303\u56F4");
        }
      } catch (error) {
        if (error.code === "ENOENT" || error.code === "ENOTDIR")
          continue;
        throw error;
      }
      if (closed)
        return;
      const watcher = watch(dir, (_event, name) => {
        if (name && !dirNames.get(dir)?.has(name.toString()))
          return;
        schedule();
      });
      watcher.on("error", onError);
      watchers.set(dir, watcher);
    }
    for (const [dir, watcher] of watchers) {
      try {
        await stat(dir);
      } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR")
          continue;
        watcher.close();
        watchers.delete(dir);
      }
    }
  }
  function schedule() {
    if (closed)
      return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), DEBOUNCE_MS);
  }
  async function flush() {
    if (closed)
      return;
    if (running)
      await running.catch(() => {
      });
    if (closed)
      return;
    running = arm();
    try {
      await running;
    } catch (error) {
      onError(error);
      return;
    } finally {
      running = null;
    }
    if (!closed)
      onChange();
  }
  try {
    await arm();
  } catch (error) {
    for (const watcher of watchers.values())
      watcher.close();
    throw error;
  }
  timer = setTimeout(() => void flush(), 200);
  return () => {
    closed = true;
    clearTimeout(timer);
    for (const watcher of watchers.values())
      watcher.close();
    watchers.clear();
  };
}

// packages/core/src/daemon/session.mjs
import { mkdir, readFile as readFile2, readdir, rename, rm, writeFile as writeFile2 } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path3 from "node:path";
var STALE_MS = 7 * 24 * 60 * 60 * 1e3;
var MAX_REPOS = 32;
var sessionsDir = (stateDir2) => path3.join(stateDir2, "sessions");
var sessionFile = (stateDir2, id) => path3.join(sessionsDir(stateDir2), `${id}.json`);
var missing = () => Error("\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u6267\u884C open");
var isValidSessionId = (id) => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);
function newSessionId() {
  return randomBytes(16).toString("hex");
}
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
async function writeSession(stateDir2, id, repos) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let createdAt = now;
  try {
    createdAt = (await readSession(stateDir2, id)).createdAt;
  } catch {
  }
  const doc = { version: 1, id, createdAt, updatedAt: now, repos };
  await mkdir(sessionsDir(stateDir2), { recursive: true, mode: 448 });
  const temp2 = `${sessionFile(stateDir2, id)}.${process.pid}`;
  await writeFile2(temp2, JSON.stringify(doc, null, 2), { mode: 384 });
  await rename(temp2, sessionFile(stateDir2, id));
  return doc;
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
async function pruneSessions(stateDir2, now = Date.now()) {
  for (const doc of await listSessions(stateDir2)) {
    if (now - Date.parse(doc.updatedAt) > STALE_MS) {
      await rm(sessionFile(stateDir2, doc.id), { force: true });
    }
  }
}
function normalizeRepos(input) {
  if (!Array.isArray(input) || !input.length || input.length > MAX_REPOS) {
    throw Error(`\u4F1A\u8BDD\u914D\u7F6E\u9700\u8981 1 \u5230 ${MAX_REPOS} \u4E2A\u4ED3\u5E93`);
  }
  const seen = /* @__PURE__ */ new Set();
  return input.map((repo) => {
    if (!repo || typeof repo !== "object")
      throw Error("\u4ED3\u5E93\u914D\u7F6E\u65E0\u6548");
    const { projectDir, branch, taskPath } = repo;
    if (typeof projectDir !== "string" || !path3.isAbsolute(projectDir)) {
      throw Error("\u4ED3\u5E93\u8DEF\u5F84\u5FC5\u987B\u662F\u7EDD\u5BF9\u8DEF\u5F84");
    }
    if (seen.has(projectDir))
      throw Error("\u4ED3\u5E93\u8DEF\u5F84\u91CD\u590D");
    seen.add(projectDir);
    if (branch != null && typeof branch !== "string")
      throw Error("\u5206\u652F\u540D\u65E0\u6548");
    if (taskPath != null && (typeof taskPath !== "string" || !taskPath || path3.isAbsolute(taskPath))) {
      throw Error("\u4EFB\u52A1\u6587\u6863\u8DEF\u5F84\u5FC5\u987B\u662F\u9879\u76EE\u5185\u76F8\u5BF9\u8DEF\u5F84");
    }
    return {
      projectDir,
      branch: typeof branch === "string" ? branch : null,
      taskPath: taskPath ? taskPath : null
    };
  });
}
async function resolveRepos(repos) {
  return Promise.all(
    repos.map(async (repo) => ({
      ...repo,
      taskPath: repo.taskPath || await resolveTaskPath(repo.projectDir, repo.branch ?? void 0)
    }))
  );
}

// packages/core/src/daemon/index.mjs
var stateDir = process.env.TASK_FIRST_STATE_DIR || path4.join(
  os.tmpdir(),
  `lingstyle-web-sse-${process.getuid?.() ?? os.userInfo().username}`
);
var stateFile = path4.join(stateDir, "daemon.json");
var secret = randomBytes2(32).toString("hex");
var port = process.env.TASK_FIRST_DEV === "1" ? 0 : 49152 + createHash("sha256").update(path4.resolve(stateDir)).digest().readUInt16BE(0) % 16384;
var canvasFile = fileURLToPath(new URL("./widget.html", import.meta.url));
var listeners = /* @__PURE__ */ new Set();
var idleMs = Number(process.env.TASK_FIRST_IDLE_MS) || 24 * 60 * 60 * 1e3;
var lastActivity = Date.now();
var idleTimer = null;
var canvasCache = null;
async function readCanvasHtml() {
  const info = await stat2(canvasFile);
  if (!canvasCache || canvasCache.mtimeMs !== info.mtimeMs || canvasCache.size !== info.size) {
    canvasCache = { mtimeMs: info.mtimeMs, size: info.size, html: await readFile3(canvasFile) };
  }
  return canvasCache.html;
}
var safeEqual = (a, b) => typeof a === "string" && /^[0-9a-f]{64}$/.test(a) && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
var canvasAddress = (id) => `http://127.0.0.1:${server.address().port}/canvas?session=${id}`;
async function readJson(req, limit) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit)
      throw Error("\u8BF7\u6C42\u8FC7\u5927");
  }
  return JSON.parse(body);
}
await pruneSessions(stateDir);
var server = createServer(async (req, res) => {
  lastActivity = Date.now();
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method === "GET" && (req.url === "/canvas" || req.url?.startsWith("/canvas?"))) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"
    );
    try {
      res.end(await readCanvasHtml());
    } catch (error) {
      res.writeHead(500).end(JSON.stringify({ error: error.message }));
    }
    return;
  }
  const requestUrl = new URL(req.url, `http://127.0.0.1:${server.address().port}`);
  if (req.method === "GET" && requestUrl.pathname === "/events") {
    if (req.headers.origin && req.headers.origin !== requestUrl.origin || req.headers["sec-fetch-site"] === "cross-site") {
      res.writeHead(403).end();
      return;
    }
    const sessionId = requestUrl.searchParams.get("session");
    let stopWatching = () => {
    };
    let closed = false;
    res.on("close", () => {
      closed = true;
      stopWatching();
      listeners.delete(res);
    });
    try {
      if (sessionId) {
        const doc = await readSession(stateDir, sessionId);
        const repos = await resolveRepos(doc.repos);
        stopWatching = await watchProjects(
          repos.map((repo) => ({ projectDir: repo.projectDir, taskPath: repo.taskPath })),
          () => {
            if (!closed)
              res.write("event: refresh\ndata: {}\n\n");
          },
          () => {
            if (!closed)
              res.end();
          }
        );
      }
    } catch (error) {
      if (!closed)
        res.writeHead(400).end(JSON.stringify({ error: error.message }));
      return;
    }
    if (closed) {
      stopWatching();
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Connection": "keep-alive",
      "Cache-Control": "no-cache"
    });
    res.write(": connected\n\n");
    listeners.add(res);
    return;
  }
  if (requestUrl.pathname === "/api/tasks" && (req.method === "GET" || req.method === "POST")) {
    if (req.headers.origin && req.headers.origin !== requestUrl.origin) {
      res.writeHead(403).end(JSON.stringify({ error: "\u8BF7\u6C42\u6765\u6E90\u65E0\u6548" }));
      return;
    }
    if (req.method === "POST" && (req.headers["x-task-canvas"] !== "1" || !req.headers["content-type"]?.startsWith("application/json"))) {
      res.writeHead(403).end(JSON.stringify({ error: "\u4EFB\u52A1\u66F4\u65B0\u8BF7\u6C42\u65E0\u6548" }));
      return;
    }
    try {
      const sessionId = requestUrl.searchParams.get("session");
      if (!sessionId)
        throw Error("\u7F3A\u5C11\u4F1A\u8BDD\uFF0C\u8BF7\u91CD\u65B0\u6267\u884C open");
      const doc = await readSession(stateDir, sessionId);
      const pairs = await resolveRepos(doc.repos);
      if (!pairs.length)
        throw Error("\u4F1A\u8BDD\u6CA1\u6709\u4ED3\u5E93\u914D\u7F6E");
      if (req.method === "GET") {
        res.end(JSON.stringify(await getMultiRepoData(pairs)));
      } else {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2 * 1024 * 1024)
            throw Error("\u8BF7\u6C42\u8FC7\u5927");
        }
        const input = JSON.parse(body);
        const target = pairs.find((pair) => pair.projectDir === input.projectDir) ?? pairs[0];
        res.end(JSON.stringify(await updateTaskStatuses({ ...target, taskPath: input.taskPath || target.taskPath }, input)));
      }
    } catch (error) {
      res.writeHead(req.method === "GET" ? 400 : 409).end(JSON.stringify({ error: error.message }));
    }
    return;
  }
  const authorization = req.headers.authorization?.replace(/^Bearer /, "");
  if (!safeEqual(authorization, secret)) {
    res.writeHead(404).end();
    return;
  }
  if (req.method === "GET" && req.url === "/health") {
    res.end(JSON.stringify({ name: "task-first-daemon", version: 5 }));
    return;
  }
  if (req.method === "POST" && req.url === "/canvas-data") {
    try {
      const input = await readJson(req, 16384);
      const requested = isValidSessionId(input.session) ? input.session : null;
      let doc;
      if (requested && await sessionExists(stateDir, requested)) {
        doc = await readSession(stateDir, requested);
      } else {
        const repos = await resolveRepos(normalizeRepos(input.repos));
        doc = await writeSession(stateDir, requested ?? newSessionId(), repos);
      }
      res.end(JSON.stringify({ ...doc, canvasUrl: canvasAddress(doc.id) }));
    } catch (error) {
      res.writeHead(400).end(JSON.stringify({ error: error.message }));
    }
    return;
  }
  const reconfig = req.url.match(/^\/session\/([0-9a-f]{32})\/reconfig$/);
  if (req.method === "POST" && reconfig) {
    try {
      const id = reconfig[1];
      await readSession(stateDir, id);
      const input = await readJson(req, 16384);
      const repos = await resolveRepos(normalizeRepos(input.repos));
      const doc = await writeSession(stateDir, id, repos);
      for (const listener of listeners)
        listener.write("event: refresh\ndata: {}\n\n");
      res.end(JSON.stringify({ ...doc, canvasUrl: canvasAddress(doc.id) }));
    } catch (error) {
      res.writeHead(409).end(JSON.stringify({ error: error.message }));
    }
    return;
  }
  res.writeHead(404).end();
});
await mkdir2(stateDir, { recursive: true, mode: 448 });
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(port, "127.0.0.1", resolve);
});
idleTimer = setInterval(() => {
  if (!listeners.size && Date.now() - lastActivity >= idleMs)
    stop();
}, Math.min(Math.max(Math.floor(idleMs / 4), 100), 6e4));
idleTimer.unref();
var state = {
  version: 5,
  pid: process.pid,
  origin: `http://127.0.0.1:${server.address().port}`,
  secret
};
var temp = `${stateFile}.${process.pid}`;
await writeFile3(temp, JSON.stringify(state), { mode: 384 });
await rename2(temp, stateFile);
async function stop() {
  clearInterval(idleTimer);
  for (const listener of listeners)
    listener.end();
  server.close();
  server.closeAllConnections?.();
  setTimeout(() => process.exit(0), 200).unref();
  try {
    const current = JSON.parse(
      await (await import("node:fs/promises")).readFile(stateFile, "utf8")
    );
    if (current.pid === process.pid)
      await unlink(stateFile);
  } catch {
  }
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
