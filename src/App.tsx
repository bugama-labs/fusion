import { useEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { homeDir } from "@tauri-apps/api/path";
import { TabPalette, noteOpen } from "./components/TabPalette";
import { states as ptyStatesShared } from "./lib/ptyStates";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "./api";
import type { Layout, Project, ProjectGroup, Tab, Task } from "./types";
import { baseName, tabName } from "./lib/names";
import { ProjectCard, Sidebar, SidebarRail, type PinnedTab } from "./components/Sidebar";
import { useClaudeTabs } from "./components/ClaudeActivity";
import { useSetting } from "./lib/settings";
import { useFullscreen } from "./lib/fullscreen";
import { TabBar } from "./components/TabBar";
import { Workspace } from "./components/Workspace";
import { CloneDialog } from "./components/CloneDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { ImportDialog } from "./components/ImportDialog";
import { TermTab } from "./components/TermTab";
import { NoteTab } from "./components/NoteTab";
import { TasksTab } from "./components/TasksTab";
import { QuickTask } from "./components/QuickTask";
import { TopLineActivity } from "./components/TopLineActivity";
import { SetDialog, TabSets } from "./components/TabSets";
import { SessionNames } from "./components/SessionName";
import { leaf, leaves } from "./lib/splits";
import { setSaved } from "./lib/restore";
import { insertNear, moveGroup, moveTo } from "./lib/groups";
import { projectTermId } from "./lib/projectTerm";
import { Icon } from "./components/Icons";

const EMPTY: Layout = { tabs: [], active: null, split: 0.6 };
const SIDEBAR_KEY = "fusion.sidebar";
/** The full screen top band and the footer: the page grey toward the blocks, black at the
 *  window's edge (`edge`: top or bottom), evenly, halfway at the middle. */
const band = (edge: "top" | "bottom") =>
  `linear-gradient(to ${edge}, #1f2024 0%, #18191c 25%, #0f1012 50%, #060607 75%, #000 100%)`;
/** No hard line where the footer's animation meets the page: it fades in from that side. */
const soft = (edge: "top" | "bottom", at = 75) => {
  const m = `linear-gradient(to ${edge}, transparent, #000 ${at}%)`;
  return { maskImage: m, WebkitMaskImage: m };
};

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [home, setHome] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Project | null>(null);
  const [draggingTab, setDraggingTab] = useState<string | null>(null);
  const [draggingGroup, setDraggingGroup] = useState<string | null>(null);
  const [cloning, setCloning] = useState(false);
  const [settings, setSettings] = useState(false);
  const [quickTask, setQuickTask] = useState(false);
  const [importing, setImporting] = useState(false);
  const [sidebar, setSidebar] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  useEffect(() => {
    homeDir().then((h) => setHome(h.replace(/\/+$/, "")), () => {});
    (async () => {
      const [list, saved] = await Promise.all([api.projectsLoad(), api.layoutLoad()]);
      const layout = saved?.tabs ? { ...EMPTY, ...saved } : EMPTY;
      // A tab can name a folder that is not in the list (it came from an older list):
      // add it, so the tab keeps working. A folder that is gone stays a "missing" pane.
      const known = new Set(list.map((p) => p.path));
      const renamed = new Map<string, string>();
      for (const path of new Set(layout.tabs.flatMap((t) => t.projects))) {
        if (known.has(path)) continue;
        try {
          const p = await api.projectAdd(path);
          if (!known.has(p.path)) list.push(p);
          known.add(p.path);
          renamed.set(path, p.path);
        } catch {
          /* the folder is gone */
        }
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      setSaved(layout.shells ?? {});
      setProjects(list);
      setLayout({ ...layout, tabs: layout.tabs.map((t) => ({ ...t, projects: t.projects.map((p) => renamed.get(p) ?? p) })) });
    })().catch(console.error);
  }, []);

  // Saved a moment after the last change.
  useEffect(() => {
    if (!layout) return;
    const timer = setTimeout(() => api.layoutSave(layout).catch(console.error), 300);
    return () => clearTimeout(timer);
  }, [layout]);

  // Session restore: every 3 s, what each shell runs. Only shells of open tabs are kept; a
  // shell not running yet (its tab folder not ready) keeps what was saved for it.
  const loaded = layout !== null;
  useEffect(() => {
    if (!loaded) return;
    const timer = setInterval(async () => {
      const live = await ptyStatesShared();
      setLayout((l) => {
        if (!l) return l;
        const ids = new Set(l.tabs.flatMap((t) => (t.term ? leaves(t.term) : t.kind ? [] : [t.id, ...(t.sideTerms ?? []), ...t.projects.map((p) => projectTermId(t.id, p))])));
        const shells: NonNullable<Layout["shells"]> = {};
        for (const id of ids) {
          const s = live[id] ?? l.shells?.[id];
          if (s) shells[id] = s;
        }
        const names = Object.fromEntries(Object.entries(l.names ?? {}).filter(([id]) => ids.has(id)));
        const same = JSON.stringify(shells) === JSON.stringify(l.shells ?? {}) && JSON.stringify(names) === JSON.stringify(l.names ?? {});
        return same ? l : { ...l, shells, names };
      });
    }, 3000);
    return () => clearInterval(timer);
  }, [loaded]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, sidebar ? "1" : "0");
    } catch {
      /* private storage: just not remembered */
    }
  }, [sidebar]);

  const byPath = useMemo(() => new Map(projects.map((p) => [p.path, p])), [projects]);
  const update = (fn: (l: Layout) => Layout) => setLayout((l) => l && fn(l));
  const pickTab = (id: string) => update((l) => ({ ...l, active: id }));
  const [palette, setPalette] = useState(false);
  // The set dialog: "new" saves the open tabs as a set; an id changes that set.
  const [setDialog, setSetDialog] = useState<string | null>(null);
  const activeId = layout?.active ?? null;
  useEffect(() => noteOpen(activeId), [activeId]);

  const newTab = (paths: string[] = []) =>
    update((l) => {
      const id = crypto.randomUUID();
      const here = l.tabs.find((t) => t.id === l.active);
      return { ...l, active: id, tabs: [...l.tabs, { id, projects: paths, split: here?.split ?? l.split }] };
    });
  /** A tab of plain shells, split as iTerm splits them. */
  const newTermTab = () =>
    update((l) => {
      const id = crypto.randomUUID();
      return { ...l, active: id, tabs: [...l.tabs, { id, kind: "terminal", term: leaf(), projects: [] }] };
    });
  /** A tab with one blank text page. */
  const newNoteTab = () =>
    update((l) => {
      const id = crypto.randomUUID();
      return { ...l, active: id, tabs: [...l.tabs, { id, kind: "note", text: "", projects: [] }] };
    });
  /** A tab with an empty board of tasks. */
  const newTasksTab = () =>
    update((l) => {
      const id = crypto.randomUUID();
      return { ...l, active: id, tabs: [...l.tabs, { id, kind: "tasks", tasks: [], projects: [] }] };
    });
  /** A task from ⌘N: into To do on the board, or on a new Tasks tab (the open tab stays). */
  const addTask = (board: string | null, title: string, remind?: string, description?: string, flag?: "important" | "urgent") =>
    update((l) => {
      const task: Task = { id: crypto.randomUUID(), title, col: "todo", created: new Date().toISOString(), ...(remind ? { remind } : {}), ...(description ? { description } : {}), ...(flag ? { flag } : {}) };
      if (board && l.tabs.some((t) => t.id === board)) return { ...l, tabs: l.tabs.map((t) => (t.id === board ? { ...t, tasks: [...(t.tasks ?? []), task] } : t)) };
      return { ...l, tabs: [...l.tabs, { id: crypto.randomUUID(), kind: "tasks", tasks: [task], projects: [] }] };
    });
  const setTasks = (id: string, tasks: Task[]) => update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, tasks } : t)) }));
  const setText = (id: string, text: string) => update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, text } : t)) }));
  // A terminal or text tab takes no projects: a project dropped on it is ignored.
  const addToTab = (id: string, path: string) =>
    update((l) => {
      const tab = l.tabs.find((t) => t.id === id);
      if (!tab || tab.kind) return l;
      return {
        ...l,
        active: id,
        tabs: l.tabs.map((t) => (t.id === id && !t.projects.includes(path) ? { ...t, projects: [...t.projects, path] } : t)),
      };
    });
  const setTerm = (id: string, term: Tab["term"]) => update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, term } : t)) }));
  const removeFromTab = (id: string, path: string) => {
    api.ptyKill(projectTermId(id, path)).catch(() => {});
    update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, projects: t.projects.filter((p) => p !== path) } : t)) }));
  };
  // Closed tabs, last first, for ⌘Z (Chrome's reopen closed tab). Their shells and claude
  // sessions are gone: a reopened tab starts fresh ones in the same place.
  const closed = useRef<{ tab: Tab; at: number }[]>([]);
  const reopenTab = () => {
    const last = closed.current.pop();
    if (!last) return;
    update((l) => {
      if (l.tabs.some((t) => t.id === last.tab.id)) return l;
      const tabs = [...l.tabs];
      tabs.splice(Math.min(last.at, tabs.length), 0, last.tab);
      return { ...l, tabs, active: last.tab.id };
    });
  };
  /** `force`: a pinned one too (a set closing its tabs). */
  const closeTab = (id: string, force = false) => {
    const tab = layout?.tabs.find((t) => t.id === id);
    // A pinned tab is not closed: unpin it first.
    if (tab?.pinned && !force) return;
    if (tab) closed.current = [...closed.current.slice(-19), { tab, at: layout!.tabs.indexOf(tab) }];
    // A text tab's text is kept in a file (closed-notes/), so closing it loses nothing.
    if (tab?.kind === "note" && tab.text?.trim()) api.noteArchive(tabName(tab, byPath), tab.text).catch(console.error);
    if (tab?.term) leaves(tab.term).forEach((p) => api.ptyKill(p).catch(() => {}));
    tab?.projects.forEach((p) => api.ptyKill(projectTermId(tab.id, p)).catch(() => {}));
    tab?.sideTerms?.forEach((p) => api.ptyKill(p).catch(() => {}));
    api.tabClose(id).catch(console.error);
    update((l) => {
      const i = l.tabs.findIndex((t) => t.id === id);
      const tabs = l.tabs.filter((t) => t.id !== id);
      const active = l.active === id ? (tabs[Math.max(0, i - 1)]?.id ?? null) : l.active;
      return { ...l, tabs, active, sets: keepInSets(l.sets, l.tabs[i]) };
    });
  };
  // Sets of tabs: saved under a name, closed and opened again together.
  const saveSet = (name: string, ids: string[], setId?: string) =>
    update((l) => {
      const sets = l.sets ?? [];
      // The same name again: that set, updated.
      const same = sets.find((x) => (setId ? x.id === setId : x.name.toLowerCase() === name.toLowerCase()));
      // An open tab as it is now; a closed one of the set as the set keeps it.
      const tabs = ids.map((id) => l.tabs.find((t) => t.id === id) ?? same?.tabs.find((t) => t.id === id)).filter((t): t is Tab => !!t);
      if (same) return { ...l, sets: sets.map((x) => (x === same ? { ...x, name, tabs } : x)) };
      return { ...l, sets: [...sets, { id: crypto.randomUUID(), name, tabs }] };
    });
  /** Its tabs that are not open, after the open ones; the first of its tabs is then open. */
  const openSet = (id: string) =>
    update((l) => {
      const set = l.sets?.find((x) => x.id === id);
      if (!set || set.tabs.length === 0) return l;
      const open = new Set(l.tabs.map((t) => t.id));
      return { ...l, tabs: [...l.tabs, ...set.tabs.filter((t) => !open.has(t.id))], active: set.tabs[0].id };
    });
  /** Its open tabs close (pinned ones too); the set keeps them as they were. */
  const closeSet = (id: string) => {
    const set = layout?.sets?.find((x) => x.id === id);
    for (const t of set?.tabs ?? []) if (layout?.tabs.some((x) => x.id === t.id)) closeTab(t.id, true);
  };
  const deleteSet = (id: string) => update((l) => ({ ...l, sets: l.sets?.filter((x) => x.id !== id) }));
  // Pin to the sidebar ("sidebar") or at the front of the tab bar ("bar"), after the other
  // pinned ones, as Chrome does; null unpins it (it stays where it is).
  const pinTab = (id: string, where: "sidebar" | "bar" | null) =>
    update((l) => {
      const tab = l.tabs.find((t) => t.id === id);
      if (!tab) return l;
      if (!where) return { ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, pinned: undefined } : t)) };
      const rest = l.tabs.filter((t) => t.id !== id);
      const at = rest.filter((t) => t.pinned).length;
      return { ...l, tabs: [...rest.slice(0, at), { ...tab, pinned: where === "bar" ? "bar" : true }, ...rest.slice(at)] };
    });
  const setTabIcon = (id: string, icon: string | undefined) => update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, icon } : t)) }));
  /** A tab moved before another, or after it. */
  const moveTab = (tabId: string, target: string, after: boolean) =>
    update((l) => {
      const tab = l.tabs.find((t) => t.id === tabId);
      if (!tab) return l;
      const rest = l.tabs.filter((t) => t.id !== tabId);
      const at = rest.findIndex((t) => t.id === target) + (after ? 1 : 0);
      return { ...l, tabs: [...rest.slice(0, at), tab, ...rest.slice(at)] };
    });
  const renameTab = (id: string, name: string) =>
    update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, name: name || undefined } : t)) }));

  const addProject = (p: Project, toTab: boolean) => {
    setProjects((list) => (list.some((q) => q.path === p.path) ? list : [...list, p].sort((a, b) => a.name.localeCompare(b.name))));
    if (toTab && layout?.active) addToTab(layout.active, p.path);
  };
  // Out of Fusion, out of every tab that has them (their panes and project terminals go);
  // the folders stay on disk.
  const removeProjects = (ps: Project[]) => {
    const gone = new Set(ps.map((p) => p.path));
    for (const p of ps) api.projectRemove(p.path).catch(console.error);
    setProjects((list) => list.filter((q) => !gone.has(q.path)));
    for (const t of layout?.tabs ?? []) for (const p of t.projects) if (gone.has(p)) removeFromTab(t.id, p);
    update((l) => ({ ...l, groups: (l.groups ?? []).map((g) => ({ ...g, paths: g.paths.filter((p) => !gone.has(p)) })) }));
  };
  const addFolder = async () => {
    const dir = await open({ directory: true });
    if (typeof dir === "string") addProject(await api.projectAdd(dir), false);
  };

  const addFolderRef = useRef(addFolder);
  addFolderRef.current = addFolder;
  // ⌘⇧C: clone a repo. ⌘O: add a folder. ⌘T: new tab (⌘⇧T: terminal tab). ⌘N: a new task (QuickTask), ⌘⇧N: text tab. ⌘1…⌘8: go to a
  // tab, ⌘9: the last one. ⌘⇧A: the tab list (TabBar). ⌘K or ⌘⌥P: go to a tab (TabPalette). [: show or hide the projects.
  // (⌘+ / ⌘- / ⌘0 change the font of the focused terminal or editor: lib/fontSize.)
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const reopenRef = useRef(reopenTab);
  reopenRef.current = reopenTab;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc is Fusion's (closing a box, the terminal, the editor): not passed on to macOS,
      // where it would leave full screen. The page's own handlers still get it.
      if (e.key === "Escape") e.preventDefault();
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA"].includes(target.tagName) || !!target.closest(".cm-editor, .xterm"));
      if (e.metaKey && e.shiftKey && e.code === "KeyC") {
        e.preventDefault();
        setCloning(true);
      } else if (e.metaKey && !e.shiftKey && e.code === "KeyO") {
        e.preventDefault();
        addFolderRef.current();
      } else if (e.metaKey && !e.shiftKey && !e.ctrlKey && (e.code === "KeyK" ? !e.altKey : e.altKey && e.code === "KeyP")) {
        e.preventDefault();
        e.stopPropagation();
        setPalette((p) => !p);
      } else if (e.metaKey && e.code === "KeyT") {
        e.preventDefault();
        if (e.shiftKey) newTermTab();
        else newTab();
      } else if (e.metaKey && !e.altKey && !e.ctrlKey && e.code === "KeyN") {
        // From anywhere, the terminal and the editors too (capture phase).
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) newNoteTab();
        else setQuickTask(true);

      } else if (e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey && e.code === "KeyZ" && !(target && (target.isContentEditable || ["INPUT", "TEXTAREA"].includes(target.tagName) || target.closest(".cm-editor")))) {
        // Reopens the last closed tab, except where ⌘Z undoes typing (the terminal has no undo).
        e.preventDefault();
        reopenRef.current();
      } else if (e.metaKey && /^[1-9]$/.test(e.key)) {
        const tabs = layoutRef.current?.tabs ?? [];
        const t = e.key === "9" ? tabs[tabs.length - 1] : tabs[Number(e.key) - 1];
        if (t) {
          e.preventDefault();
          pickTab(t.id);
        }
      } else if (e.key === "[" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing) {
        setSidebar((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const onDragStart = (e: DragStartEvent) => {
    setDragging(byPath.get(e.active.data.current?.path) ?? null);
    setDraggingTab(e.active.data.current?.tabId ?? null);
    setDraggingGroup(e.active.data.current?.groupId ?? null);
  };
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    setDraggingTab(null);
    setDraggingGroup(null);
    const over = String(e.over?.id ?? "");
    // A tab dropped on another: it goes before it, or after it when let go on its right half.
    const tabId: string | undefined = e.active.data.current?.tabId;
    if (tabId) {
      const target = over.startsWith("tab:") ? over.slice(4) : null;
      const moved = e.active.rect.current.translated;
      if (!target || target === tabId || !moved || !e.over) return;
      const after = moved.left + moved.width / 2 > e.over.rect.left + e.over.rect.width / 2;
      moveTab(tabId, target, after);
      return;
    }
    // A group's header dropped on another's: the group goes before it, or after it when let
    // go on its lower half.
    const groupId: string | undefined = e.active.data.current?.groupId;
    if (groupId) {
      const target = over.startsWith("group:") && over !== "group:none" ? over.slice(6) : null;
      const moved = e.active.rect.current.translated;
      if (!target || !moved || !e.over) return;
      const after = moved.top + moved.height / 2 > e.over.rect.top + e.over.rect.height / 2;
      return update((l) => ({ ...l, groups: moveGroup(l.groups ?? [], groupId, target, after) }));
    }
    const path: string | undefined = e.active.data.current?.path;
    if (!path || !over) return;
    // Groups in the sidebar: onto a header moves the project in, onto Ungrouped takes it out,
    // onto a member places it before or after that member.
    if (over === "group:none") return update((l) => ({ ...l, groups: moveTo(l.groups ?? [], [path], null) }));
    if (over.startsWith("group:")) return update((l) => ({ ...l, groups: moveTo(l.groups ?? [], [path], over.slice(6)) }));
    if (over.startsWith("gitem:")) {
      const [groupId, ...rest] = over.slice(6).split(":");
      const target = rest.join(":");
      const moved = e.active.rect.current.translated;
      const after = !!moved && !!e.over && moved.top + moved.height / 2 > e.over.rect.top + e.over.rect.height / 2;
      return update((l) => ({ ...l, groups: insertNear(l.groups ?? [], path, groupId, target, after) }));
    }
    if (over.startsWith("newtab")) newTab([path]);
    else if (over.startsWith("tab:")) addToTab(over.slice(4), path);
    else if (over.startsWith("ws:")) addToTab(over.slice(3), path);
  };

  const renameSession = (id: string, name: string) =>
    update((l) => {
      const names = { ...(l.names ?? {}) };
      if (name) names[id] = name;
      else delete names[id];
      return { ...l, names };
    });

  // Each terminal's tab, for the Claude activity in the tab bar.
  const tabOf = (ptyId: string) => {
    const t = layout?.tabs.find((x) =>
      x.term ? leaves(x.term).includes(ptyId) : x.id === ptyId || !!x.sideTerms?.includes(ptyId) || x.projects.some((p) => projectTermId(x.id, p) === ptyId),
    );
    return t ? { id: t.id, name: tabName(t, byPath) } : null;
  };
  const fullscreen = useFullscreen();
  const claude = useClaudeTabs(tabOf, layout?.active ?? null);
  const activityOn = useSetting("activity");

  // Reminders on tasks: the open ones, soonest first, for the sidebar; a due one not shown
  // yet gets a macOS notification (checked every 20 s) and is marked as notified.
  const reminders = (layout?.tabs ?? []).flatMap((t) =>
    (t.tasks ?? []).filter((k) => k.remind && k.col !== "done" && k.col !== "archive").map((k) => ({ tab: t.id, task: k })),
  ).sort((a, b) => a.task.remind!.localeCompare(b.task.remind!));
  const remindersRef = useRef(reminders);
  remindersRef.current = reminders;
  useEffect(() => {
    const check = () => {
      const now = new Date().toISOString();
      const due = remindersRef.current.filter((r) => !r.task.notified && r.task.remind! <= now);
      if (due.length === 0) return;
      for (const r of due) api.notify("Fusion reminder", r.task.title).catch(console.error);
      const ids = new Set(due.map((r) => r.task.id));
      update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.tasks?.some((k) => ids.has(k.id)) ? { ...t, tasks: t.tasks.map((k) => (ids.has(k.id) ? { ...k, notified: true } : k)) } : t)) }));
    };
    check();
    const timer = setInterval(check, 20_000);
    return () => clearInterval(timer);
    // update only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!layout) return <div className="h-full" data-tauri-drag-region />;

  // The pinned tabs, for the sidebar (and its folded rail).
  const pinned: PinnedTab[] = layout.tabs
              .filter((t) => t.pinned === true)
              .map((t) => ({
                id: t.id,
                kind: t.kind,
                icon: t.icon,
                // A text tab not renamed is "Notes" here (its first line can be anything).
                name: t.kind === "note" && !t.name ? "Notes" : tabName(t, byPath),
                claude: activityOn ? (claude.working.some((w) => w.id === t.id) ? "busy" : claude.done.some((d) => d.id === t.id) ? "done" : null) : null,
              }));

  const fallback = (path: string): Project => ({ name: baseName(path), path });

  return (
    <SessionNames.Provider value={{ names: layout.names ?? {}, rename: renameSession }}>
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      {/* The gap left of the blocks: less than the right one (12px), as the dark sidebar or its
          rail beside it makes it look wider. */}
      {/* Full screen: a band at the top, where macOS slides in its strip (with the traffic
          lights), so the strip covers no tab. A still gradient, no animation. */}
      {fullscreen && (
        <div className="fixed inset-x-0 top-0 h-[30px] overflow-hidden">
          <div className="absolute inset-0" style={{ background: band("top") }} />
        </div>
      )}
      {/* The footer, right of the open sidebar: its animation runs always, calm and white, and
          bright in Claude's colours while claude works in some tab. */}
      <div className={["fixed bottom-0 right-0 h-[30px] overflow-hidden", sidebar ? "left-64" : "left-0"].join(" ")}>
        <div className="absolute inset-0" style={{ background: band("bottom") }} />
        {/* A shorter fade than the background's: no hard edge, the sparks still bright. */}
        {activityOn && (
          <div className="absolute inset-0" style={soft("bottom", 45)}>
            <TopLineActivity on={claude.working.length > 0} />
          </div>
        )}
      </div>
      <div className="flex h-full" style={{ "--gap-left": "8px", paddingTop: fullscreen ? 30 : 0 } as React.CSSProperties}>
        {sidebar ? (
          <Sidebar
            projects={projects}
            home={home}
            onFold={() => setSidebar(false)}
            onClone={() => setCloning(true)}
            onAddFolder={addFolder}
            onImport={() => setImporting(true)}
            onSettings={() => setSettings(true)}
            reminders={reminders}
            onPickTab={pickTab}
            pinned={pinned}
            activeTab={layout.active}
            onUnpin={(id) => pinTab(id, null)}
            onIcon={setTabIcon}
            onRemove={removeProjects}
            onOpen={(paths) => newTab(paths)}
            groups={layout.groups ?? []}
            onGroups={(groups) => update((l) => ({ ...l, groups }))}
            sets={
              (layout.sets?.length ?? 0) > 0 && (
                <TabSets
                  sets={layout.sets!}
                  openIds={new Set(layout.tabs.map((t) => t.id))}
                  onOpen={openSet}
                  onCloseSet={closeSet}
                  onEdit={setSetDialog}
                  onNew={() => setSetDialog("new")}
                />
              )
            }
          />
        ) : null}
        {/* The footer is under this side only: the open sidebar runs to the window's bottom. */}
        <div className="flex min-w-0 flex-1 flex-col pb-[30px]">
          <TabBar
            railed={!sidebar}
            lights={!sidebar && !fullscreen}
            tabs={layout.tabs}
            active={layout.active}
            byPath={byPath}
            onPick={pickTab}
            onClose={closeTab}
            onPin={pinTab}
            onNew={() => newTab()}
            onNewTerm={newTermTab}
            onNewNote={newNoteTab}
            onNewTasks={newTasksTab}
            onRename={renameTab}
            onSaveSet={() => setSetDialog("new")}
            inSidebar={new Set(pinned.map((t) => t.id))}
            busy={activityOn ? new Set(claude.working.map((t) => t.id)) : undefined}
            finished={activityOn ? new Set(claude.done.map((t) => t.id)) : undefined}
            // The activity runs in the terminal's header, or along the top band in full screen.
            activity={null}
          />
          {/* Folded, the sidebar is a slim rail of icons left of the blocks, under the tab bar
              (the window's traffic lights stay in the tab bar's strip). */}
          <div className="flex min-h-0 flex-1">
          {!sidebar && (
            <SidebarRail
              onUnfold={() => setSidebar(true)}
              onSettings={() => setSettings(true)}
              onIcon={setTabIcon}
              pinned={pinned}
              activeTab={layout.active}
              onPickTab={pickTab}
              reminders={reminders}
            />
          )}
          <div className="relative min-h-0 flex-1">
            {layout.tabs.map((t) =>
              t.kind === "terminal" && t.term ? (
                <TermTab
                  key={t.id}
                  tab={t}
                  active={t.id === layout.active}
                  onChange={(term) => setTerm(t.id, term)}
                  // A pinned terminal tab keeps going: its last pane closed, a new shell.
                  onEmpty={() => (t.pinned ? setTerm(t.id, leaf()) : closeTab(t.id))}
                />
              ) : t.kind === "tasks" ? (
                <TasksTab key={t.id} tab={t} active={t.id === layout.active} onTasks={(tasks) => setTasks(t.id, tasks)} />
              ) : t.kind === "note" ? (
                <NoteTab key={t.id} tab={t} active={t.id === layout.active} onText={(text) => setText(t.id, text)} />
              ) : (
              <Workspace
                key={t.id}
                tab={t}
                name={tabName(t, byPath)}
                projects={t.projects.map((p) => byPath.get(p) ?? fallback(p))}
                active={t.id === layout.active}
                split={t.split ?? layout.split}
                onSplit={(split) => update((l) => ({ ...l, tabs: l.tabs.map((x) => (x.id === t.id ? { ...x, split } : x)) }))}
                onRemove={(path) => removeFromTab(t.id, path)}
                onWidths={(widths) => update((l) => ({ ...l, tabs: l.tabs.map((x) => (x.id === t.id ? { ...x, widths } : x)) }))}
                onSideTerms={(sideTerms) => update((l) => ({ ...l, tabs: l.tabs.map((x) => (x.id === t.id ? { ...x, sideTerms } : x)) }))}
                onFile={(path, file) => update((l) => ({ ...l, tabs: l.tabs.map((x) => (x.id === t.id ? { ...x, files: { ...x.files, [path]: file } } : x)) }))}
              />
              ),
            )}
            {layout.tabs.length === 0 && <Start />}
          </div>
          </div>
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && <ProjectCard project={dragging} home={home} overlay />}
        {draggingTab && <TabGhost name={tabName(layout.tabs.find((t) => t.id === draggingTab) ?? { id: "", projects: [] }, byPath)} />}
        {draggingGroup && <GroupGhost group={(layout.groups ?? []).find((g) => g.id === draggingGroup)} />}
      </DragOverlay>
      {palette && (
        <TabPalette
          tabs={layout.tabs}
          active={layout.active}
          byPath={byPath}
          projects={projects}
          onPick={pickTab}
          onOpen={(path) => newTab([path])}
          sets={layout.sets ?? []}
          onOpenSet={openSet}
          onClose={() => setPalette(false)}
        />
      )}
      {setDialog && (
        <SetDialog
          tabs={layout.tabs}
          byPath={byPath}
          sets={layout.sets ?? []}
          set={layout.sets?.find((x) => x.id === setDialog)}
          onSave={saveSet}
          onDelete={setDialog !== "new" ? () => deleteSet(setDialog) : undefined}
          onClose={() => setSetDialog(null)}
        />
      )}
      {importing && <ImportDialog open onClose={() => setImporting(false)} onProject={(p) => addProject(p, false)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
      {quickTask && (
        <QuickTask
          boards={layout.tabs.filter((t) => t.kind === "tasks").map((t) => ({ id: t.id, name: tabName(t, byPath) }))}
          onAdd={addTask}
          onClose={() => setQuickTask(false)}
        />
      )}
      <CloneDialog open={cloning} canAddToTab={!!layout.active} onClose={() => setCloning(false)} onDone={addProject} />
    </DndContext>
    </SessionNames.Provider>
  );
}

