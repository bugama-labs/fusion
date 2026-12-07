import { useEffect, useRef, useState } from "react";
import type { Tab, Task, TaskColumn } from "../types";
import { Icon } from "./Icons";

/** A task's mark: what it reads and its colour. */
export const FLAGS = {
  important: { label: "Important", text: "text-[#f4a93a]", chip: "bg-[#f4a93a]/15 text-[#f4a93a]", bg: "bg-[#f4a93a]" },
  urgent: { label: "Urgent", text: "text-[#f28b82]", chip: "bg-[#f28b82]/15 text-[#f28b82]", bg: "bg-[#f28b82]" },
} as const;

/** The belts, top to bottom: name and colour. */
export const COLUMNS: { id: TaskColumn; title: string; color: string }[] = [
  { id: "todo", title: "To do", color: "#a3a8b4" },
  { id: "doing", title: "In progress", color: "#f4a93a" },
  { id: "done", title: "Done", color: "#6cd17b" },
  // Done cards moved out of the way: kept, out of sight below Done.
  { id: "archive", title: "Archive", color: "#6b6f78" },
  { id: "hold", title: "On hold", color: "#c58af9" },
];

/** "Today 15:30", "Tomorrow 9:00", "Fri 28 Nov 9:00". */
export function remindLabel(iso: string): string {
  const d = new Date(iso);
  if (isNaN(+d)) return "";
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((+day - +today) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days === -1) return `Yesterday ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} ${time}`;
}

/** A tasks tab: four conveyor belts, top to bottom, the cards on them left to right. The box
 *  above To do adds a card; drag a card to another belt or place; double-click to rename it;
 *  the bell sets a reminder (it shows in the sidebar, and macOS notifies when it is due).
 *  The cards are saved with the tabs. */
