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
  onImport: () => void;
  /** Removes a project from Fusion (and from the tabs that have it); its folder stays. */
  onRemove: (p: Project) => void;
}

/** The checkouts. Drag one onto a tab, onto the open tab's panes, or onto + for a new tab. */
export function Sidebar({ projects, home, onFold, onClone, onAddFolder, onImport, onRemove }: Props) {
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
      <div className="px-4 pb-8">
        <Wordmark />
      </div>
      {/* The section header, as VS Code's Explorer has it: the name, then its actions. */}
      <div className="group/head flex h-[22px] items-center gap-1 pl-4 pr-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-text">Projects</span>
        <span className="font-mono text-[11px] text-muted">{projects.length}</span>
        <span className="ml-auto flex items-center gap-0.5">
          <HeadButton icon="github" title="Import from GitHub…  pick repos of an org" onClick={onImport} />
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
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2.5 pb-2">
        {shown.map((p) => (
          <DraggableProject key={p.path} project={p} home={home} onRemove={() => onRemove(p)} />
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
            <button onClick={onImport} className="h-[26px] rounded-[4px] bg-[#313131] text-[13px] text-text hover:bg-[#3c3c3c]">
              Import from GitHub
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
function HeadButton({ icon, title, onClick }: { icon: "clone" | "folderPlus" | "github"; title: string; onClick: () => void }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className="flex h-[22px] w-[22px] items-center justify-center rounded-[4px] text-text hover:bg-[#2a2d2e]">
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

function DraggableProject({ project, home, onRemove }: { project: Project; home: string | null; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `project:${project.path}`,
    data: { path: project.path },
  });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={isDragging ? "opacity-40" : ""}>
      <ProjectCard project={project} home={home} onRemove={onRemove} />
    </div>
  );
}

export function ProjectCard({ project, home, overlay, onRemove }: { project: Project; home: string | null; overlay?: boolean; onRemove?: () => void }) {
  return (
    <div
      className={[
        // Each project is a block of its own, like a button: a border that lights up on hover,
        // a little press while it is held.
        "group cursor-grab select-none rounded-md border px-2.5 py-1.5 transition-colors duration-150 active:cursor-grabbing",
        overlay
          ? "w-60 border-white/50 bg-card shadow-float"
          : "border-[#2b2b2b] bg-[#141518] hover:border-[#454850] hover:bg-[#1b1c20] active:scale-[0.985]",
      ].join(" ")}
    >
      <div className="flex items-center gap-2">
        <span title={tildify(project.path, home)} className="truncate text-[13px] leading-[18px] text-text">{project.name}</span>
        {onRemove && (
          <button
            // The press must not start a drag of the card.
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            title="Remove from Fusion (the folder stays on disk)"
            aria-label={`Remove ${project.name} from Fusion`}
            className="ml-auto shrink-0 rounded p-0.5 text-faint opacity-0 hover:bg-white/10 hover:text-fg group-hover:opacity-100"
          >
            <Icon name="close" className="h-3 w-3" />
          </button>
        )}
      </div>
      {/* The path opens only on hover, after a moment: a pass of the mouse leaves the list still. */}
      <div
        className={[
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
          overlay ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0 group-hover:grid-rows-[1fr] group-hover:opacity-100 group-hover:delay-300",
        ].join(" ")}
      >
        <div className="overflow-hidden truncate text-[11.5px] leading-[15px] text-muted">{tildify(project.path, home)}</div>
      </div>
    </div>
  );
}