/** No tabs yet: the whole area takes a dropped project and makes the first tab. */
function Start() {
  const { isOver, setNodeRef } = useDroppable({ id: "newtab:start" });
  return (
    <div className="absolute inset-0 px-3 pb-3">
      <div
        ref={setNodeRef}
        className={[
          "flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center transition",
          isOver ? "border-accent/70 bg-accent/5" : "border-white/[0.26]",
        ].join(" ")}
      >
        <Icon name="spark" className="h-6 w-6 text-muted" />
        <span className="font-mono text-sm text-muted">drag projects here to make a mix</span>
        <span className="max-w-sm text-[12px] leading-relaxed text-faint">
          Each tab mixes some projects: a pane for each, one terminal under them. Claude in that terminal sees only the projects in the tab.
        </span>
      </div>
    </div>
  );
}

/** The tab under the pointer while it moves. */
function TabGhost({ name }: { name: string }) {
  return (
    <div className="flex h-7 w-max items-center rounded-full bg-panel px-3.5 text-[13px] font-medium text-white shadow-float ring-1 ring-inset ring-white/50">
      {name}
    </div>
  );
}

/** The group header under the pointer while it moves. */
function GroupGhost({ group }: { group?: ProjectGroup }) {
  if (!group) return null;
  return (
    <div className="flex h-[26px] w-max items-center gap-1.5 rounded-md bg-card px-2 shadow-float ring-1 ring-inset ring-white/50">
      <span className="flex h-[18px] min-w-[18px] items-center rounded-full px-2 text-[12px] font-semibold text-black" style={{ background: group.color }}>
        {group.name}
      </span>
      <span className="font-mono text-[11px] text-muted">{group.paths.length}</span>
    </div>
  );
}

/** A tab that closes: each set that has it keeps it as it is now. */
function keepInSets(sets: Layout["sets"], tab: Tab | undefined) {
  if (!sets || !tab) return sets;
  return sets.map((x) => (x.tabs.some((t) => t.id === tab.id) ? { ...x, tabs: x.tabs.map((t) => (t.id === tab.id ? tab : t)) } : x));
}