export function TasksTab({ tab, active, onTasks }: { tab: Tab; active: boolean; onTasks: (tasks: Task[]) => void }) {
  const tasks = tab.tasks ?? [];
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: TaskColumn; before: string | null } | null>(null);

  const [lanes, setLane] = useLaneSizes();
  // The search: only the cards whose name or description has it.
  const [q, setQ] = useState("");
  const find = q.trim().toLowerCase();
  const shown = (t: Task) => !find || `${t.title}\n${t.description ?? ""}`.toLowerCase().includes(find);
  const update = (id: string, patch: Partial<Task>) => onTasks(tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const add = (col: TaskColumn, title: string, description?: string, flag?: Task["flag"]) =>
    onTasks([...tasks, { id: crypto.randomUUID(), title, col, created: new Date().toISOString(), ...(description ? { description } : {}), ...(flag ? { flag } : {}) }]);
  const remove = (id: string) => onTasks(tasks.filter((t) => t.id !== id));
  // A card dropped: onto the belt, before the card under the pointer (or at the end).
  const drop = (col: TaskColumn, before: string | null) => {
    if (!dragging) return;
    const card = tasks.find((t) => t.id === dragging);
    if (!card) return;
    const rest = tasks.filter((t) => t.id !== dragging);
    const moved = { ...card, col, ...(col === "done" && card.col !== "done" && card.col !== "archive" ? { doneAt: new Date().toISOString() } : {}) };
    const at = before ? rest.findIndex((t) => t.id === before) : -1;
    onTasks(at < 0 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)]);
  };

  return (
    <div className={active ? "absolute inset-0" : "hidden"}>
    <div className="absolute inset-0 flex flex-col overflow-y-auto pb-3 pl-[var(--gap-left)] pr-3 pt-1.5">
      {/* In the middle of the page, top to bottom (from the top when it is taller). */}
      <div className="my-auto flex flex-col gap-[34px]">
      <SearchBox value={q} onChange={setQ} found={find ? tasks.filter(shown).length : null} />
      {COLUMNS.map((c) => {
        const cards = tasks.filter((t) => t.col === c.id && shown(t));
        const lane = lanes[c.id] ?? LANE;
        return (
          <section
            key={c.id}
            tabIndex={-1}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              if (over?.col !== c.id || over.before !== null) setOver({ col: c.id, before: null });
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(c.id, over?.col === c.id ? over.before : null);
              setDragging(null);
              setOver(null);
            }}
            // Its own size: full width unless its corner was dragged narrower; in the middle then.
            style={{ width: lane.w ? `${lane.w}px` : "100%", maxWidth: "100%" }}
            className={["group/lane relative shrink-0 self-center overflow-hidden rounded-md tab-edge bg-panel", over?.col === c.id ? "ring-2 ring-white/85" : ""].join(" ")}
          >
            {/* The belt's name on top of it, in the middle: a light in its colour at the left. */}
            <header
              className="relative flex h-9 items-center justify-center gap-2.5 border-b border-[#23252a]"
              style={{ background: `radial-gradient(ellipse 30% 140% at 50% 50%, ${c.color}1f, transparent)` }}
            >
              <span className="absolute bottom-[9px] left-0 top-[9px] w-[3px] rounded-r-[3px]" style={{ background: c.color, boxShadow: `0 0 12px ${c.color}` }} />
              <span className="text-[13px] font-bold text-fg">{c.title}</span>
              <span className="h-3.5 w-px bg-white/[0.18]" />
              <span className="rounded-full px-2 font-mono text-[11px] font-semibold" style={{ color: c.color, background: `${c.color}24` }}>
                {cards.length}
              </span>
            </header>
            <div className="belt overflow-x-auto overflow-y-hidden px-4 py-[18px]">
              <div className="relative z-[1] flex w-max min-w-full items-stretch gap-2.5" style={{ minHeight: lane.h }}>
                {cards.map((t) => (
                  <div
                    key={t.id}
                    className="flex"
                    onDragOver={(e) => {
                      if (!dragging || dragging === t.id) return;
                      e.preventDefault();
                      e.stopPropagation();
                      if (over?.before !== t.id) setOver({ col: c.id, before: t.id });
                    }}
                  >
                    {over?.col === c.id && over.before === t.id && <DropLine />}
                    <Card
                      task={t}
                      col={c.id}
                      dragging={dragging === t.id}
                      onDragStart={() => setDragging(t.id)}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      onChange={(patch) => update(t.id, patch)}
                      onRemove={() => remove(t.id)}
                    />
                  </div>
                ))}
                {over?.col === c.id && over.before === null && dragging && <DropLine />}
                {cards.length === 0 && !dragging && <div className="self-center pl-1 text-[12px] text-faint">{find ? "No match" : "No tasks"}</div>}
              </div>
            </div>
            <LaneCorner lane={lane} onLane={(l) => setLane(c.id, l)} />
          </section>
        );
      })}
      </div>
    </div>
    {/* New tasks start in To do: a round button in the bottom right corner. */}
    <AddButton onAdd={(title, description, flag) => add("todo", title, description, flag)} openAtStart={active && tasks.length === 0} />
    </div>
  );
}

/** A belt's size: its width (none: the whole row) and its cards' height. */
interface Lane {
  w?: number;
  h: number;
}
const LANE: Lane = { h: 120 };
const LANES_KEY = "fusion.taskLanes";

/** Each belt's size, as dragging its corner sets it (kept for all boards, and after a restart). */
function useLaneSizes() {
  const [lanes, setLanes] = useState<Partial<Record<TaskColumn, Lane>>>(() => {
    try {
      return JSON.parse(localStorage.getItem(LANES_KEY) || "{}") ?? {};
    } catch {
      return {};
    }
  });
  const set = (col: TaskColumn, lane: Lane | null) =>
    setLanes((all) => {
      const next = { ...all };
      if (lane) next[col] = lane;
      else delete next[col];
      try {
        localStorage.setItem(LANES_KEY, JSON.stringify(next));
      } catch {
        // Not kept: it still applies now.
      }
      return next;
    });
  return [lanes, set] as const;
}

/** A belt's bottom-right corner: drag it to make the belt narrower or wider, shorter or taller;
 *  a double-click gives it back its first size. */
