import { useEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { homeDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "./api";
import type { Layout, Project, Tab } from "./types";
import { baseName, tabName } from "./lib/names";
import { ProjectCard, Sidebar } from "./components/Sidebar";
import { TabBar } from "./components/TabBar";
import { Workspace } from "./components/Workspace";
import { CloneDialog } from "./components/CloneDialog";
import { ImportDialog } from "./components/ImportDialog";
import { TermTab } from "./components/TermTab";
import { SessionNames } from "./components/SessionName";
import { leaf, leaves } from "./lib/splits";
import { setSaved } from "./lib/restore";
import { projectTermId } from "./lib/projectTerm";
import { Icon } from "./components/Icons";

const EMPTY: Layout = { tabs: [], active: null, split: 0.6 };
const SIDEBAR_KEY = "fusion.sidebar";

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [home, setHome] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Project | null>(null);
  const [draggingTab, setDraggingTab] = useState<string | null>(null);
  const [cloning, setCloning] = useState(false);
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
      const live = await api.ptyStates().catch(() => null);
      if (!live) return;
      setLayout((l) => {
        if (!l) return l;
        const ids = new Set(l.tabs.flatMap((t) => (t.term ? leaves(t.term) : [t.id, ...t.projects.map((p) => projectTermId(t.id, p))])));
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

  const newTab = (paths: string[] = []) =>
    update((l) => {
      const id = crypto.randomUUID();
      return { ...l, active: id, tabs: [...l.tabs, { id, projects: paths }] };
    });
  /** A tab of plain shells, split as iTerm splits them. */
  const newTermTab = () =>
    update((l) => {
      const id = crypto.randomUUID();
      return { ...l, active: id, tabs: [...l.tabs, { id, kind: "terminal", term: leaf(), projects: [] }] };
    });
  // A terminal tab takes no projects: a project dropped on it is ignored.
  const addToTab = (id: string, path: string) =>
    update((l) => {
      const tab = l.tabs.find((t) => t.id === id);
      if (!tab || tab.kind === "terminal") return l;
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
  const closeTab = (id: string) => {
    const tab = layout?.tabs.find((t) => t.id === id);
    if (tab?.term) leaves(tab.term).forEach((p) => api.ptyKill(p).catch(() => {}));
    tab?.projects.forEach((p) => api.ptyKill(projectTermId(tab.id, p)).catch(() => {}));
    api.tabClose(id).catch(console.error);
    update((l) => {
      const i = l.tabs.findIndex((t) => t.id === id);
      const tabs = l.tabs.filter((t) => t.id !== id);
      const active = l.active === id ? (tabs[Math.max(0, i - 1)]?.id ?? null) : l.active;
      return { ...l, tabs, active };
    });
  };
  const renameTab = (id: string, name: string) =>
    update((l) => ({ ...l, tabs: l.tabs.map((t) => (t.id === id ? { ...t, name: name || undefined } : t)) }));

  const addProject = (p: Project, toTab: boolean) => {
    setProjects((list) => (list.some((q) => q.path === p.path) ? list : [...list, p].sort((a, b) => a.name.localeCompare(b.name))));
    if (toTab && layout?.active) addToTab(layout.active, p.path);
  };
  // Out of Fusion, out of every tab that has it (its pane and its project terminal go); the
  // folder stays on disk.
  const removeProject = (p: Project) => {
    api.projectRemove(p.path).catch(console.error);
    setProjects((list) => list.filter((q) => q.path !== p.path));
    for (const t of layout?.tabs ?? []) if (t.projects.includes(p.path)) removeFromTab(t.id, p.path);
  };
  const addFolder = async () => {
    const dir = await open({ directory: true });
    if (typeof dir === "string") addProject(await api.projectAdd(dir), false);
  };

  const addFolderRef = useRef(addFolder);
  addFolderRef.current = addFolder;
  // ⌘⇧C: clone a repo. ⌘O: add a folder. ⌘T: new tab (⌘⇧T: terminal tab). ⌘1…⌘9: go to a tab. [: show or hide the projects.
  // (⌘+ / ⌘- / ⌘0 change the font of the focused terminal or editor: lib/fontSize.)
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA"].includes(target.tagName) || !!target.closest(".cm-editor, .xterm"));
      if (e.metaKey && e.shiftKey && e.code === "KeyC") {
        e.preventDefault();
        setCloning(true);
      } else if (e.metaKey && !e.shiftKey && e.code === "KeyO") {
        e.preventDefault();
        addFolderRef.current();
      } else if (e.metaKey && e.code === "KeyT") {
        e.preventDefault();
        if (e.shiftKey) newTermTab();
        else newTab();
      } else if (e.metaKey && /^[1-9]$/.test(e.key)) {
        const t = layoutRef.current?.tabs[Number(e.key) - 1];
        if (t) {
          e.preventDefault();
          update((l) => ({ ...l, active: t.id }));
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
  };
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    setDraggingTab(null);
    const over = String(e.over?.id ?? "");
    // A tab dropped on another: it goes before it, or after it when let go on its right half.
    const tabId: string | undefined = e.active.data.current?.tabId;
    if (tabId) {
      const target = over.startsWith("tab:") ? over.slice(4) : null;
      const moved = e.active.rect.current.translated;
      if (!target || target === tabId || !moved || !e.over) return;
      const after = moved.left + moved.width / 2 > e.over.rect.left + e.over.rect.width / 2;
      update((l) => {
        const tab = l.tabs.find((t) => t.id === tabId)!;
        const rest = l.tabs.filter((t) => t.id !== tabId);
        const at = rest.findIndex((t) => t.id === target) + (after ? 1 : 0);
        return { ...l, tabs: [...rest.slice(0, at), tab, ...rest.slice(at)] };
      });
      return;
    }
    const path: string | undefined = e.active.data.current?.path;
    if (!path || !over) return;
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

  if (!layout) return <div className="h-full" data-tauri-drag-region />;

  const fallback = (path: string): Project => ({ name: baseName(path), path });

  return (
    <SessionNames.Provider value={{ names: layout.names ?? {}, rename: renameSession }}>
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="flex h-full">
        {sidebar && (
          <Sidebar
            projects={projects}
            home={home}
            onFold={() => setSidebar(false)}
            onClone={() => setCloning(true)}
            onAddFolder={addFolder}
            onImport={() => setImporting(true)}
            onRemove={removeProject}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <TabBar
            tabs={layout.tabs}
            active={layout.active}
            byPath={byPath}
            sidebarOpen={sidebar}
            onUnfold={() => setSidebar(true)}
            onPick={(id) => update((l) => ({ ...l, active: id }))}
            onClose={closeTab}
            onNew={() => newTab()}
            onNewTerm={newTermTab}
            onRename={renameTab}
          />
          <div className="relative min-h-0 flex-1">
            {layout.tabs.map((t) =>
              t.kind === "terminal" && t.term ? (
                <TermTab
                  key={t.id}
                  tab={t}
                  active={t.id === layout.active}
                  onChange={(term) => setTerm(t.id, term)}
                  onEmpty={() => closeTab(t.id)}
                />
              ) : (
              <Workspace
                key={t.id}
                tab={t}
                name={tabName(t, byPath)}
                projects={t.projects.map((p) => byPath.get(p) ?? fallback(p))}
                active={t.id === layout.active}
                split={layout.split}
                onSplit={(split) => update((l) => ({ ...l, split }))}
                onRemove={(path) => removeFromTab(t.id, path)}
                onWidths={(widths) => update((l) => ({ ...l, tabs: l.tabs.map((x) => (x.id === t.id ? { ...x, widths } : x)) }))}
              />
              ),
            )}
            {layout.tabs.length === 0 && <Start />}
          </div>
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && <ProjectCard project={dragging} home={home} overlay />}
        {draggingTab && <TabGhost name={tabName(layout.tabs.find((t) => t.id === draggingTab) ?? { id: "", projects: [] }, byPath)} />}
      </DragOverlay>
      {importing && <ImportDialog open onClose={() => setImporting(false)} onProject={(p) => addProject(p, false)} />}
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
