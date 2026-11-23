import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

// "How it works ▶": the video in a window, with its sections beside it, as scooper's player.
// The sections come from <video>.chapters.json, written by docs/demo/record_fusion_demo.py.

const VIDEO = "/demo/fusion-how-it-works.mp4";

interface Chapter {
  t: number;
  title: string;
}

export function HowItWorks() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="How it works"
        title="How it works: a 2-minute video"
        className="flex h-8 shrink-0 items-center gap-2 rounded-[9px] px-3 text-[13px] text-white/85 ring-1 ring-inset ring-white/40 transition hover:bg-white/[0.06] hover:text-white hover:ring-white/70 active:scale-[0.97]"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
          <path d="M4.5 2.8v10.4c0 .6.66.97 1.17.65l8.1-5.2a.77.77 0 0 0 0-1.3l-8.1-5.2A.77.77 0 0 0 4.5 2.8z" />
        </svg>
        How it works
      </button>
      {open && <VideoWindow onClose={() => setOpen(false)} />}
    </>
  );
}

function VideoWindow({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [now, setNow] = useState(0);

  // The app's own scheme may not answer the range requests a <video> makes: the file is
  // fetched whole and played from memory instead (the CSP allows media-src blob: for it).
  useEffect(() => {
    let off = false;
    let url = "";
    fetch(VIDEO)
      .then((r) => r.blob())
      .then((b) => {
        url = URL.createObjectURL(b);
        if (!off) setSrc(url);
      })
      .catch(() => !off && setSrc(VIDEO));
    fetch(VIDEO.replace(/\.mp4$/, ".chapters.json"))
      .then((r) => (r.ok ? r.json() : []))
      .then((c) => !off && setChapters(Array.isArray(c) ? c : []))
      .catch(() => {});
    return () => {
      off = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  const current = chapters.reduce((at, c, i) => (now >= c.t ? i : at), 0);
  const jump = (c: Chapter) => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = c.t;
    v.play().catch(() => {});
  };
  const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

  return (
    <Modal open xwide onClose={onClose} title="How Fusion works">
      <div className="flex flex-col gap-4 md:flex-row">
        {src ? (
          <video
            ref={ref}
            src={src}
            controls
            autoPlay
            playsInline
            onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
            className="block aspect-[8/5] min-w-0 flex-1 rounded-xl bg-black"
            aria-label="Walkthrough: how Fusion works"
          />
        ) : (
          <div className="flex aspect-[8/5] min-w-0 flex-1 items-center justify-center rounded-xl bg-black text-[12px] text-muted">Loading…</div>
        )}
        {chapters.length > 1 && (
          <nav aria-label="Sections" className="flex shrink-0 flex-col gap-0.5 md:w-52">
            <div className="mb-1 px-2 text-[11px] font-medium uppercase tracking-[0.08em] text-white/50">Sections</div>
            {chapters.map((c, i) => (
              <button
                key={c.t}
                onClick={() => jump(c)}
                aria-current={i === current ? "step" : undefined}
                className={[
                  "flex items-baseline gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition",
                  i === current ? "bg-white/[0.08] text-fg" : "text-white/65 hover:bg-white/[0.04] hover:text-fg",
                ].join(" ")}
              >
                <span className="w-8 shrink-0 font-mono text-[11px] text-white/40">{mmss(c.t)}</span>
                <span className="min-w-0">{c.title}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </Modal>
  );
}