function LaneCorner({ lane, onLane }: { lane: Lane; onLane: (l: Lane | null) => void }) {
  return (
    <span
      title="Drag to resize this belt · double-click: back to its first size"
      onDoubleClick={() => onLane(null)}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        const row = e.currentTarget.parentElement!.parentElement!.getBoundingClientRect().width;
        const x0 = e.clientX;
        const y0 = e.clientY;
        const w0 = box.width;
        const h0 = lane.h;
        // Narrowed in the middle, so the corner moves half as far as the width changes.
        const move = (m: MouseEvent) => {
          const w = Math.round(Math.min(row, Math.max(320, w0 + 2 * (m.clientX - x0))));
          const h = Math.round(Math.min(600, Math.max(60, h0 + m.clientY - y0)));
          onLane({ w: w >= row - 1 ? undefined : w, h });
        };
        const up = () => {
          window.removeEventListener("mousemove", move);
          window.removeEventListener("mouseup", up);
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
      }}
      className="absolute bottom-0 right-0 z-[2] h-4 w-4 cursor-nwse-resize opacity-0 group-hover/lane:opacity-100"
    >
      <span className="absolute bottom-[4px] right-[4px] h-2.5 w-2.5 rounded-br-[3px] border-b-2 border-r-2 border-white/45" />
    </span>
  );
}

function DropLine() {
  return <div className="mx-0.5 w-0.5 shrink-0 self-stretch rounded-full bg-white/70" />;
}

/** Above To do, in the middle: filters the cards as you type; Esc clears it. */
function SearchBox({ value, onChange, found }: { value: string; onChange: (q: string) => void; found: number | null }) {
  return (
    <label className="mx-auto flex h-[34px] w-[min(320px,100%)] shrink-0 items-center gap-2 rounded-full bg-black/40 px-3 ring-1 ring-inset ring-white/[0.12] focus-within:ring-white/40">
      <Icon name="search" className="h-3.5 w-3.5 shrink-0 text-muted" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
        placeholder="Search tasks"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent text-[12.5px] text-fg outline-none placeholder:text-white/35"
      />
      {found !== null && <span className="shrink-0 font-mono text-[11px] text-muted">{found}</span>}
      {value && (
        <button onClick={() => onChange("")} title="Clear (Esc)" className="shrink-0 rounded p-0.5 text-faint hover:text-fg">
          <Icon name="close" className="h-3 w-3" />
        </button>
      )}
    </label>
  );
}

/** The round + in the corner: a click opens a box above it for the task: its name, a
 *  description and a flag. Enter (⌘Enter in the description) adds it to To do and closes the
 *  box; Esc, the × or a click away closes it too. */
function AddButton({ onAdd, openAtStart }: { onAdd: (title: string, description?: string, flag?: Task["flag"]) => void; openAtStart: boolean }) {
  const [open, setOpen] = useState(openAtStart);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [flag, setFlag] = useState<Task["flag"]>(undefined);
  const panel = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const empty = !title.trim() && !description.trim();
  useEffect(() => {
    if (openAtStart) setOpen(true);
  }, [openAtStart]);
  useEffect(() => {
    if (open) requestAnimationFrame(() => box.current?.focus());
  }, [open]);
  // A click away closes it, unless something is typed.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && empty && setOpen(false);
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open, empty]);
  const close = () => {
    setTitle("");
    setDescription("");
    setFlag(undefined);
    setOpen(false);
  };
  const add = () => {
    if (!title.trim()) return;
    onAdd(title.trim(), description.trim() || undefined, flag);
    close();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  return (
    <div ref={panel} className="absolute bottom-5 right-5 z-10 flex flex-col items-end gap-2.5">
      {open && (
        <div className="palette-glass palette-in flex w-[min(340px,calc(100vw-48px))] flex-col gap-2 rounded-2xl p-2.5" onKeyDown={keys}>
          <input
            ref={box}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder="New task"
            className="h-9 rounded-lg bg-white px-3 text-[13px] font-medium text-black outline-none placeholder:text-black/50"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.metaKey) {
                e.preventDefault();
                add();
              }
            }}
            rows={3}
            placeholder="Description (optional) · ⌘↩ adds"
            className="resize-none rounded-lg bg-black/25 px-3 py-2 text-[12.5px] leading-[1.45] text-text outline-none ring-1 ring-inset ring-white/[0.08] placeholder:text-white/30 focus:ring-white/20"
          />
          <div className="flex items-center gap-1.5 text-[11.5px]">
            {(["important", "urgent"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFlag(flag === f ? undefined : f)}
                className={["flex items-center gap-1 rounded-md px-2 py-0.5 ring-1 ring-inset", flag === f ? [FLAGS[f].chip, "ring-current"].join(" ") : "text-muted ring-white/[0.12] hover:text-fg"].join(" ")}
              >
                <Icon name="flag" className="h-3 w-3" />
                {FLAGS[f].label}
              </button>
            ))}
            <button
              onClick={add}
              disabled={!title.trim()}
              className="ml-auto rounded-full bg-white px-3 py-1 text-[12px] font-medium text-black disabled:opacity-40"
            >
              Add to To do
            </button>
          </div>
        </div>
      )}
      <button
        onClick={() => (open ? close() : setOpen(true))}
        title={open ? "Close (Esc)" : "Add a task (⌘N from anywhere)"}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-black shadow-[0_10px_28px_-6px_rgba(0,0,0,0.95),0_0_0_1px_rgba(0,0,0,0.6)] transition hover:scale-105 hover:bg-white/90 active:scale-95"
      >
        <Icon name="plus" className={["h-6 w-6 transition-transform", open ? "rotate-45" : ""].join(" ")} />
      </button>
    </div>
  );
}

