import { useEffect, useRef, useState } from "react";
import { Compartment, EditorSelection, EditorState, RangeSetBuilder } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, placeholder, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { HighlightStyle, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { tags as t } from "@lezer/highlight";
import type { Tab } from "../types";
import { C, MONO } from "../lib/theme";
import { fontKey, loadFont, saveFont } from "../lib/fontSize";
import { Icon } from "./Icons";

// The page as you write: Markdown with its marks dimmed, headings large, code in mono.
const theme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "transparent", color: C.text },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", lineHeight: "1.65", padding: "16px 20px" },
  ".cm-content": { caretColor: "#ffffff", maxWidth: "860px" },
  ".cm-cursor": { borderLeftColor: "#ffffff" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "#264f78" },
  ".cm-placeholder": { color: C.faint },
  // A code block as Slack draws it while you type: a box around its lines, fences included.
  ".cm-cb": { fontFamily: MONO, fontSize: "0.92em", backgroundColor: "rgba(255,255,255,0.05)", borderLeft: "1px solid rgba(255,255,255,0.14)", borderRight: "1px solid rgba(255,255,255,0.14)", padding: "0 12px" },
  ".cm-cb span": { color: "#d4d4d4", fontSize: "1em" },
  // The block's label: its info text (```deploy steps), at the top right corner.
  ".cm-cb-label": { position: "absolute", right: "10px", top: "5px", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", fontSize: "10.5px", lineHeight: "1.4", color: C.muted, backgroundColor: "rgba(255,255,255,0.06)", borderRadius: "4px", padding: "0 6px", cursor: "text", userSelect: "none" },
  ".cm-cb-label:hover": { color: C.fg, backgroundColor: "rgba(255,255,255,0.1)" },
  ".cm-cb-label-empty": { opacity: "0", backgroundColor: "transparent" },
  ".cm-cb-first:hover .cm-cb-label-empty": { opacity: "0.7" },
  ".cm-cb-first": { position: "relative", borderTop: "1px solid rgba(255,255,255,0.14)", borderTopLeftRadius: "6px", borderTopRightRadius: "6px", paddingTop: "4px" },
  ".cm-cb-last": { borderBottom: "1px solid rgba(255,255,255,0.14)", borderBottomLeftRadius: "6px", borderBottomRightRadius: "6px", paddingBottom: "4px" },
  ".cm-ic": { backgroundColor: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "4px", padding: "0 3px" },
});

/** The code block at a position: where its label goes (after the opening ```), the label,
 *  and the code inside. Null outside a fenced block. */
function blockAt(state: EditorState, pos: number) {
  for (let n: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(state).resolveInner(pos, 1); n; n = n.parent) {
    if (n.name !== "FencedCode") continue;
    const fence = n.getChild("CodeMark");
    if (!fence) return null;
    const info = n.getChild("CodeInfo");
    const doc = state.doc;
    const first = doc.lineAt(n.from);
    const last = doc.lineAt(n.to);
    const code = last.number - first.number >= 2 ? doc.sliceString(doc.line(first.number + 1).from, doc.line(last.number - 1).to) : "";
    return { from: fence.to, to: info ? info.to : fence.to, label: info ? doc.sliceString(info.from, info.to).trim() : "", code };
  }
  return null;
}
type Block = NonNullable<ReturnType<typeof blockAt>>;

/** A code block's label, in place of its hidden opening fence. A click puts the cursor at
 *  the end of that fence line, so the fence shows and the label can be typed after ```. */
class LabelWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly at: number,
  ) {
    super();
  }
  eq(o: LabelWidget) {
    return o.text === this.text && o.at === this.at;
  }
  toDOM(view: EditorView) {
    const el = document.createElement("span");
    el.className = this.text ? "cm-cb-label" : "cm-cb-label cm-cb-label-empty";
    el.textContent = this.text || "label";
    el.title = this.text ? "Edit the label" : "Add a label";
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: this.at } });
      view.focus();
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

