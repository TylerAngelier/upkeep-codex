import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { once } from "node:events";
import { createInterface } from "node:readline";
export async function withServer(fn) {
  const codex = process.env.UPKEEP_CODEX || "codex";
  const env = { ...process.env };
  for (const k of Object.keys(env))
    if (k.startsWith("UPKEEP_") || k.startsWith("GIT_")) delete env[k];
  delete env.CODEX_THREAD_ID;
  delete env.CODEX_TOOL_CALL_ID;
  const child = spawn(codex, ["app-server", "--stdio"], {
    cwd: homedir(),
    env,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const exited = once(child, "close").catch(() => {}),
    pending = new Map();
  let n = 0;
  function send(data) {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...data }) + "\n");
  }
  function request(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++n,
        timer = setTimeout(() => {
          pending.delete(id);
          reject(Error(method + " timed out"));
        }, 25000);
      pending.set(id, { resolve, reject, timer, method });
      send({ id, method, params });
    });
  }
  const abort = (e) => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(e);
    }
    pending.clear();
  };
  child.on("error", abort);
  child.stdin.on("error", abort);
  child.on("exit", () => abort(Error("Codex server closed")));
  createInterface({ input: child.stdout }).on("line", (line) => {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }

    if (m.method && m.id != null) {
      send({
        id: m.id,
        error: { code: -32601, message: "Approval requires the desktop" },
      });
      return;
    }
    const item = pending.get(m.id);
    if (!item) return;
    pending.delete(m.id);
    clearTimeout(item.timer);
    if (m.error) item.reject(Error(item.method + ": " + m.error.message));
    else item.resolve(m.result);
  });
  try {
    await request("initialize", {
      clientInfo: { name: "upkeep_issues", version: "0.10.0" },
      capabilities: { experimentalApi: true },
    });
    send({ method: "initialized" });
    return await fn(request);
  } finally {
    abort(Error("Server closed"));
    child.stdin.end();
    const kill = setTimeout(() => child.kill("SIGTERM"), 3500);
    await exited;
    clearTimeout(kill);
  }
}
