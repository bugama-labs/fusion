import { useEffect, useRef } from "react";

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** The footer's animation: slow floating layers (dust far back, sparks drifting right, embers
 *  rising off the bottom edge) and a wave of light crossing them, the whole band wide. Always
 *  running: calm, thinner and white while claude is idle; bright, fuller and in Claude's orange
 *  to lavender while `on` (claude works in some tab), easing from one to the other. */
export function TopLineActivity({ on }: { on: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const onRef = useRef(on);
  onRef.current = on;
  // Draws again when `on` changes (with reduced motion it draws only then).
  const wake = useRef<() => void>(() => {});
  useEffect(() => wake.current(), [on]);

  useEffect(() => {
    const cv = canvas.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const fit = () => {
      const d = Math.min(3, devicePixelRatio || 1);
      cv.width = cv.clientWidth * d;
      cv.height = cv.clientHeight * d;
      g.setTransform(d, 0, 0, d, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    const dust = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), v: rnd(0.0045, 0.012), r: rnd(0.3, 0.7), c: Math.random() }));
    const sparks = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), v: rnd(0.015, 0.048), r: rnd(0.6, 1.8), h: Math.random(), ph: rnd(0, 6.28), f: rnd(1.2, 2.6), c: Math.random() }));
    const embers = Array.from({ length: 40 }, () => ({ x: Math.random(), at: rnd(0, 3), v: rnd(9, 18), r: rnd(0.5, 1.2), c: Math.random() }));
    // Colours from Claude's (working) to white (idle), by `calm` (0 to 1).
    let calm = on ? 0 : 1;
    const mix = (a: number, b: number) => (a + (b - a) * calm) | 0;
    const rgb = (a: number[], b: number[]) => `${mix(a[0], b[0])},${mix(a[1], b[1])},${mix(a[2], b[2])}`;
    const warm = (k: number, a: number) => `rgba(${rgb([255, 165 + 70 * k, 120 + 60 * k], [225 + 20 * k, 228 + 20 * k, 235 + 15 * k])},${a})`;
    const cool = (k: number, a: number) => `rgba(${rgb([205 + 35 * k, 170 + 50 * k, 255], [205 + 30 * k, 212 + 28 * k, 230 + 20 * k])},${a})`;
    const tint = () => [rgb([217, 119, 87], [220, 222, 228]), rgb([255, 180, 140], [240, 242, 246]), rgb([197, 138, 249], [200, 205, 220])];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    // Idle, a calmer version: dimmer, thinner, much slower, and no wave of light.
    const IDLE = 0.55;
    const IDLE_PACE = 0.15;
    // How much of it shows (0 to 1), and how fast it moves; both ease between idle and working.
    let level = on ? 1 : IDLE;
    let pace = on ? 1 : IDLE_PACE;
    let t = 4;
    let last = performance.now();
    const frame = (now: number) => {
      raf = 0;
      const on = onRef.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // Working: Claude's colours in about half a second, fuller and faster. Done: back to
      // white in about a second and a half, then slowly calmer, one particle after another.
      const ease = (v: number, to: number, rate: number) => (still ? to : v + (to - v) * Math.min(1, dt * rate));
      calm = ease(calm, on ? 0 : 1, on ? 5 : 1.5);
      level = ease(level, on ? 1 : IDLE, on ? 2.5 : 0.4);
      pace = ease(pace, on ? 1 : IDLE_PACE, on ? 2.5 : 0.4);
      if (!still) t += dt * pace;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      g.clearRect(0, 0, w, h);
      g.globalAlpha = level;
      // Each particle goes at its own point of the fade (its `c`), softly.
      const thin = (c: number) => Math.min(1, Math.max(0, (level - 0.85 * c) * 7));
      const wave = (t * 0.15) % 1.5 - 0.25;
      // The wave shows only while working (it goes as the colours turn white).
      const surge = 1 - calm;
      const near = (x: number) => surge * (1 - Math.min(1, Math.abs(x / w - wave) / 0.22));
      const stop = (v: number) => Math.min(1, Math.max(0, v));
      // The wave's light over the band, and the glow line under it.
      const [c1, c2, c3] = tint();
      const glow = g.createLinearGradient(0, 0, w, 0);
      glow.addColorStop(stop(wave - 0.22), `rgba(${c1},0)`);
      glow.addColorStop(stop(wave), `rgba(${c1},${0.5 * surge})`);
      glow.addColorStop(stop(wave + 0.22), `rgba(${c3},0)`);
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
      const line = g.createLinearGradient(0, 0, w, 0);
      line.addColorStop(stop(wave - 0.3), `rgba(${c1},0)`);
      line.addColorStop(stop(wave), `rgba(${c2},${surge})`);
      line.addColorStop(stop(wave + 0.3), `rgba(${c3},0)`);
      g.fillStyle = line;
      g.fillRect(0, h - 1.5, w, 1.5);
      g.fillStyle = `rgba(${rgb([255, 230, 210], [235, 238, 245])},0.7)`;
      for (const d of dust) {
        g.globalAlpha = thin(d.c);
        g.beginPath();
        g.arc(((d.x + t * d.v) % 1) * w, d.y * h, d.r, 0, 6.29);
        g.fill();
      }
      for (const s of sparks) {
        const x = ((s.x + t * s.v) % 1) * w;
        const y = h * (0.15 + 0.7 * s.y) + Math.sin(t * s.f + s.ph) * 3;
        const k = near(x);
        const a = 1;
        const col = s.h < 0.68 ? warm(k, a) : cool(k, a);
        g.globalAlpha = thin(s.c);
        g.beginPath();
        g.fillStyle = col;
        g.shadowColor = col;
        g.shadowBlur = 8 + 12 * k;
        g.arc(x, y, s.r * (1.3 + 0.9 * k), 0, 6.29);
        g.fill();
      }
      g.shadowBlur = 0;
      for (const e of embers) {
        const life = ((t + e.at) % 3) / 3;
        const y = h - life * e.v * 3;
        if (y < 0) continue;
        const x = e.x * w + Math.sin((t + e.at) * 2) * 5;
        g.globalAlpha = thin(e.c);
        g.beginPath();
        g.fillStyle = warm(near(x), (1 - life) * 1);
        g.arc(x, y, e.r, 0, 6.29);
        g.fill();
      }
      if (!still) raf = requestAnimationFrame(frame);
    };
    wake.current = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    wake.current();
    return () => {
      wake.current = () => {};
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