// The boxes: each line of a fenced or indented code block, and each inline `code`.
const codeLine = (cls: string) => Decoration.line({ class: cls });
const codeBoxes = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = this.build(u.view);
    }
    build(view: EditorView) {
      const marks: { from: number; to: number; deco: Decoration }[] = [];
      const hidden: { from: number; to: number; widget?: WidgetType }[] = [];
      const doc = view.state.doc;
      for (const { from, to } of view.visibleRanges) {
        syntaxTree(view.state).iterate({
          from,
          to,
          enter: (n) => {
            if (n.name === "FencedCode" || n.name === "CodeBlock") {
              const first = doc.lineAt(n.from).number;
              const last = doc.lineAt(n.to).number;
              // A closed block hides its ``` fences, as Slack does; one comes back only while
              // the cursor is on its line (to edit it), and none when the page is not focused.
              const sel = view.state.selection.main;
              const onLine = (pos: number) => doc.lineAt(sel.head).number === doc.lineAt(pos).number;
              const fences = n.node.getChildren("CodeMark");
              if (n.name === "FencedCode" && fences.length >= 2) {
                const info = n.node.getChild("CodeInfo");
                fences.forEach((m, i) => {
                  if (view.hasFocus && onLine(m.from)) return;
                  const line = doc.lineAt(m.from);
                  const end = info && doc.lineAt(info.from).number === line.number ? info.to : m.to;
                  // The opening fence turns into the label; the closing one goes.
                  const label = i === 0 ? new LabelWidget(info ? doc.sliceString(info.from, info.to).trim() : "", line.to) : undefined;
                  hidden.push({ from: m.from, to: end, widget: label });
                });
              }
              for (let l = first; l <= last; l++) {
                const cls = ["cm-cb", l === first ? "cm-cb-first" : "", l === last ? "cm-cb-last" : ""].join(" ").trim();
                marks.push({ from: doc.line(l).from, to: doc.line(l).from, deco: codeLine(cls) });
              }
              return false;
            }
            if (n.name === "InlineCode") marks.push({ from: n.from, to: n.to, deco: Decoration.mark({ class: "cm-ic" }) });
          },
        });
      }
      for (const h of hidden) marks.push({ from: h.from, to: h.to, deco: Decoration.replace(h.widget ? { widget: h.widget } : {}) });
      marks.sort((a, b) => a.from - b.from || a.to - b.to);
      const b = new RangeSetBuilder<Decoration>();
      let lastLine = -1;
      for (const m of marks) {
        // A line decoration once per line (two visible ranges can meet on one).
        if (m.from === m.to) {
          if (m.from === lastLine) continue;
          lastLine = m.from;
        }
        b.add(m.from, m.to, m.deco);
      }
      return b.finish();
    }
  },
  { decorations: (v) => v.decorations },
);
const style = HighlightStyle.define([
  { tag: t.heading1, fontSize: "1.7em", fontWeight: "700", color: C.fg },
  { tag: t.heading2, fontSize: "1.4em", fontWeight: "700", color: C.fg },
  { tag: t.heading3, fontSize: "1.2em", fontWeight: "600", color: C.fg },
  { tag: [t.heading4, t.heading5, t.heading6], fontWeight: "600", color: C.fg },
  { tag: t.strong, fontWeight: "700", color: C.fg },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.monospace, fontFamily: MONO, fontSize: "0.92em", color: "#e2c08d" },
  { tag: [t.link, t.url], color: "#4daafc" },
  { tag: t.quote, color: C.muted, fontStyle: "italic" },
  { tag: t.contentSeparator, color: C.faint },
  { tag: [t.processingInstruction, t.meta, t.labelName], color: C.faint },
]);

/** Slack's code buttons. Inline: the selection in backticks (none: a pair, the cursor in it). */
function inlineCode(v: EditorView) {
  v.dispatch(
    v.state.changeByRange((r) => ({
      changes: [{ from: r.from, insert: "`" }, { from: r.to, insert: "`" }],
      range: r.empty ? EditorSelection.cursor(r.from + 1) : EditorSelection.range(r.from + 1, r.to + 1),
    })),
  );
  v.focus();
  return true;
}

/** Block: the selected lines between ``` fences (none: an empty block, the cursor in it). */
function codeBlock(v: EditorView) {
  const doc = v.state.doc;
  v.dispatch(
    v.state.changeByRange((r) => {
      const first = doc.lineAt(r.from);
      const last = doc.lineAt(r.to);
      if (r.empty && first.length === 0) {
        return { changes: { from: first.from, insert: "```\n\n```" }, range: EditorSelection.cursor(first.from + 4) };
      }
      const open = "```\n";
      return {
        changes: [{ from: first.from, insert: open }, { from: last.to, insert: "\n```" }],
        range: EditorSelection.range(first.from + open.length, last.to + open.length),
      };
    }),
  );
  v.focus();
  return true;
}

/** A text tab: one page of Markdown, formatted as you write (as Slack does). The text is
 *  saved with the tabs (layout), so it comes back after a restart. */
