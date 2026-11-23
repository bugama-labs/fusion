import { useState } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { Project, Tab } from "../types";
import { tabName } from "../lib/names";
import { useFullscreen } from "../lib/fullscreen";
import { Icon } from "./Icons";
import { HowItWorks } from "./HowItWorks";

interface Props {
  tabs: Tab[];
  active: string | null;
  byPath: Map<string, Project>;
  sidebarOpen: boolean;
  onUnfold: () => void;
  onPick: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  onNewTerm: () => void;
  onRename: (id: string, name: string) => void;
}

/** The mixes, as pills on one track. Each pill and the + take a dropped project.
 *  The open tab has a white edge, as its blocks have. */
export function TabBar({ tabs, active, byPath, sidebarOpen, onUnfold, onPick, onClose, onNew, onNewTerm, onRename }: Props) {
  const fullscreen = useFullscreen();
  return (
    <div
      data-tauri-drag-region
      // The left edge lines up with the blocks below (Workspace p-1.5), except where the
      // window's traffic lights are: sidebar folded and not full screen.
      className={["flex h-[52px] shrink-0 items-center gap-3 pr-1.5", sidebarOpen || fullscreen ? "pl-1.5" : "pl-[84px]"].join(" ")}
    >
      {!sidebarOpen && (
        <button onClick={onUnfold} title="Show projects  [" className="rounded-md p-1.5 text-white/50 hover:bg-hover hover:text-fg">
          <Icon name="chevrons" className="h-3.5 w-3.5" />
        </button>
      )}
      <div className="lg-glass flex h-9 min-w-0 items-center gap-1 overflow-x-auto rounded-full p-1">
        {tabs.map((t, i) => (
          <TabPill
            key={t.id}
            tab={t}
            index={i}
            name={tabName(t, byPath)}
            on={t.id === active}
            onPick={() => onPick(t.id)}
            onClose={() => onClose(t.id)}
            onRename={(n) => onRename(t.id, n)}
          />
        ))}
        <NewTabPill onClick={onNew} />
        <button
          onClick={onNewTerm}
          title="New terminal tab  ⌘⇧T · split with ⌘D and ⌘⇧D"
          className="flex h-7 shrink-0 items-center rounded-full px-2.5 text-white/50 transition hover:text-white"
        >
          <Icon name="terminal" className="h-3.5 w-3.5" />
        </button>
      </div>
      <span className="ml-auto pl-3">
        <HowItWorks />
      </span>
    </div>
  );
}

function TabPill({
  tab,
  index,
  name,
  on,
  onPick,
  onClose,
  onRename,
}: {
  tab: Tab;
  index: number;
  name: string;
  on: boolean;
  onPick: () => void;
  onClose: () => void;
  onRename: (name: string) => void;
}) {
  // A drop target (a project, or another tab to put beside it) and draggable (to move it).
  const { isOver, setNodeRef: setDrop } = useDroppable({ id: `tab:${tab.id}` });
  const { attributes, listeners, setNodeRef: setDrag, isDragging } = useDraggable({ id: `tabdrag:${tab.id}`, data: { tabId: tab.id } });
  const setNodeRef = (el: HTMLElement | null) => {
    setDrop(el);
    setDrag(el);
  };
  const [editing, setEditing] = useState(false);
  // The open tab: a dark pill with a white edge, as its blocks have.
  const style = on ? { boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,0.6), 0 2px 8px rgba(0,0,0,0.35)" } : undefined;
  return (
    <div
      ref={setNodeRef}
      {...(editing ? {} : { ...attributes, ...listeners })}
      onClick={onPick}
      onDoubleClick={() => setEditing(true)}
      title={index < 9 ? `⌘${index + 1} · drag to move · double-click to rename` : "Drag to move · double-click to rename"}
      style={isOver ? undefined : style}
      className={[
        "group relative flex h-7 shrink-0 cursor-default items-center gap-2 rounded-full border pl-3.5 pr-1.5 text-[13px] font-medium tracking-[-0.01em] transition-colors duration-300",
        on ? "border-transparent bg-panel text-white" : "border-transparent text-white/60 hover:text-white/90",
        isOver ? "bg-accent/15 text-white ring-1 ring-inset ring-accent/70" : "",
        isDragging ? "opacity-40" : "",
      ].join(" ")}
    >
      {editing ? (
        <input
          autoFocus
          defaultValue={tab.name ?? ""}
          placeholder={name}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            onRename(e.currentTarget.value.trim());
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setEditing(false);
          }}
          className="w-40 bg-transparent text-white outline-none placeholder:text-white/40"
        />
      ) : (
        <span className="max-w-[260px] truncate">{name}</span>
      )}
      {tab.kind !== "terminal" && (
        <span className="rounded-full bg-white/[0.08] px-1.5 font-mono text-[10.5px] text-white/60">{tab.projects.length}</span>
      )}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        title="Close tab"
        className="rounded-full p-0.5 text-white/40 opacity-0 hover:bg-white/10 hover:text-white group-hover:opacity-100"
      >
        <Icon name="close" className="h-3 w-3" />
      </button>
    </div>
  );
}

function NewTabPill({ onClick }: { onClick: () => void }) {
  const { isOver, setNodeRef } = useDroppable({ id: "newtab" });
  return (
    <button
      ref={setNodeRef}
      onClick={onClick}
      title="New tab  ⌘T · drop a project here for a new mix"
      className={[
        "flex h-7 shrink-0 items-center rounded-full px-2.5 text-white/50 transition hover:text-white",
        isOver ? "bg-accent/15 text-white ring-1 ring-inset ring-accent/70" : "",
      ].join(" ")}
    >
      <Icon name="plus" className="h-3.5 w-3.5" />
    </button>
  );
}
