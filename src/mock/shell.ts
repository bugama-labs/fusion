import type { Channel } from "@tauri-apps/api/core";
import type { PtyEvent } from "../types";
import { CART_WITH_BANNER, CODE, HOME, REPOS, files } from "./data";

// The demo's terminals: a small pretend shell that answers the commands the video types,
// and a scripted claude session. Output goes to xterm through the same channel a PTY uses.

const ESC = "\x1b";
const dim = (s: string) => `${ESC}[2m${s}${ESC}[0m`;
const bold = (s: string) => `${ESC}[1m${s}${ESC}[0m`;
const cyan = (s: string) => `${ESC}[36m${s}${ESC}[0m`;
const green = (s: string) => `${ESC}[32m${s}${ESC}[0m`;
const orange = (s: string) => `${ESC}[38;5;209m${s}${ESC}[0m`;
const grey = (s: string) => `${ESC}[90m${s}${ESC}[0m`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Hooks {
  /** A file changed on disk: the editors reload it, git status runs again. */
  changed: (paths: string[]) => void;
}

interface Shell {
  ch: Channel<PtyEvent>;
  /** What the prompt shows. */
  where: string;
  cwd: string;
  line: string;
  program: null | "claude" | "watch" | "busy";
  /** A project tab's shell: the tab's projects, for claude. */
  tab?: { name: string; projects: string[] };
  watch?: number;
  asked?: number;
}

const shells = new Map<string, Shell>();
let hooks: Hooks = { changed: () => {} };

export function setHooks(h: Hooks) {
  hooks = h;
}

const out = (s: Shell, data: string) => s.ch.onmessage({ kind: "data", data });
const tilde = (p: string) => (p.startsWith(HOME) ? "~" + p.slice(HOME.length) : p);

function prompt(s: Shell) {
  out(s, `\r\n${cyan(bold(s.where))} ${ESC}[35m❯${ESC}[0m `);
}

export function spawn(id: string, ch: Channel<PtyEvent>, cwd: string, tab?: Shell["tab"]) {
  const old = shells.get(id);
  if (old?.watch) clearInterval(old.watch);
  const s: Shell = { ch, cwd, where: tab ? tab.name : tilde(cwd), line: "", program: null, tab };
  shells.set(id, s);
  out(s, dim(`Last login: ${new Date().toDateString()} on ttys004`) + "\r\n");
  prompt(s);
}

export function kill(id: string) {
  const s = shells.get(id);
  if (s?.watch) clearInterval(s.watch);
  shells.delete(id);
}

/** The demo's token count: grows with each answer claude gives in the session. */
export function usage(id: string) {
  const s = shells.get(id);
  const n = s?.asked ?? 0;
  if (!n) return null;
  return { input: 40 * n, output: 610 * n, cache_read: 46_200 * n, cache_write: 8_900 * n, replies: 4 * n, model: "claude-opus-5-5", cost: 0.0615 * n, unpriced: 0 };
}

export function state(id: string) {
  const s = shells.get(id);
  if (!s) return null;
  const command = s.program === "claude" ? "claude" : s.program === "watch" ? "watch kubectl get pods -n shop" : null;
  return { cwd: s.cwd, command };
}

/** The tab's projects changed: a running claude restarts with the new set, as the wrapper does. */
export function tabChanged(id: string, name: string, projects: string[]) {
  const s = shells.get(id);
  if (!s) return;
  const before = s.tab?.projects.join("\n");
  s.tab = { name, projects };
  s.where = name;
  if (s.program === "claude" && before !== projects.join("\n")) {
    out(s, `\r\n\r\n${dim("fusion: the projects changed. claude restarts with the new set.")}\r\n`);
    claudeHeader(s, true);
  }
}

