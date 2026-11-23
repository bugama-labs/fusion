"""The "How it works" video kit, from scooper's recorder (scooper/docs/demo/record_release_demo.py):
a hand-drawn marker layer over the real UI (circles, frames, notes, a step label, title
cards, a big cursor with a click ripple), a natural voice-over (Kokoro, local), a small
synthesized lounge track ducked under the voice, the mux with ffmpeg, and <video>.chapters.json
for the in-app player. record_fusion_demo.py brings the story; this file is the craft.
"""
import os
import subprocess
import time
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np

KOKORO = Path(os.getenv("KOKORO_DIR", "/tmp/kokoro"))
VOICE, SPEED = "af_heart", 0.98  # Kokoro's warm US English voice
SR = 44100
FF = imageio_ffmpeg.get_ffmpeg_exe()
# Sketch layer: marker circles, arrows, handwritten notes, check marks,
# a step label, subtitles and title cards. Drawn over the app, not zoomed.
OVERLAY = r"""
(() => {
  if (window.__sk) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&display=block';
  const css = `
  :root{--marker:#FFD84D;--chalk:#F6F2E6;--mint:#6FE8C8;--ink:rgba(14,18,24,.94)}
  #sk-svg{position:fixed;inset:0;width:100vw;height:100vh;z-index:99990;pointer-events:none;overflow:visible}
  #sk-svg path{fill:none;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 2px 6px rgba(0,0,0,.55))}
  .sk-note{position:fixed;z-index:99991;pointer-events:none;font:700 54px/1.05 Caveat,"Marker Felt","Bradley Hand",cursive;
    color:var(--marker);text-shadow:0 3px 14px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.9);white-space:nowrap;
    opacity:0;transform-origin:left center;transition:opacity .35s ease, transform .35s cubic-bezier(.2,1.4,.4,1)}
  .sk-note.on{opacity:1}
  .sk-note em{font-style:normal;color:var(--marker)}
  #sk-step{position:fixed;left:50%;top:26px;transform:translateX(-50%);z-index:99992;pointer-events:none;
    font:700 50px/1 Caveat,"Marker Felt",cursive;color:var(--marker);text-shadow:0 3px 14px rgba(0,0,0,.85);
    padding:10px 26px 14px;opacity:0;transition:opacity .4s ease}
  #sk-step.on{opacity:1}
  #sk-step span{color:var(--marker)}
  #sk-step svg{position:absolute;left:12px;right:12px;bottom:2px;width:calc(100% - 24px);height:16px;overflow:visible}
  #sk-sub{position:fixed;left:48px;right:48px;bottom:36px;z-index:99993;pointer-events:none;max-width:1560px;
    padding:22px 34px 24px;border-radius:18px;background:var(--ink);box-shadow:0 18px 50px -12px rgba(0,0,0,.8), inset 0 0 0 1px rgba(255,255,255,.12);
    font:600 38px/1.32 -apple-system,BlinkMacSystemFont,"SF Pro Display",Inter,system-ui,sans-serif;color:#fff;letter-spacing:-.005em;
    opacity:0;transform:translateY(10px);transition:opacity .3s ease, transform .3s ease}
  #sk-sub.on{opacity:1;transform:none}
  /* Title cards look like the app, not the sketch layer: its sans, its dark, one quiet accent. */
  #sk-card{position:fixed;inset:0;z-index:99995;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;
    background:radial-gradient(ellipse 70% 55% at 50% 38%, #171a20 0%, #0c0d10 70%);opacity:0;transition:opacity .6s ease;pointer-events:none;
    color:#fff;text-align:center;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display",Inter,system-ui,sans-serif}
  #sk-card.on{opacity:1}
  #sk-card .over{margin:0 0 34px;font:600 22px/1 inherit;font-family:inherit;letter-spacing:.32em;text-transform:uppercase;color:rgba(255,255,255,.42)}
  #sk-card h1{margin:0;font-family:inherit;font-size:112px;font-weight:600;line-height:1;letter-spacing:-.035em;color:#fff}
  #sk-card h1 span{color:rgba(255,255,255,.5);font-weight:500}
  #sk-card .rule{width:72px;height:2px;margin:44px 0 38px;border-radius:2px;background:rgba(255,255,255,.22)}
  #sk-card p{margin:0;font-family:inherit;font-size:36px;font-weight:400;line-height:1.45;letter-spacing:-.005em;color:rgba(255,255,255,.62)}
  #sk-card ul{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:auto auto;text-align:left;font-family:inherit;min-width:980px}
  #sk-card li{display:contents}
  #sk-card li b, #sk-card li span{padding:26px 0;border-top:1px solid rgba(255,255,255,.12)}
  #sk-card li:first-child b, #sk-card li:first-child span{border-top:0}
  #sk-card li b{padding-right:64px;font-size:40px;font-weight:600;letter-spacing:-.015em;color:#fff}
  #sk-card li span{font-size:38px;font-weight:400;color:rgba(255,255,255,.62)}
  #sk-cur{position:fixed;left:-100px;top:0;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;z-index:99994;pointer-events:none;
    background:rgba(255,255,255,.95);box-shadow:0 0 0 3px rgba(0,0,0,.35),0 6px 18px rgba(0,0,0,.5);transition:transform .14s ease, opacity .4s}
  #sk-cur.down{transform:scale(.66)}
  #sk-rip{position:fixed;width:90px;height:90px;margin:-45px 0 0 -45px;border-radius:50%;z-index:99994;pointer-events:none;border:3px solid var(--marker);opacity:0}
  #sk-rip.go{animation:sk-rip .6s ease-out}
  @keyframes sk-rip{from{opacity:.95;transform:scale(.35)}to{opacity:0;transform:scale(1.35)}}`;
  const NS = 'http://www.w3.org/2000/svg';
  let svg, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const draw = (d, color, width, ms) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d); p.setAttribute('stroke', color); p.setAttribute('stroke-width', width);
    svg.appendChild(p);
    const len = p.getTotalLength();
    p.style.strokeDasharray = len; p.style.strokeDashoffset = len;
    p.getBoundingClientRect();
    p.style.transition = `stroke-dashoffset ${ms}ms cubic-bezier(.45,.05,.3,1)`;
    p.style.strokeDashoffset = 0;
    return p;
  };
  const ellipse = (cx, cy, rx, ry, turns = 1.14) => {
    const a0 = -2.2 + rnd() * .6, n = 64, pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = a0 + t * turns * Math.PI * 2;
      // smooth wobble + a slight spiral so the stroke overshoots its start, like a hand
      const j = 1 + .028 * Math.sin(a * 2 + seed % 7) + .018 * Math.sin(a * 5 + 1) + t * .045;
      pts.push([cx + Math.cos(a) * rx * j, cy + Math.sin(a) * ry * j]);
    }
    return 'M' + pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join(' L');
  };
  const add = () => {
    document.head.appendChild(link);
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    svg = document.createElementNS(NS, 'svg'); svg.id = 'sk-svg'; document.body.appendChild(svg);
    for (const id of ['sk-step', 'sk-sub', 'sk-card', 'sk-cur', 'sk-rip']) { const d = document.createElement('div'); d.id = id; document.body.appendChild(d); }
    const c = document.getElementById('sk-cur'), r = document.getElementById('sk-rip');
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', e => {
      c.classList.add('down'); r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      r.classList.remove('go'); void r.offsetWidth; r.classList.add('go');
    }, true);
    addEventListener('mouseup', () => c.classList.remove('down'), true);
  };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
  window.__sk = {
    circle(x, y, w, h, color = '#FFD84D') {
      if (h > 110 || w / h > 9) return window.__sk.frame(x, y, w, h, color);  // big areas get a box
      const padX = Math.max(18, w * .1), padY = Math.max(14, h * .3);
      draw(ellipse(x + w / 2, y + h / 2, w / 2 + padX, h / 2 + padY), color, 5.5, 750);
    },
    frame(x, y, w, h, color = '#FFD84D') {
      // a rough marker box: soft corners, slightly uneven sides, overshoots where it started
      const p = 14, x0 = x - p, y0 = y - p, x1 = x + w + p, y1 = y + h + p, r = 22, k = () => (rnd() - .5) * 6;
      const d = `M${x0 + r + 30} ${y0 + k()} L${x1 - r} ${y0 + k()} Q${x1} ${y0} ${x1 + k()} ${y0 + r} L${x1 + k()} ${y1 - r} `
              + `Q${x1} ${y1} ${x1 - r} ${y1 + k()} L${x0 + r} ${y1 + k()} Q${x0} ${y1} ${x0 + k()} ${y1 - r} `
              + `L${x0 + k()} ${y0 + r} Q${x0} ${y0 - 2} ${x0 + r + 70} ${y0 - 4}`;
      draw(d, color, 5, 1000);
    },
    arrow(x1, y1, x2, y2, color = '#FFD84D') {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1;
      const bend = .22, cx = mx - dy * bend, cy = my + dx * bend;
      draw(`M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`, color, 5, 600);
      const ang = Math.atan2(y2 - cy, x2 - cx), L = 26;
      setTimeout(() => {
        draw(`M${x2 - L * Math.cos(ang - .5)} ${y2 - L * Math.sin(ang - .5)} L${x2} ${y2} L${x2 - L * Math.cos(ang + .5)} ${y2 - L * Math.sin(ang + .5)}`, color, 5, 220);
      }, 560);
    },
    check(x, y, color = '#6FE8C8') {
      draw(`M${x - 22} ${y} L${x - 6} ${y + 18} L${x + 26} ${y - 22}`, color, 7, 380);
    },
    note(html, x, y, rot = -3, size = 54) {
      const n = document.createElement('div'); n.className = 'sk-note'; n.innerHTML = html;
      n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.fontSize = size + 'px';
      n.style.transform = `rotate(${rot}deg) scale(.85)`; document.body.appendChild(n);
      n.getBoundingClientRect(); n.classList.add('on'); n.style.transform = `rotate(${rot}deg) scale(1)`;
    },
    clear() {
      svg.querySelectorAll('path').forEach(p => { p.style.transition = 'opacity .3s'; p.style.opacity = 0; setTimeout(() => p.remove(), 320); });
      document.querySelectorAll('.sk-note').forEach(n => { n.classList.remove('on'); setTimeout(() => n.remove(), 360); });
    },
    step(n, title) {
      const el = document.getElementById('sk-step');
      if (!title) { el.classList.remove('on'); return; }
      el.innerHTML = `<span>${n}.</span> ${title}<svg viewBox="0 0 100 10" preserveAspectRatio="none"><path d="M2 6 Q30 2 55 6 T98 5" stroke="#FFD84D" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`;
      el.classList.add('on');
    },
    sub(text) {
      const el = document.getElementById('sk-sub');
      if (!text) { el.classList.remove('on'); return; }
      el.textContent = text; el.classList.add('on');
    },
    card(html) {
      const el = document.getElementById('sk-card'), cur = document.getElementById('sk-cur');
      if (!html) { el.classList.remove('on'); cur.style.opacity = 1; return; }
      el.innerHTML = html; el.classList.add('on'); cur.style.opacity = 0;
    },
  };
})();
"""

