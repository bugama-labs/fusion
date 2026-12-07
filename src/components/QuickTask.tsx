import { useEffect, useState } from "react";
import { Icon } from "./Icons";
import { FLAGS, remindLabel } from "./TasksTab";

/** ⌘N from anywhere: a small box for a new task. Enter puts it in To do on the chosen board
 *  (or a new Tasks tab when there is none), with an optional reminder; the open tab stays. */
export function QuickTask({
  boards,
  onAdd,
  onClose,
}: {
  boards: { id: string; name: string }[];
  onAdd: (board: string | null, title: string, remind?: string, description?: string, flag?: "important" | "urgent") => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [board, setBoard] = useState<string | null>(boards[0]?.id ?? null);
  const [remind, setRemind] = useState<string | undefined>(undefined);
  const [description, setDescription] = useState("");
  const [flag, setFlag] = useState<"important" | "urgent" | undefined>(undefined);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const at = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const quick: [string, () => string][] = [
    ["In 1 hour", () => new Date(Date.now() + 3_600_000).toISOString()],
    ["This evening", () => at(0, 18)],
    ["Tomorrow 9:00", () => at(1, 9)],
  ];
  const add = () => {
    if (!title.trim()) return;
    onAdd(board, title.trim(), remind, description.trim() || undefined, flag);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette-glass palette-in absolute left-1/2 top-[14%] flex w-[min(520px,calc(100vw-32px))] flex-col gap-2.5 rounded-2xl p-3">
        <div className="flex items-center gap-2.5 px-1">
          <Icon name="tasks" className="h-4 w-4 text-white/45" />
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder="New task…"
            className="h-9 min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-white/35"
          />
          <span className="shrink-0 text-[11px] text-white/35">↩ add · esc</span>
        </div>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.metaKey) {
              e.preventDefault();
              add();
            }
          }}
          rows={2}
          placeholder="Description (optional) · ⌘↩ adds"
          className="mx-1 resize-none rounded-md bg-black/25 px-2.5 py-1.5 text-[12.5px] leading-[1.45] text-text outline-none ring-1 ring-inset ring-white/[0.08] placeholder:text-white/30 focus:ring-white/20"
        />
        <div className="palette-rule" />
        <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11.5px]">
          <Icon name="bell" className="h-3.5 w-3.5 text-white/45" />
          {quick.map(([label, when]) => {
            const on = remind !== undefined && remindLabel(remind) === remindLabel(when());
            return (
              <button
                key={label}
                onClick={() => setRemind(on ? undefined : when())}
                className={["rounded-md px-2 py-0.5 ring-1 ring-inset", on ? "bg-white/[0.16] text-fg ring-white/30" : "text-muted ring-white/[0.12] hover:text-fg"].join(" ")}
              >
                {label}
              </button>
            );
          })}
          {remind && <span className="text-[#f4a93a]">{remindLabel(remind)}</span>}
          <span className="mx-1 h-3.5 w-px bg-white/[0.12]" />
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
          {boards.length > 1 && (
            <select
              value={board ?? ""}
              onChange={(e) => setBoard(e.target.value)}
              title="The board it goes to"
              className="ml-auto h-[24px] rounded-md border border-white/[0.12] bg-black/30 px-1.5 text-[11.5px] text-text outline-none"
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          {boards.length === 0 && <span className="ml-auto text-white/35">goes to a new Tasks tab</span>}
        </div>
      </div>
    </div>
  );
}
