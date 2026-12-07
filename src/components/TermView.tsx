import { useEffect, useRef, useState } from "react";
import { Channel } from "@tauri-apps/api/core";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebglAddon } from "@xterm/addon-webgl";
import { api } from "../api";
import type { PtyEvent } from "../types";
import { MONO, XTERM_THEME } from "../lib/theme";
import { fontKey, loadFont, saveFont } from "../lib/fontSize";
import { takeRestore } from "../lib/restore";
import { forget, reportTitle } from "../lib/claudeActivity";

/** What a terminal's parent can do with it. */
export interface TermHandle {
  write: (data: string) => void;
  paste: (text: string) => void;
  focus: () => void;
}

interface Props {
  /** The PTY's id: the tab id for a project tab, the pane id in a terminal tab. */
  ptyId: string;
  /** A plain shell in `cwd` (terminal tab) instead of the tab folder. */
  plain: boolean;
  /** False until the shell can start (a project tab waits for its tab folder). */
  ready: boolean;
  /** Where a plain shell starts; the home folder when unset or missing. */
  cwd?: string;
  /** Fit and focus when this becomes true (the tab opens, the pane is picked). */
  focused: boolean;
  onHandle?: (h: TermHandle | null) => void;
  /** The title the shell or the program sets (OSC 0/2), as iTerm shows it. */
  onTitle?: (title: string) => void;
  onFocus?: () => void;
  /** The text on the screen and the last lines above it, as drawn (a wrapped line joined
   *  back into one), a moment after the shell prints. */
  onScreen?: (text: string) => void;
}