# --- voice -------------------------------------------------------------------

def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path)) as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
        return data.reshape(-1, w.getnchannels()).mean(axis=1)


def voice_clips(script: dict, tmp: Path) -> dict:
    """Speak every line once with Kokoro; return {key: mono samples at SR}."""
    from kokoro_onnx import EspeakConfig, Kokoro
    import soundfile as sf

    tts = Kokoro(str(KOKORO / "kokoro-v1.0.onnx"), str(KOKORO / "voices-v1.0.bin"),
                 espeak_config=EspeakConfig(lib_path="/opt/homebrew/lib/libespeak-ng.dylib",
                                            data_path="/opt/homebrew/share/espeak-ng-data"))
    clips = {}
    for key, text in script.items():
        raw, wav = tmp / f"v-{key}-24k.wav", tmp / f"v-{key}.wav"
        samples, rate = tts.create(text, voice=VOICE, speed=SPEED, lang="en-us")
        sf.write(str(raw), samples, rate)
        subprocess.run([FF, "-y", "-loglevel", "error", "-i", str(raw), "-ac", "1", "-ar", str(SR), str(wav)], check=True)
        clips[key] = read_wav(wav)
    return clips


# --- music: a small bossa-lounge groove, synthesized --------------------------

def lounge(seconds: float) -> np.ndarray:
    bpm = 104
    beat = 60 / bpm
    n = int(seconds * SR)
    out = np.zeros(n)
    rng = np.random.default_rng(3)

    def put(sig, at):
        i = int(at * SR)
        if i >= n:
            return
        j = min(n, i + len(sig))
        out[i:j] += sig[: j - i]

    def t_(dur):
        return np.arange(int(dur * SR)) / SR

    def rhodes(f, dur, vel=1.0):
        t = t_(dur + 0.6)
        idx = 2.2 * np.exp(-t / 0.35) + 0.25
        s = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * t))
        s += 0.12 * np.sin(2 * np.pi * 7 * f * t) * np.exp(-t / 0.04)  # tine
        env = np.minimum(1, t / 0.004) * np.exp(-t / 1.1)
        env *= np.clip((dur + 0.6 - t) / 0.25, 0, 1)
        return s * env * 0.16 * vel

    def bass(f, dur):
        t = t_(dur)
        s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) * np.exp(-t / 0.15)
        return s * np.minimum(1, t / 0.006) * np.exp(-t / 0.5) * np.clip((dur - t) / 0.04, 0, 1) * 0.42

    def kick():
        t = t_(0.35)
        f = 45 + 80 * np.exp(-t / 0.035)
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.14) * 0.55

    def rim():
        t = t_(0.08)
        return (0.6 * np.sin(2 * np.pi * 1750 * t) + 0.4 * rng.standard_normal(len(t))) * np.exp(-t / 0.012) * 0.18

    def shaker(vel):
        t = t_(0.09)
        s = rng.standard_normal(len(t))
        s = np.diff(s, prepend=0)  # crude high-pass
        return s * np.exp(-t / 0.025) * np.minimum(1, t / 0.01) * 0.035 * vel

    def vibe(f, dur):
        t = t_(dur + 0.8)
        s = np.sin(2 * np.pi * f * t) * (1 + 0.25 * np.sin(2 * np.pi * 5.5 * t))
        s += 0.25 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.12)
        return s * np.minimum(1, t / 0.003) * np.exp(-t / 0.9) * 0.11

    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    # ii - V - I - VI7 in C, one bar each: rootless Rhodes voicings + bass roots.
    prog = [
        ([53, 57, 60, 64], 38),   # Dm9   F A C E   / D
        ([53, 59, 64, 69], 43),   # G13   F B E A   / G
        ([52, 55, 59, 62], 36),   # Cmaj9 E G B D   / C
        ([55, 61, 65, 70], 45),   # A7b9  G C# F Bb / A
    ]
    comp = [(0.0, 0.45, 1.0), (1.5, 0.4, 0.8), (2.5, 0.35, 0.7), (3.5, 0.5, 0.85)]
    clave = [0, 1.5, 3, 5, 6]  # 3-2 rim clave over two bars (beats)
    hook = [(0, 76, .5), (.5, 79, .5), (1, 81, .75), (2, 79, .5), (2.5, 76, .5), (3, 74, 1),
            (4, 72, .5), (4.5, 74, .5), (5, 76, .5), (5.5, 79, 1.5), (7.5, 84, .5)]  # playful vibes riff

    bars = int(np.ceil(seconds / (4 * beat))) + 1
    for b in range(bars):
        t0 = b * 4 * beat
        chord, root = prog[b % 4]
        sw = lambda x: x + (0.06 if (x * 2) % 2 == 1 else 0)  # light swing on off-beats
        if b >= 1:  # band comes in after a bar of groove
            for at, d, v in comp:
                for m in chord:
                    put(rhodes(hz(m), d * beat, v), t0 + sw(at) * beat + rng.uniform(0, .012))
        for at, m, d in ((0, root, 1.4), (1.5, root + 7, .45), (2, root, 1.4), (3.5, root + 7, .45)):
            put(bass(hz(m), d * beat), t0 + at * beat)
        for at in (0, 2, 2.75):
            put(kick(), t0 + at * beat)
        for at in clave:
            if (b % 2) * 4 <= at < (b % 2) * 4 + 4:
                put(rim(), t0 + (at - (b % 2) * 4) * beat)
        for k in range(8):
            put(shaker(1.0 if k % 2 else 0.55), t0 + sw(k * 0.5) * beat)
        if b >= 2 and b % 4 == 2:  # the hook every four bars
            for at, m, d in hook:
                put(vibe(hz(m), d * beat), t0 + at * beat)
    # A little room: short echoes.
    for d, g in ((0.11, .22), (0.23, .14), (0.37, .08)):
        k = int(d * SR)
        out[k:] += g * out[:-k]
    fade = int(2.5 * SR)
    out[:int(0.6 * SR)] *= np.linspace(0, 1, int(0.6 * SR))
    out[-fade:] *= np.linspace(1, 0, fade)
    return out / (np.max(np.abs(out)) + 1e-9)


