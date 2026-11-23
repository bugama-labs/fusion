import { useState } from "react";
import { useDraggable } from "@dnd-kit/core";
import type { Project } from "../types";
import { tildify } from "../lib/names";
import { Icon, Wordmark } from "./Icons";

interface Props {
  projects: Project[];
  home: string | null;
  onFold: () => void;
  onClone: () => void;
  onAddFolder: () => void;
}

/** The checkouts. Drag one onto a tab, onto the open tab's panes, or onto + for a new tab. */
export function Sidebar({ projects, home, onFold, onClone, onAddFolder }: Props) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const shown = t ? projects.filter((p) => `${p.name} ${p.path}`.toLowerCase().includes(t)) : projects;

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-white/[0.12] bg-panel/80">
      {/* The window's traffic lights sit in this strip; it also drags the window. */}
      <div data-tauri-drag-region className="flex h-[52px] shrink-0 items-center justify-end px-3">
        <button
          onClick={onFold}
          title="Hide projects  ["
          className="rounded-md p-1.5 text-white/40 hover:bg-hover hover:text-fg"
        >
          <Icon name="chevrons" className="h-3.5 w-3.5 rotate-180" />
        </button>
      </div>
      <div className="px-4 pb-4">
        <Wordmark />
      </div>
      {/* The section header, as VS Code's Explorer has it: the name, then its actions. */}
      <div className="group/head flex h-[22px] items-center gap-1 pl-4 pr-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-text">Projects</span>
        <span className="font-mono text-[11px] text-muted">{projects.length}</span>
        <span className="ml-auto flex items-center gap-0.5">
          <HeadButton icon="clone" title="Clone Repository…  ⌘⇧C" onClick={onClone} />
          <HeadButton icon="folderPlus" title="Add Folder…  ⌘O" onClick={onAddFolder} />
        </span>
      </div>
      {projects.length > 0 && (
        <div className="px-3 pb-1.5 pt-1">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter"
            spellCheck={false}
            className="h-[26px] w-full rounded-[4px] border border-[#3c3c3c] bg-[#313131] px-2 text-[13px] text-text placeholder:text-[#989898] focus:border-[#0078d4] focus:outline-none"
          />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2">
        {shown.map((p) => (
          <DraggableProject key={p.path} project={p} home={home} />
        ))}
        {projects.length === 0 && (
          // No projects: VS Code's empty Explorer, a line of text and two full-width buttons.
          <div className="flex flex-col gap-3 px-3 pt-2 text-[13px] leading-relaxed text-text">
            <p>No projects yet. Clone a repository, or add a folder that is already on this Mac.</p>
            <button onClick={onClone} className="h-[26px] rounded-[4px] bg-[#0078d4] text-[13px] text-white hover:bg-[#026ec1]">
              Clone Repository
            </button>
            <button onClick={onAddFolder} className="h-[26px] rounded-[4px] bg-[#313131] text-[13px] text-text hover:bg-[#3c3c3c]">
              Add Folder
            </button>
          </div>
        )}
        {projects.length > 0 && shown.length === 0 && (
          <p className="px-2 pt-2 text-[13px] text-muted">No project matches “{q.trim()}”.</p>
        )}
      </div>
    </aside>
  );
}

/** A section action: an icon only, its name in the tooltip, as in VS Code. */
function HeadButton({ icon, title, onClick }: { icon: "clone" | "folderPlus"; title: string; onClick: () => void }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className="flex h-[22px] w-[22px] items-center justify-center rounded-[4px] text-text hover:bg-[#2a2d2e]">
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

function DraggableProject({ project, home }: { project: Project; home: string | null }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `project:${project.path}`,
    data: { path: project.path },
  });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={isDragging ? "opacity-40" : ""}>
      <ProjectCard project={project} home={home} />
    </div>
  );
}

export function ProjectCard({ project, home, overlay }: { project: Project; home: string | null; overlay?: boolean }) {
  return (
    <div
      className={[
        "group cursor-grab select-none rounded-lg px-3 py-2 transition-all duration-200 active:cursor-grabbing",
        overlay
          ? "w-60 bg-card shadow-float ring-1 ring-inset ring-accent/50"
          : "hover:-translate-y-px hover:bg-hover hover:shadow-card",
      ].join(" ")}
    >
      <div className="flex items-center gap-2">
        <span className="truncate text-[13px] text-text">{project.name}</span>
      </div>
      <div className="truncate text-[12px] text-muted">{tildify(project.path, home)}</div>
    </div>
  );
}