/** One xterm and its shell. */
export function TermView({ ptyId, plain, ready, cwd, focused, onHandle, onTitle, onFocus, onScreen }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  // A new shell after the old one exits: Enter bumps it.
  const [generation, setGeneration] = useState(0);
  // The latest callbacks, without starting the shell again when they change.
  const cb = useRef({ onHandle, onTitle, onFocus, onScreen });
  cb.current = { onHandle, onTitle, onFocus, onScreen };

  useEffect(() => {
    if (!ready || !host.current) return;
    const t = new XTerm({
      // VS Code's terminal defaults on macOS.
      fontFamily: MONO,
      fontSize: loadFont(`term.${ptyId}`),
      lineHeight: 1.2,
      fontWeight: "normal",
      fontWeightBold: "bold",
      drawBoldTextInBrightColors: true,
      cursorBlink: true,
      macOptionIsMeta: true,
      scrollback: 10000,
      theme: XTERM_THEME,
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current);
    try {
      const gl = new WebglAddon();
      gl.onContextLoss(() => gl.dispose());
      t.loadAddon(gl);
    } catch {
      // No WebGL: xterm's DOM renderer draws instead.
    }
    if (host.current.offsetWidth > 0) f.fit();

    let live = true;
    let exited = false;
    // Read from what xterm drew, not the raw output: programs like claude redraw only the
    // parts that changed, so a link may never come out whole in one go.
    let screenTimer = 0;
    const screenSoon = () => {
      if (!cb.current.onScreen || screenTimer) return;
      screenTimer = window.setTimeout(() => {
        screenTimer = 0;
        if (!live) return;
        const buf = t.buffer.active;
        const lines: string[] = [];
        for (let y = Math.max(0, buf.length - t.rows - 100); y < buf.length; y++) {
          const line = buf.getLine(y);
          if (!line) continue;
          const text = line.translateToString(true);
          if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
          else lines.push(text);
        }
        cb.current.onScreen?.(lines.join("\n"));
      }, 400);
    };
    const events = new Channel<PtyEvent>();
    events.onmessage = (e) => {
      if (!live) return;
      if (e.kind === "data") {
        t.write(e.data, screenSoon);
      } else {
        exited = true;
        t.write("\r\n\x1b[2m[the shell exited: press Enter for a new one]\x1b[0m\r\n");
      }
    };
    // After a restart: the folder it was in, and the command it ran (watch, claude, …).
    const restore = takeRestore(ptyId);
    if (restore?.command) t.write(`\x1b[2mfusion: restoring ${restore.command}\x1b[0m\r\n`);
    api.ptySpawn(ptyId, t.cols, t.rows, plain, restore?.cwd ?? cwd ?? null, restore?.command ?? null, events).catch((e) => t.write(`\x1b[31m${e}\x1b[0m\r\n`));
    const input = t.onData((d) => {
      if (exited) {
        if (d === "\r") setGeneration((g) => g + 1);
        return;
      }
      api.ptyWrite(ptyId, d).catch(() => {});
    });
    const resize = t.onResize(({ cols, rows }) => api.ptyResize(ptyId, cols, rows).catch(() => {}));
    const title = t.onTitleChange((s) => {
      reportTitle(ptyId, s);
      cb.current.onTitle?.(s);
    });
    // xterm keeps its textarea for keys: its focus is the pane's.
    const textarea = t.textarea;
    const focusIn = () => cb.current.onFocus?.();
    textarea?.addEventListener("focus", focusIn);
    // ⌘+ / ⌘- / ⌘0 here: this terminal's font only. The rows and columns fit again.
    const zoom = (e: KeyboardEvent) => {
      const size = fontKey(e, t.options.fontSize ?? 12);
      if (size === null) return;
      e.preventDefault();
      e.stopPropagation();
      t.options.fontSize = size;
      saveFont(`term.${ptyId}`, size);
      f.fit();
    };
    const box = host.current;
    box.addEventListener("keydown", zoom, true);
    // One click on a word selects it, as a double-click does (a path or a link stays whole),
    // ready for ⌘C. Not after a drag (that selects as usual), not with a modifier, and not
    // when the program takes the mouse (vim, less with mouse on).
    let down: { x: number; y: number } | null = null;
    const press = (e: MouseEvent) => {
      down = e.button === 0 && !e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey && e.detail === 1 ? { x: e.clientX, y: e.clientY } : null;
    };
    const release = (e: MouseEvent) => {
      const at = down;
      down = null;
      if (!at || Math.abs(e.clientX - at.x) > 3 || Math.abs(e.clientY - at.y) > 3) return;
      if (t.modes.mouseTrackingMode !== "none") return;
      const screen = box.querySelector(".xterm-screen")?.getBoundingClientRect();
      if (!screen) return;
      const buf = t.buffer.active;
      const row = buf.viewportY + Math.floor(((e.clientY - screen.top) / screen.height) * t.rows);
      const col = Math.floor(((e.clientX - screen.left) / screen.width) * t.cols);
      // After xterm's own click, which clears the selection.
      setTimeout(() => {
        if (t.hasSelection()) return;
        const line = buf.getLine(row);
        if (!line) return;
        // What a double-click takes as a word (xterm's separators); a wide character's
        // second cell is empty, but part of the word.
        const stops = t.options.wordSeparator ?? " ()[]{}',\"`";
        const word = (x: number) => {
          const c = line.getCell(x);
          if (!c) return false;
          const ch = c.getChars();
          return c.getWidth() === 0 || (ch !== "" && !/\s/.test(ch) && !stops.includes(ch));
        };
        if (col < 0 || col >= t.cols || !word(col)) return;
        let from = col;
        while (from > 0 && word(from - 1)) from--;
        let to = col;
        while (to + 1 < t.cols && word(to + 1)) to++;
        t.select(from, row, to - from + 1);
      }, 0);
    };
    box.addEventListener("mousedown", press, true);
    box.addEventListener("mouseup", release, true);
    const observer = new ResizeObserver(() => {
      if (host.current && host.current.offsetWidth > 0) f.fit();
    });
    observer.observe(host.current);
    term.current = t;
    fit.current = f;
    cb.current.onHandle?.({
      write: (d) => t.write(d),
      paste: (s) => t.paste(s),
      focus: () => t.focus(),
    });
    return () => {
      live = false;
      clearTimeout(screenTimer);
      cb.current.onHandle?.(null);
      observer.disconnect();
      box.removeEventListener("keydown", zoom, true);
      box.removeEventListener("mousedown", press, true);
      box.removeEventListener("mouseup", release, true);
      textarea?.removeEventListener("focus", focusIn);
      title.dispose();
      forget(ptyId);
      input.dispose();
      resize.dispose();
      t.dispose();
    };
  }, [ready, ptyId, plain, generation]);

  useEffect(() => {
    if (!focused) return;
    requestAnimationFrame(() => {
      fit.current?.fit();
      term.current?.focus();
    });
  }, [focused]);

  return <div ref={host} className="min-h-0 flex-1 select-text" />;
}