def soundtrack(path: Path, seconds: float, cues: list, clips: dict) -> None:
    n = int(seconds * SR)
    voice = np.zeros(n)
    for at, key in cues:
        c = clips[key]
        i = int(max(0, at) * SR)
        j = min(n, i + len(c))
        voice[i:j] += c[: j - i]
    music = lounge(seconds)[:n]
    # Duck the music under the voice (smoothed envelope).
    env = np.convolve(np.abs(voice), np.ones(int(0.25 * SR)) / int(0.25 * SR), mode="same")
    duck = 1 - 0.55 * np.clip(env / (np.max(env) * 0.25 + 1e-9), 0, 1)
    mix = 0.30 * music * duck + 0.95 * voice / (np.max(np.abs(voice)) + 1e-9)
    mix /= max(1.0, np.max(np.abs(mix)) / 0.95)
    stereo = np.stack([mix, mix], axis=1)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((stereo * 32767).astype(np.int16).tobytes())



def mux(video: str, trim: float, length: float, track: Path, out: Path) -> None:
    subprocess.run([FF, "-y", "-loglevel", "error", "-ss", f"{trim:.2f}", "-t", f"{length:.2f}", "-i", video, "-i", str(track),
                    "-map", "0:v", "-map", "1:a", "-shortest",
                    "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)], check=True)


def write_chapters(cues: list, chapters: dict, out: Path) -> None:
    """<video>.chapters.json next to the video: [{"t": seconds, "title": ...}] for the player's sections."""
    import json
    result = [{"t": 0.0, "title": "Intro"}]
    for at, key in cues:
        title = chapters.get(key)
        if title and title not in {c["title"] for c in result}:  # a section that resumes stays one chapter
            result.append({"t": round(max(0.0, at), 1), "title": title})
    if len(result) > 1 and result[1]["t"] < 2:  # the first section starts right away: no separate intro
        result.pop(0)
        result[0]["t"] = 0.0
    out.with_suffix(".chapters.json").write_text(json.dumps(result, indent=1) + "\n")