function Card({
  task,
  col,
  dragging,
  onDragStart,
  onDragEnd,
  onChange,
  onRemove,
}: {
  task: Task;
  col: TaskColumn;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onChange: (patch: Partial<Task>) => void;
  onRemove: () => void;
}) {
  // An archived card is a done one, put away.
  const done = col === "done" || col === "archive";
  const [editing, setEditing] = useState(false);
  const [reminding, setReminding] = useState(false);
  // The description, shown whole (else three lines).
  const [open, setOpen] = useState(false);
  const due = !!task.remind && !done && new Date(task.remind) <= new Date();
  // Just moved to Done (in the last 2 s): its celebration plays once.
  const [cheer, setCheer] = useState(() => col === "done" && !!task.doneAt && Date.now() - +new Date(task.doneAt) < 2000);
  useEffect(() => {
    if (col === "done" && task.doneAt && Date.now() - +new Date(task.doneAt) < 2000) setCheer(true);
  }, [col, task.doneAt]);
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(false), 1400);
    return () => clearTimeout(t);
  }, [cheer]);
  return (
    <div
      draggable={!editing && !reminding}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", task.title);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDoubleClick={() => setEditing(true)}
      className={[
        // A card on the belt: lifted off it, a little higher under the pointer.
        "group relative w-[180px] shrink-0 cursor-grab rounded-[7px] bg-gradient-to-b from-[#1b1c21] to-[#15161a] px-2.5 py-2 ring-1 ring-inset ring-white/[0.08] shadow-[0_6px_14px_-4px_rgba(0,0,0,0.9),0_2px_0_rgba(0,0,0,0.6)] transition-transform hover:-translate-y-0.5 hover:ring-white/[0.16]",
        col === "hold" ? "opacity-[0.85] saturate-[0.6]" : col === "archive" ? "opacity-60 saturate-[0.4]" : "",
        dragging ? "opacity-40" : "",
        cheer ? "task-cheer" : "",
      ].join(" ")}
    >
      {cheer && <DoneBurst />}
      {/* The mark: a coloured edge on the left. */}
      {task.flag && !done && <span className={["pointer-events-none absolute inset-y-0 left-0 w-[3px] rounded-l-[7px]", FLAGS[task.flag].bg].join(" ")} />}
      {done && !cheer && (
        <span aria-hidden className="pointer-events-none absolute right-2.5 top-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#6cd17b] text-black group-hover:opacity-0">
          <Icon name="check" className="h-2.5 w-2.5" />
        </span>
      )}
      {editing ? (
        <CardEditor
          task={task}
          onSave={(patch) => {
            onChange(patch);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          {task.flag && !done && (
            <span className={["mb-1 inline-flex items-center gap-1 rounded px-1.5 py-px text-[10.5px] font-semibold uppercase tracking-[0.04em]", FLAGS[task.flag].chip].join(" ")}>
              <Icon name="flag" className="h-2.5 w-2.5" />
              {FLAGS[task.flag].label}
            </span>
          )}
          <div className={["whitespace-pre-wrap pr-20 text-[12.5px] leading-[1.45] [overflow-wrap:anywhere]", done ? "text-muted line-through decoration-white/30" : "text-fg"].join(" ")}>
            {task.title}
          </div>
          {task.description && (
            <div
              onClick={() => setOpen((v) => !v)}
              title={open ? "Show less" : "Show all"}
              className={["mt-1 whitespace-pre-wrap text-[12px] leading-[1.45] text-muted [overflow-wrap:anywhere]", open ? "" : "line-clamp-3"].join(" ")}
            >
              {task.description}
            </div>
          )}
        </>
      )}
      {/* A done task: added to the Notion tasks or not, a click switches it. */}
      {done && !editing && (
        <button
          onClick={() => onChange({ notion: !task.notion })}
          title={task.notion ? "Added to the Notion tasks · click: not added" : "Not in the Notion tasks yet · click when added"}
          className={[
            "mt-1.5 flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ring-1 ring-inset",
            task.notion ? "bg-white/[0.1] text-fg ring-white/25" : "text-faint ring-white/[0.1] hover:text-muted",
          ].join(" ")}
        >
          <span className={["flex h-3.5 w-3.5 items-center justify-center rounded-[3px] font-serif text-[10px] font-bold leading-none", task.notion ? "bg-white text-black" : "border border-current"].join(" ")}>N</span>
          {task.notion ? "In Notion" : "Not in Notion"}
        </button>
      )}
      {task.remind && !reminding && (
        <button
          onClick={() => setReminding(true)}
          title={due ? "Reminder due" : "Reminder"}
          className={["mt-1.5 flex items-center gap-1 rounded px-1 py-0.5 text-[11px]", due ? "bg-[#f4a93a]/15 text-[#f4a93a]" : "text-muted hover:text-fg"].join(" ")}
        >
          <Icon name="bell" className="h-3 w-3" />
          {remindLabel(task.remind)}
        </button>
      )}
      {reminding && (
        <RemindPicker
          value={task.remind}
          onSet={(iso) => {
            onChange({ remind: iso ?? undefined, notified: undefined });
            setReminding(false);
          }}
          onCancel={() => setReminding(false)}
        />
      )}
      <span className="absolute right-1.5 top-1.5 flex gap-0.5 opacity-0 group-hover:opacity-100">
        <button
          onClick={() => onChange({ flag: task.flag === undefined ? "important" : task.flag === "important" ? "urgent" : undefined })}
          title={task.flag === "urgent" ? "Urgent · click: no mark" : task.flag === "important" ? "Important · click: urgent" : "Mark important (click again: urgent)"}
          className={["rounded p-0.5 hover:bg-hover", task.flag ? FLAGS[task.flag].text : "text-faint hover:text-fg"].join(" ")}
        >
          <Icon name="flag" className="h-3 w-3" />
        </button>
        <button onClick={() => setEditing(true)} title="Edit the title and description" className="rounded p-0.5 text-faint hover:bg-hover hover:text-fg">
          <Icon name="pencil" className="h-3 w-3" />
        </button>
        {!done && (
          <button onClick={() => setReminding(true)} title="Remind me" className="rounded p-0.5 text-faint hover:bg-hover hover:text-fg">
            <Icon name="bell" className="h-3 w-3" />
          </button>
        )}
        <button onClick={onRemove} title="Delete task" className="rounded p-0.5 text-faint hover:bg-hover hover:text-fg">
          <Icon name="close" className="h-3 w-3" />
        </button>
      </span>
    </div>
  );
}

/** A card being edited: its title and description. ⌘↩ or a click outside saves; Esc
 *  leaves it as it was. Enter in the title goes to the description. */
function CardEditor({ task, onSave, onCancel }: { task: Task; onSave: (patch: Partial<Task>) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const desc = useRef<HTMLTextAreaElement>(null);
  const save = () => onSave({ title: title.trim() || task.title, description: description.trim() || undefined });
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onCancel();
    if (e.key === "Enter" && e.metaKey) {
      e.preventDefault();
      save();
    }
  };
  return (
    <div
      className="flex flex-col gap-1.5"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) save();
      }}
    >
      <textarea
        autoFocus
        value={title}
        rows={Math.min(4, Math.max(1, Math.ceil(title.length / 32)))}
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.metaKey) {
            e.preventDefault();
            desc.current?.focus();
          }
          keys(e);
        }}
        className="w-full resize-none bg-transparent text-[12.5px] font-medium leading-[1.45] text-fg outline-none"
      />
      <textarea
        ref={desc}
        value={description}
        rows={Math.min(10, Math.max(3, description.split("\n").length + 1))}
        onChange={(e) => setDescription(e.target.value)}
        onKeyDown={keys}
        placeholder="Add a description…"
        className="w-full resize-none rounded bg-black/25 px-2 py-1.5 text-[12px] leading-[1.45] text-text outline-none ring-1 ring-inset ring-white/[0.08] placeholder:text-faint focus:ring-white/20"
      />
      <div className="flex items-center gap-2 text-[11px] text-faint">
        <span>⌘↩ save · esc</span>
        <button onMouseDown={(e) => e.preventDefault()} onClick={save} className="ml-auto rounded px-2 py-0.5 text-text ring-1 ring-inset ring-white/[0.14] hover:bg-white/[0.08]">
          Save
        </button>
      </div>
    </div>
  );
}

