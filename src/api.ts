import { Channel, invoke } from "@tauri-apps/api/core";
import type { Branches, DirEntry, GitStatus, Layout, Project, PtyEvent } from "./types";

// One function per Rust command (src-tauri/src). Tauri maps camelCase args to snake_case.
export const api = {
  projectsLoad: () => invoke<Project[]>("projects_load"),
  projectAdd: (path: string) => invoke<Project>("project_add", { path }),
  projectClone: (url: string, parent: string, name: string, onProgress: Channel<string>) =>
    invoke<Project>("project_clone", { url, parent, name, onProgress }),
  layoutLoad: () => invoke<Layout | null>("layout_load"),
  layoutSave: (layout: Layout) => invoke<void>("layout_save", { layout }),

  readDir: (path: string) => invoke<DirEntry[]>("read_dir", { path }),
  readFile: (path: string) => invoke<string>("read_file", { path }),
  writeFile: (path: string, text: string) => invoke<void>("write_file", { path, text }),
  gitStatus: (path: string) => invoke<GitStatus>("git_status", { path }),
  /** The file as HEAD has it; null when HEAD does not have it. */
  gitBranches: (path: string) => invoke<Branches>("git_branches", { path }),
  /** Switch branch; `create` makes a new one, `remote` tracks origin/<name>. Git's error on refusal. */
  gitSwitch: (path: string, branch: string, create: boolean, remote: boolean) =>
    invoke<void>("git_switch", { path, branch, create, remote }),
  /** `git push -u origin <current branch>`: publishes a new branch. Git's error on failure. */
  gitPublish: (path: string) => invoke<void>("git_publish", { path }),
  /** A quiet background fetch; false when it failed or timed out (no network, a password). */
  gitFetch: (path: string) => invoke<boolean>("git_fetch", { path }),
  gitHeadFile: (path: string) => invoke<string | null>("git_head_file", { path }),
  /** The file's page on GitHub, at lines from..to (1-based). */
  githubUrl: (path: string, from?: number, to?: number) => invoke<string>("github_url", { path, from, to }),
  openUrl: (url: string) => invoke<void>("open_url", { url }),

  tabSync: (id: string, name: string, projects: { name: string; path: string }[]) =>
    invoke<string>("tab_sync", { id, name, projects }),
  tabClose: (id: string) => invoke<void>("tab_close", { id }),

  /** `plain`: a shell in the home folder (a terminal tab's pane), not in the tab folder. */
  ptySpawn: (id: string, cols: number, rows: number, plain: boolean, cwd: string | null, run: string | null, onEvent: Channel<PtyEvent>) =>
    invoke<void>("pty_spawn", { id, cols, rows, plain, cwd, run, onEvent }),
  /** What each shell runs now: its folder and its foreground command. */
  ptyStates: () => invoke<Record<string, { cwd: string | null; command: string | null }>>("pty_states"),
  ptyKill: (id: string) => invoke<void>("pty_kill", { id }),
  ptyWrite: (id: string, data: string) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id: string, cols: number, rows: number) => invoke<void>("pty_resize", { id, cols, rows }),
  /** The PNG's path, or null when the user pressed Esc. The image is on the clipboard too. */
  screenshot: (id: string) => invoke<string | null>("screenshot", { id }),
};