export function write(id: string, data: string) {
  const s = shells.get(id);
  if (!s) return;
  // Bracketed paste markers: the text between them is typed as it is.
  data = data.replace(/\x1b\[20[01]~/g, "");
  for (const c of data) {
    if (c === "\x03") {
      // Ctrl-C: back to the shell.
      if (s.watch) clearInterval(s.watch);
      if (s.program === "watch") out(s, `${ESC}[?1049l`);
      s.watch = undefined;
      s.program = null;
      s.line = "";
      out(s, "^C");
      prompt(s);
    } else if (s.program === "watch" || s.program === "busy") {
      continue;
    } else if (c === "\r") {
      const line = s.line.trim();
      s.line = "";
      if (s.program === "claude") claudeAsk(s, line);
      else run(s, line);
    } else if (c === "\x7f") {
      if (s.line) {
        s.line = s.line.slice(0, -1);
        out(s, "\b \b");
      }
    } else if (c >= " ") {
      s.line += c;
      out(s, c);
    }
  }
}

// --- the shell -------------------------------------------------------------------

async function run(s: Shell, line: string) {
  out(s, "\r\n");
  if (!line) return prompt(s);
  if (line === "clear") {
    out(s, `${ESC}[2J${ESC}[H`);
    return prompt(s);
  }
  if (line === "claude") return claudeStart(s);
  if (line.startsWith("watch")) return watch(s);
  if (line.includes(" pull")) return pull(s, line);
  if (line === "pwd") out(s, s.cwd);
  else if (line === "ls") out(s, listing(s).join("  "));
  else if (line.startsWith("cd ")) {
    const to = line.slice(3).trim();
    const next = to.startsWith("/") ? to : `${CODE}/${to}`;
    s.cwd = next;
    s.where = tilde(next);
  } else if (line === "git status") gitStatus(s);
  else out(s, `zsh: command not found: ${line.split(" ")[0]}`);
  prompt(s);
}

function listing(s: Shell): string[] {
  if (s.tab) return [...s.tab.projects.map((p) => cyan(p.split("/").pop()!)), "CLAUDE.md"];
  const names = new Set<string>();
  for (const p of files.keys()) if (p.startsWith(s.cwd + "/")) names.add(p.slice(s.cwd.length + 1).split("/")[0]);
  return [...names].sort();
}

function gitStatus(s: Shell) {
  const name = s.cwd.slice(CODE.length + 1).split("/")[0];
  const repo = REPOS[name];
  if (!repo) return out(s, "fatal: not a git repository (or any of the parent directories): .git");
  out(s, `On branch ${repo.branch}\r\n`);
  out(s, repo.behind ? `Your branch is behind 'origin/${repo.branch}' by ${repo.behind} commits.\r\n` : `Your branch is up to date with 'origin/${repo.branch}'.\r\n`);
}

/** `git -C <path> pull`, alone or in Fusion's loop over the tab's projects. */
async function pull(s: Shell, line: string) {
  s.program = "busy";
  const paths = [...line.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const path of paths) {
    const name = path.split("/").pop()!;
    const repo = REPOS[name];
    if (paths.length > 1) out(s, `\r\n${bold(name)}\r\n`);
    await sleep(500);
    if (repo?.behind) {
      out(s, `From github.com:acme/${name}\r\n   4f1c2ab..9d03e7f  ${repo.branch} -> origin/${repo.branch}\r\n`);
      await sleep(250);
      for (const l of repo.incoming ?? []) out(s, l + "\r\n");
      repo.behind = 0;
      hooks.changed([`${path}/.git/HEAD`]);
    } else {
      out(s, "Already up to date.\r\n");
    }
  }
  s.program = null;
  prompt(s);
}

function watch(s: Shell) {
  s.program = "watch";
  out(s, `${ESC}[?1049h`);
  const pods = [
    ["storefront-7d9c6b5f4-2xkqp", "1/1", "Running", "0", 3 * 3600 + 720],
    ["storefront-7d9c6b5f4-k8wzd", "1/1", "Running", "0", 3 * 3600 + 702],
    ["payments-api-6b8f9d7c5-q4mnt", "1/1", "Running", "1", 26 * 3600],
    ["payments-api-6b8f9d7c5-vx2rl", "1/1", "Running", "0", 26 * 3600 - 40],
    ["checkout-worker-58c7b9f6d-jl9sh", "1/1", "Running", "0", 41 * 60],
  ] as const;
  const started = Date.now();
  const age = (sec: number) => (sec >= 86400 ? `${Math.floor(sec / 86400)}d${Math.floor((sec % 86400) / 3600)}h` : `${Math.floor(sec / 3600)}h${Math.floor((sec % 3600) / 60)}m`);
  const draw = () => {
    const extra = Math.floor((Date.now() - started) / 1000);
    const head = `Every 2.0s: kubectl get pods -n shop`;
    const rows = pods.map(([n, r, st, re, a]) => `${n.padEnd(34)}${r.padEnd(8)}${green(st.padEnd(10))}${re.padEnd(10)}${age(a + extra)}`);
    out(s, `${ESC}[H${ESC}[2J${head}${" ".repeat(10)}${dim("demo-mbp: " + new Date().toLocaleTimeString())}\r\n\r\n` +
      `${bold("NAME".padEnd(34) + "READY".padEnd(8) + "STATUS".padEnd(10) + "RESTARTS".padEnd(10) + "AGE")}\r\n${rows.join("\r\n")}`);
  };
  draw();
  s.watch = window.setInterval(draw, 2000);
}

// --- claude ----------------------------------------------------------------------

function claudeHeader(s: Shell, again = false) {
  const projects = (s.tab?.projects ?? []).map((p) => p.split("/").pop());
  const w = 58;
  const pad = (t: string, len: number) => t + " ".repeat(Math.max(0, w - len));
  const line1 = ` ${orange("✻")} ${bold("Welcome to Claude Code")}`;
  const line2 = `   ${grey("access:")} ${projects.join(" · ") || grey("(no projects)")}`;
  out(s, `\r\n${orange("╭" + "─".repeat(w) + "╮")}\r\n`);
  out(s, `${orange("│")}${pad(line1, 25)}${orange("│")}\r\n`);
  out(s, `${orange("│")}${pad(line2, 11 + (projects.join(" · ") || "(no projects)").length)}${orange("│")}\r\n`);
  out(s, `${orange("╰" + "─".repeat(w) + "╯")}\r\n`);
  if (again) out(s, `   ${dim("resumed: the conversation goes on")}\r\n`);
  out(s, `\r\n${grey(">")} `);
}

function claudeStart(s: Shell) {
  s.program = "claude";
  claudeHeader(s);
}

async function claudeAsk(s: Shell, text: string) {
  out(s, "\r\n");
  if (!text) return out(s, `${grey(">")} `);
  s.program = "busy";
  const say = async (t: string, ms = 650) => {
    await sleep(ms);
    out(s, t + "\r\n");
  };
  s.asked = (s.asked ?? 0) + 1;
  const cart = `${CODE}/storefront/src/components/Cart.tsx`;
  if (s.asked === 1 && s.tab?.projects.some((p) => p.endsWith("/storefront"))) {
    await say(`${orange("●")} I'll add a free-shipping banner to the cart.`, 900);
    await say(`${orange("●")} ${bold("Read")}(storefront/src/components/Cart.tsx)`);
    await say(`  ${grey("⎿")}  Read 27 lines`, 400);
    await say(`${orange("●")} ${bold("Update")}(storefront/src/components/Cart.tsx)`, 900);
    files.set(cart, CART_WITH_BANNER);
    hooks.changed([cart]);
    await say(`  ${grey("⎿")}  Updated with ${green("5 additions")}`, 300);
    await say(`${orange("●")} Done: the banner shows until the cart reaches $50.`, 900);
  } else if (!s.tab?.projects.some((p) => p.endsWith("/payments-api")) && /payment|charge/i.test(text)) {
    await say(`${orange("●")} payments-api is not in this tab, so I can't open it.`, 900);
    await say(`  ${grey("Add it to the tab, and I'll have access.")}`, 400);
  } else {
    await say(`${orange("●")} Sure, on it.`, 800);
  }
  s.program = "claude";
  out(s, `\r\n${grey(">")} `);
}