/** "In 1 hour", "Tomorrow 9:00", "Monday 9:00", or a date and time; or no reminder. */
function RemindPicker({ value, onSet, onCancel }: { value?: string; onSet: (iso: string | null) => void; onCancel: () => void }) {
  const at = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const monday = () => {
    const d = new Date();
    d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
    d.setHours(9, 0, 0, 0);
    return d.toISOString();
  };
  const local = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const quick: [string, () => string][] = [
    ["In 1 hour", () => new Date(Date.now() + 3_600_000).toISOString()],
    ["This evening", () => at(0, 18)],
    ["Tomorrow 9:00", () => at(1, 9)],
    ["Monday 9:00", monday],
  ];
  return (
    <div className="mt-2 flex flex-col gap-1.5 rounded-md bg-black/30 p-2 ring-1 ring-inset ring-white/[0.1]" onDoubleClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap gap-1">
        {quick.map(([label, when]) => (
          <button key={label} onClick={() => onSet(when())} className="rounded px-1.5 py-0.5 text-[11px] text-text ring-1 ring-inset ring-white/[0.12] hover:bg-white/[0.08]">
            {label}
          </button>
        ))}
      </div>
      <input
        type="datetime-local"
        defaultValue={local(value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.currentTarget.value) onSet(new Date(e.currentTarget.value).toISOString());
          if (e.key === "Escape") onCancel();
        }}
        onBlur={(e) => e.currentTarget.value && e.currentTarget.value !== local(value) && onSet(new Date(e.currentTarget.value).toISOString())}
        className="h-[26px] rounded-[4px] border border-[#3c3c3c] bg-[#313131] px-1.5 text-[12px] text-text [color-scheme:dark] focus:border-[#0078d4] focus:outline-none"
      />
      <div className="flex gap-2 text-[11px]">
        {value && (
          <button onClick={() => onSet(null)} className="text-[#f28b82] hover:underline">
            No reminder
          </button>
        )}
        <button onClick={onCancel} className="ml-auto text-muted hover:text-fg">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** A task just done: green and gold sparks burst out of the card and fall away, and a check
 *  pops in at its right (the card's green glow is .task-cheer in index.css). */
function DoneBurst() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current;
    const g = cv?.getContext("2d");
    if (!cv || !g || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const d = Math.min(3, devicePixelRatio || 1);
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    cv.width = w * d;
    cv.height = h * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    const colors = ["108,209,123", "160,240,170", "244,201,90", "255,255,255"];
    const sparks = Array.from({ length: 46 }, () => {
      const a = Math.random() * Math.PI * 2;
      const v = 60 + Math.random() * 140;
      return { x: w / 2, y: h / 2, vx: Math.cos(a) * v * 1.6, vy: Math.sin(a) * v - 40, r: 1 + Math.random() * 1.8, c: colors[(Math.random() * colors.length) | 0] };
    });
    const start = performance.now();
    let last = start;
    let raf = 0;
    const frame = (now: number) => {
      const t = (now - start) / 1000;
      const dt = (now - last) / 1000;
      last = now;
      g.clearRect(0, 0, w, h);
      for (const s of sparks) {
        s.vy += 260 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const a = Math.max(0, 1 - t / 1.1);
        g.beginPath();
        g.fillStyle = `rgba(${s.c},${a})`;
        g.shadowColor = `rgba(${s.c},${a})`;
        g.shadowBlur = 6;
        g.arc(s.x, s.y, s.r, 0, 6.29);
        g.fill();
      }
      if (t < 1.2) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <>
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute -inset-6 z-10 h-[calc(100%+48px)] w-[calc(100%+48px)]" />
      <span aria-hidden className="task-check pointer-events-none absolute right-2 top-1/2 z-10 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-[#6cd17b] text-black">
        <Icon name="check" className="h-3 w-3" />
      </span>
    </>
  );
}
