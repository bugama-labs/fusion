import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import type { Channel } from "@tauri-apps/api/core";
import type { PtyEvent } from "../types";
import { CLONE_REPO, CODE, HOME, REPOS, addRepo, files, repoOf } from "./data";
import * as shell from "./shell";

// The "How it works" video's backend: Fusion's UI in a plain browser, with every Rust command
// answered here from the made-up world in data.ts. `npm run dev:mock` starts it; it is never
// part of the app (main.tsx loads it only when VITE_FUSION_MOCK is set).

const TABS = `${HOME}/Library/Application Support/dev.fusion.ide/tabs`;
const projects = ["storefront", "payments-api", "infra"].map((name) => ({ name, path: `${CODE}/${name}` }));
const tabs = new Map<string, { name: string; projects: string[] }>();
let layout: unknown = null;

const changed = (paths: string[]) => void emit("fs-changed", paths);
shell.setHooks({ changed });

/** Files a repo's working tree changed against HEAD: M for changed, U for new. */
function status(path: string) {
  const at = repoOf(path + "/");
  if (!at) return { repo: false, branch: "", head: "", dirty: 0, ahead: 0, behind: 0, files: [] };
  const { repo } = at;
  const root = `${CODE}/${repo.name}`;
  const list: [string, string][] = [];
  for (const [p, text] of files) {
    if (!p.startsWith(root + "/")) continue;
    const rel = p.slice(root.length + 1);
    if (!(rel in repo.head)) list.push([p, "U"]);
    else if (repo.head[rel] !== text) list.push([p, "M"]);
  }
  return { repo: true, branch: repo.branch, head: `${repo.name}-${repo.behind}`, dirty: list.length, ahead: repo.ahead, behind: repo.behind, files: list };
}