export function NoteTab({ tab, active, onText }: { tab: Tab; active: boolean; onText: (text: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // Right-click in a code block: its menu (label, copy).
  const [menu, setMenu] = useState<{ x: number; y: number; block: Block } | null>(null);
  const setMenuRef = useRef(setMenu);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const fontSlot = useRef(new Compartment());
  const [size, setSize] = useState(() => loadFont(`note.${tab.id}`));
  const sizeRef = useRef(size);
  sizeRef.current = size;

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: tab.text ?? "",
        extensions: [
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          markdown({ base: markdownLanguage }),
          syntaxHighlighting(style),
          codeBoxes,
          EditorView.domEventHandlers({
            contextmenu: (e, v) => {
              const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
              const block = pos === null ? null : blockAt(v.state, pos);
              if (!block) return false;
              e.preventDefault();
              setMenuRef.current({ x: e.clientX, y: e.clientY, block });
              return true;
            },
          }),
          EditorView.lineWrapping,
          placeholder("Write anything… Markdown works: # heading, **bold**, - list, `code`, ``` code block."),
          theme,
          fontSlot.current.of(EditorView.theme({ "&": { fontSize: `${sizeRef.current}px` } })),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onTextRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // One editor for the tab's life; its text lives in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    view.current?.dispatch({ effects: fontSlot.current.reconfigure(EditorView.theme({ "&": { fontSize: `${size}px` } })) });
  }, [size]);

  // The page takes the cursor when its tab opens.
  useEffect(() => {
    if (active) requestAnimationFrame(() => view.current?.focus());
  }, [active]);

  return (
    <div className={active ? "absolute inset-0 flex pb-3 pl-[var(--gap-left)] pr-3 pt-1.5" : "hidden"}>
      <section
        tabIndex={-1}
        // ⌘+ / ⌘- / ⌘0: this page's font only, as in a terminal or an editor.
        onKeyDown={(e) => {
          const next = fontKey(e.nativeEvent, size);
          if (next === null) return;
          e.preventDefault();
          setSize(next);
          saveFont(`note.${tab.id}`, next);
        }}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-md tab-edge bg-panel"
      >
        {/* Slack's code buttons; mouse down does not take the focus (the selection stays). */}
        <div className="absolute right-2.5 top-2.5 z-10 flex gap-0.5">
          {([
            ["code", "Code", inlineCode],
            ["codeBlock", "Code block", codeBlock],
          ] as const).map(([icon, title, run]) => (
            <button
              key={icon}
              title={title}
              aria-label={title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => view.current && run(view.current)}
              className="rounded-md p-1.5 text-muted hover:bg-white/[0.08] hover:text-fg"
            >
              <Icon name={icon} className="h-4 w-4" />
            </button>
          ))}
        </div>
        <div ref={host} className="min-h-0 flex-1 select-text" />
        {menu && (
          <BlockMenu
            at={menu}
            block={menu.block}
            onLabel={(label) => {
              const v = view.current;
              if (v) {
                // The cursor goes into the code, off the fence line, so the label shows in the corner.
                v.dispatch({ changes: { from: menu.block.from, to: menu.block.to, insert: label.trim() } });
                const line = v.state.doc.lineAt(menu.block.from);
                v.dispatch({ selection: { anchor: v.state.doc.line(Math.min(line.number + 1, v.state.doc.lines)).from } });
              }
              setMenu(null);
              v?.focus();
            }}
            onClose={() => {
              setMenu(null);
              view.current?.focus();
            }}
          />
        )}
      </section>
    </div>
  );
}

/** A code block's right-click menu: its label (typed here, Enter saves), copy the code, and
 *  remove the label. */
function BlockMenu({ at, block, onLabel, onClose }: { at: { x: number; y: number }; block: Block; onLabel: (label: string) => void; onClose: () => void }) {
  const [text, setText] = useState(block.label);
  const [copied, setCopied] = useState(false);
  return (
    <div className="fixed inset-0 z-50" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onContextMenu={(e) => e.preventDefault()}>
      <div
        style={{ left: Math.min(at.x, window.innerWidth - 260), top: Math.min(at.y, window.innerHeight - 160) }}
        className="fixed flex w-[248px] flex-col gap-1 rounded-lg bg-card p-1.5 text-[12.5px] shadow-float ring-1 ring-inset ring-white/[0.2]"
      >
        <label className="px-1.5 pt-0.5 text-[11px] text-muted">Label</label>
        <input
          autoFocus
          value={text}
          placeholder="e.g. deploy steps"
          onChange={(e) => setText(e.target.value.replace(/[\r\n`]/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter") onLabel(text);
            if (e.key === "Escape") onClose();
          }}
          className="h-[26px] rounded-[4px] border border-[#3c3c3c] bg-[#313131] px-2 text-text placeholder:text-[#989898] focus:border-[#0078d4] focus:outline-none"
        />
        <button onClick={() => onLabel(text)} className="rounded-md px-2 py-1 text-left text-text hover:bg-white/[0.08]">
          {block.label ? "Save label" : "Add label"} <span className="float-right text-faint">↩</span>
        </button>
        {block.label && (
          <button onClick={() => onLabel("")} className="rounded-md px-2 py-1 text-left text-text hover:bg-white/[0.08]">
            Remove label
          </button>
        )}
        <button
          onClick={() => {
            navigator.clipboard.writeText(block.code).then(() => {
              setCopied(true);
              setTimeout(onClose, 600);
            });
          }}
          className="rounded-md px-2 py-1 text-left text-text hover:bg-white/[0.08]"
        >
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
    </div>
  );
}
