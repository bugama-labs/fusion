import { useEffect, useState } from "react";
import type { Project, Tab, TabSet } from "../types";
import { tabName } from "../lib/names";
import { Icon } from "./Icons";

/** Saving a set of tabs (`set` unset), or changing one: its name and which tabs it has. The
 *  open tabs are listed, and a changed set's closed tabs too; Enter saves. A new set with the
 *  name of one already saved updates that one. */
export function SetDialog({
  tabs,
  byPath,
  sets,
  set,
  onSave,
  onDelete,
  onClose,
}: {
  tabs: Tab[];
  byPath: Map<string, Project>;
  sets: TabSet[];
  set?: TabSet;
  onSave: (name: string, ids: string[], setId?: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const open = new Set(tabs.map((t) => t.id));
  const list = [...tabs, ...(set?.tabs.filter((t) => !open.has(t.id)) ?? [])];
  const [name, setName] = useState(set?.name ?? "");
  // A new set: every open tab; a set being changed: the tabs it has.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(set ? set.tabs.map((t) => t.id) : tabs.map((t) => t.id)));
  const n = name.trim();
  const same = !set && sets.find((x) => x.name.toLowerCase() === n.toLowerCase());
  const ids = list.map((t) => t.id).filter((id) => picked.has(id));
  const save = () => {
    if (!n || ids.length === 0) return;
    onSave(n, ids, set?.id);
    onClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="fixed inset-0 z-[60]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette-glass palette-in absolute left-1/2 top-[14%] flex w-[min(460px,calc(100vw-32px))] -translate-x-1/2 flex-col gap-2.5 rounded-2xl p-3">
        <div className="flex items-center gap-2.5 px-1">
          <Icon name="stack" className="h-4 w-4 text-white/45" />
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            placeholder="Name of the set, e.g. Win VM on-demand"
            spellCheck={false}
            className="h-9 min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-white/35"
          />
          <span className="shrink-0 text-[11px] text-white/35">↩ save · esc</span>
        </div>
        <div className="palette-rule" />
        <div className="flex max-h-[300px] flex-col overflow-y-auto px-0.5">
          {list.map((t) => (
            <label key={t.id} className="flex cursor-default items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-text hover:bg-white/[0.06]">
              <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} className="accent-white" />
              <Icon name={t.kind ?? "spark"} className="h-3.5 w-3.5 shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate">{tabName(t, byPath)}</span>
              {!open.has(t.id) && <span className="shrink-0 text-[11px] text-faint">closed</span>}
            </label>
          ))}
          {list.length === 0 && <span className="px-2 py-1.5 text-[12px] text-muted">No tab is open.</span>}
        </div>
        <div className="flex items-center gap-2 px-1">
          {onDelete && (
            <button
              onClick={() => {
                onDelete();
                onClose();
              }}
              title="The set goes; its open tabs stay open"
              className="glass-btn glass-btn-danger h-[28px] rounded-full px-3 text-[12.5px]"
            >
              Delete set
            </button>
          )}
          <span className="ml-auto text-[11.5px] text-white/40">
            {same ? `Updates “${same.name}”` : `${ids.length} tab${ids.length === 1 ? "" : "s"}`}
          </span>
          <button onClick={save} disabled={!n || ids.length === 0} className="glass-btn glass-btn-main h-[28px] rounded-full px-4 text-[12.5px] font-medium">
            {set || same ? "Update" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The saved sets, in the sidebar. A click opens a set's tabs (or goes to them); × on an open
 *  set closes its tabs, kept as they are; ⋯ changes the set. */
export function TabSets({
  sets,
  openIds,
  onOpen,
  onCloseSet,
  onEdit,
  onNew,
}: {
  sets: TabSet[];
  openIds: Set<string>;
  onOpen: (id: string) => void;
  onCloseSet: (id: string) => void;
  onEdit: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center px-1">
        <span className="flex-1 text-[11px] font-bold uppercase tracking-[0.04em] text-muted">Sets</span>
        <button onClick={onNew} title="Save the open tabs as a set" className="rounded p-0.5 text-muted hover:bg-white/[0.1] hover:text-fg">
          <Icon name="plus" className="h-3.5 w-3.5" />
        </button>
      </div>
      {sets.map((s) => {
        const on = s.tabs.filter((t) => openIds.has(t.id)).length;
        return (
          <div
            key={s.id}
            onClick={() => onOpen(s.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              onEdit(s.id);
            }}
            title={on ? `${on} of ${s.tabs.length} tabs open` : `Open its ${s.tabs.length} tab${s.tabs.length === 1 ? "" : "s"}`}
            className={["group flex h-[30px] min-w-0 cursor-default items-center gap-2.5 rounded-md px-2 text-[13px] hover:bg-hover", on ? "text-fg" : "text-muted"].join(" ")}
          >
            <Icon name="stack" className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="shrink-0 font-mono text-[11px] text-faint group-hover:hidden">{on ? `${on}/${s.tabs.length}` : s.tabs.length}</span>
            <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(s.id);
                }}
                title="Change the set"
                className="rounded p-0.5 text-faint hover:bg-white/[0.1] hover:text-fg"
              >
                <Icon name="more" className="h-3 w-3" />
              </button>
              {on > 0 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseSet(s.id);
                  }}
                  title="Close its tabs (the set keeps them)"
                  className="rounded p-0.5 text-faint hover:bg-white/[0.1] hover:text-fg"
                >
                  <Icon name="close" className="h-3 w-3" />
                </button>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