function readDir(path: string) {
  const seen = new Map<string, boolean>();
  for (const p of files.keys()) {
    if (!p.startsWith(path + "/")) continue;
    const [first, ...rest] = p.slice(path.length + 1).split("/");
    seen.set(first, (seen.get(first) ?? false) || rest.length > 0);
  }
  return [...seen]
    .map(([name, dir]) => ({ name, path: `${path}/${name}`, dir }))
    .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function handle(cmd: string, a: Record<string, any>): Promise<unknown> {
  switch (cmd) {
    // Tauri's own plugins.
    case "plugin:path|resolve_directory":
      return HOME;
    case "plugin:window|is_fullscreen":
      // No traffic lights in a browser: the tab bar needs no room for them.
      return true;
    case "plugin:dialog|open":
      return `${CODE}/infra`;

    case "projects_load":
      return projects;
    case "project_remove": {
      const i = projects.findIndex((p) => p.path === a.path);
      if (i >= 0) projects.splice(i, 1);
      return null;
    }
    case "project_add":
      return projects.find((p) => p.path === a.path) ?? { name: a.path.split("/").pop(), path: a.path };
    case "project_clone": {
      const ch = a.onProgress as Channel<string>;
      const name = a.name as string;
      for (const l of [
        `Cloning into '${name}'...`,
        "remote: Enumerating objects: 1824, done.",
        "Receiving objects:  48% (876/1824)",
        "Receiving objects: 100% (1824/1824), 2.1 MiB | 9.8 MiB/s, done.",
        "Resolving deltas: 100% (1101/1101), done.",
      ]) {
        ch.onmessage(l);
        await sleep(420);
      }
      REPOS[name] = { ...CLONE_REPO, name };
      addRepo(REPOS[name]);
      const p = { name, path: `${CODE}/${name}` };
      projects.push(p);
      return p;
    }
    case "layout_load":
      return layout;
    case "layout_save":
      layout = a.layout;
      return null;

    case "search": {
      // The demo's search: a plain scan of the made-up files.
      const hits: unknown[] = [];
      const flags = a.caseSensitive ? "g" : "gi";
      const src = a.regex ? a.query : a.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(a.wholeWord ? `\\b(?:${src})\\b` : src, flags);
      const fileSet = new Set<string>();
      for (const [p, text] of files) {
        if (!p.startsWith(a.path + "/")) continue;
        text.split("\n").forEach((line, i) => {
          const ranges = [...line.matchAll(re)].map((m) => [m.index!, m.index! + m[0].length]);
          if (ranges.length) {
            fileSet.add(p);
            hits.push({ path: p, line: i + 1, text: line, offset: 0, ranges });
          }
        });
      }
      return { hits, files: fileSet.size, truncated: false };
    }
    case "read_dir":
      return readDir(a.path);
    case "read_file": {
      const text = files.get(a.path);
      if (text === undefined) throw "No such file";
      return text;
    }
    case "write_file":
      files.set(a.path, a.text);
      return null;

    case "git_status":
      return status(a.path);
    case "git_head_file": {
      const at = repoOf(a.path);
      return at ? (at.repo.head[at.rel] ?? null) : null;
    }
    case "git_fetch":
      await sleep(600);
      return true;
    case "git_branches": {
      const at = repoOf(a.path + "/")!;
      const b = at.repo.branches.map(([name, when]) => ({ name, when, upstream: `origin/${name}` }));
      const current = at.repo.branch;
      return { current, local: b, remote: at.repo.remote.map(([name, when]) => ({ name, when, upstream: "" })) };
    }
    case "git_switch": {
      const at = repoOf(a.path + "/")!;
      const name = a.remote ? a.branch.replace(/^origin\//, "") : a.branch;
      if (!at.repo.branches.some(([b]) => b === name)) at.repo.branches.unshift([name, "just now"]);
      at.repo.branch = name;
      changed([`${CODE}/${at.repo.name}/.git/HEAD`]);
      return null;
    }
    case "github_repos": {
      const now = Date.now();
      const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();
      const org: [string, string, string, number][] = [
        ["storefront", "The acme web shop", "internal", 0],
        ["payments-api", "Charges carts through the card gateway", "private", 1],
        ["analytics", "Events from the shop, into the warehouse", "internal", 2],
        ["mobile-app", "The acme iOS and Android app", "private", 3],
        ["design-system", "Buttons, colours and type for every acme UI", "public", 9],
        ["infra", "EKS, the CDN and the state backend", "private", 12],
        ["search-service", "Product search, ranked", "internal", 20],
      ];
      return {
        owner: "acme",
        repos: org.map(([name, description, visibility, days]) => ({
          name, full_name: `acme/${name}`, description, visibility, archived: false, pushed_at: ago(days),
          exists: projects.some((p) => p.name === name), project: projects.some((p) => p.name === name),
        })),
      };
    }
    case "github_import": {
      const ch = a.onEvent as Channel<unknown>;
      await Promise.all(
        (a.repos as string[]).map(async (full, i) => {
          const name = full.split("/")[1];
          await sleep(300 * i);
          for (const pct of [12, 47, 83, 100]) {
            ch.onmessage({ kind: "progress", name, line: `Receiving objects: ${pct}% (${pct * 9}/900)` });
            await sleep(380);
          }
          REPOS[name] = { ...CLONE_REPO, name };
          addRepo(REPOS[name]);
          const p = { name, path: `${CODE}/${name}` };
          if (!projects.some((q) => q.path === p.path)) projects.push(p);
          ch.onmessage({ kind: "done", name, cloned: true, project: p });
        }),
      );
      return null;
    }
    case "git_pull": {
      const at = repoOf(a.path + "/")!;
      await sleep(700);
      const n = at.repo.behind;
      at.repo.behind = 0;
      changed([`${CODE}/${at.repo.name}/.git/HEAD`]);
      return { ok: true, summary: n ? "2 files changed, 3 insertions(+), 3 deletions(-)" : "Already up to date." };
    }
    case "git_publish":
      await sleep(700);
      return null;
    case "github_url": {
      const at = repoOf(a.path)!;
      return `https://github.com/acme/${at.repo.name}/blob/${at.repo.branch}/${at.rel}#L${a.from ?? 1}`;
    }
    case "open_url":
      return null;

    case "tab_sync":
      tabs.set(a.id, { name: a.name, projects: a.projects.map((p: { path: string }) => p.path) });
      shell.tabChanged(a.id, a.name, a.projects.map((p: { path: string }) => p.path));
      return `${TABS}/${a.id}`;
    case "tab_close":
      shell.kill(a.id);
      tabs.delete(a.id);
      return null;

    case "pty_spawn": {
      const tab = tabs.get(a.id);
      const cwd = a.cwd ?? (a.plain ? HOME : `${TABS}/${a.id}`);
      shell.spawn(a.id, a.onEvent as Channel<PtyEvent>, cwd, a.plain ? undefined : tab);
      return null;
    }
    case "pty_write":
      shell.write(a.id, a.data);
      return null;
    case "pty_resize":
      return null;
    case "pty_kill":
      shell.kill(a.id);
      return null;
    case "pty_states": {
      const out: Record<string, unknown> = {};
      for (const id of [...tabs.keys()]) {
        const st = shell.state(id);
        if (st) out[id] = st;
      }
      return out;
    }
    case "screenshot":
      return null;
    case "claude_usage":
      return shell.usage(a.id);
  }
  return null;
}

export function installMock() {
  mockWindows("main");
  mockIPC((cmd, args) => handle(cmd, (args ?? {}) as Record<string, any>), { shouldMockEvents: true });
  // The video's window: a clean start, no saved panes or fonts.
  try {
    localStorage.clear();
  } catch {
    /* no storage */
  }
}
