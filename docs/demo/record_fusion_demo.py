"""Record Fusion's "How it works" video (public/demo/fusion-how-it-works.mp4).

Fusion's UI in Chrome on the made-up backend in src/mock (an "acme" home: storefront,
payments-api, infra), never on real projects. The sketch layer, voice, music and mux are
scooper's (kit.py).

    npm run dev:mock                           # the UI on the mock, on :1421
    brew install espeak-ng                     # phonemes for the voice model
    python3 -m venv /tmp/demo && /tmp/demo/bin/pip install playwright imageio-ffmpeg numpy kokoro-onnx soundfile phonemizer-fork
    # voice model (Kokoro, Apache-2.0) into /tmp/kokoro:
    #   https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
    #   https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
    /tmp/demo/bin/python docs/demo/record_fusion_demo.py public/demo/fusion-how-it-works.mp4

DRY=1 runs the story without voice or video and saves a screenshot per scene into
/tmp/fusion-demo-dry, to check the clicks before a take.
"""
import os
import shutil
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import kit  # noqa: E402

BASE = os.getenv("FUSION_MOCK_URL", "http://localhost:1421")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "fusion-how-it-works.mp4")
TMP = Path("/tmp/fusion-demo-video")
DRY = os.getenv("DRY") == "1"
SHOTS = Path("/tmp/fusion-demo-dry")
W, H, ZOOM = 1920, 1200, 1.25  # 1536 CSS px: room for two panes and the sidebar
SR = kit.SR
CHAPTERS: dict = {}

SCRIPT = {
    "intro": "This is Fusion. An editor where a tab is a mix of repos, and Claude sees exactly that mix.",
    "projects": "On the left are your projects: every checkout you work on.",
    "clone": "To add one, clone it. Paste the repo, and Fusion checks it out next to the others.",
    "import": "Or import from GitHub: give it your org, pick the repos you need, and Fusion checks them all out, and adds them.",
    "mix": "Now, mix. Drag a project into the window, and it becomes a tab.",
    "mix2": "Drag another one in. Each project gets its own pane, and one terminal sits under them.",
    "panes": "Every pane has its files, coloured by git, and an editor that shows what changed against HEAD.",
    "claude": "Start claude in the tab's terminal. It can reach exactly the projects in this tab, nothing else.",
    "edit": "Ask for a change, and watch it land in the editor as it happens: the diff, live.",
    "tokens": "The header counts the session's tokens, and what they would cost on the API.",
    "scope": "Remove a project from the tab, and claude restarts without it. The conversation stays. The access is gone.",
    "scope2": "Ask about payments now, and claude can't reach it.",
    "pull": "When the remote has new commits, Pull lights up with the count. Claude is busy in the terminal, so the pull runs in the background.",
    "branch": "Each project shows its branch. Click it to switch, or to create a new branch, and push it, in one step.",
    "search": "Command shift F searches the whole project, the way VS Code does. Click a result to jump to the line.",
    "zoom": "Double-click any block to give it the whole tab. A zoomed project gets a terminal of its own.",
    "unzoom": "Double-click again, and the layout comes back.",
    "terminals": "For plain shells, open a terminal tab, and split it, like iTerm.",
    "restore": "And when you restart Fusion, every terminal comes back in its folder, running what it ran.",
    "outro": "That's Fusion. One tab, one mix, one Claude.",
}


def record(clips: dict):
    dur = {k: (len(v) / SR if v is not None else 1.2) for k, v in clips.items()}
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        opts = dict(viewport={"width": W, "height": H}, color_scheme="dark")
        if not DRY:
            opts.update(record_video_dir=str(TMP), record_video_size={"width": W, "height": H})
        ctx = browser.new_context(**opts)
        ctx.add_init_script("addEventListener('DOMContentLoaded', () => { document.getElementById('root').style.zoom = '%s' })" % ZOOM)
        ctx.add_init_script(kit.OVERLAY)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        t0 = time.monotonic()
        cues, state = [], {"until": 0.0}
        sk = lambda js, *a: page.evaluate(f"(a) => window.__sk.{js}(...a)", list(a))
        now = lambda: time.monotonic() - t0
        shot_n = [0]

        def shot(name):
            if DRY:
                shot_n[0] += 1
                page.screenshot(path=str(SHOTS / f"{shot_n[0]:02d}-{name}.png"))

        def settle():
            left = state["until"] - now()
            if left > 0:
                time.sleep(left)

        def say(key, step=None, title=None):
            settle()
            if title:
                sk("step", step, title)
                CHAPTERS[key] = title
            cues.append((now(), key))
            state["until"] = now() + dur[key] + 0.45

        def box(loc):
            loc.wait_for(state="visible", timeout=10000)
            time.sleep(0.12)
            return loc.bounding_box()

        def circle(loc, color="#FFD84D"):
            b = box(loc)
            sk("circle", b["x"], b["y"], b["width"], b["height"], color)
            return b

        def frame(loc, color="#FFD84D"):
            b = box(loc)
            sk("frame", b["x"], b["y"], b["width"], b["height"], color)
            return b

        def glide(loc, pause=0.3):
            b = box(loc)
            x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
            page.mouse.move(x, y, steps=35)
            time.sleep(pause)
            return x, y

        def click(loc, pause=0.3):
            x, y = glide(loc, pause)
            page.mouse.click(x, y, delay=90)

        def dblclick(loc, pause=0.3):
            x, y = glide(loc, pause)
            page.mouse.dblclick(x, y, delay=60)

        def drag(src, dst):
            s = box(src)
            d = box(dst)
            sx, sy = s["x"] + 40, s["y"] + s["height"] / 2
            page.mouse.move(sx, sy, steps=30)
            time.sleep(0.3)
            page.mouse.down()
            page.mouse.move(sx + 20, sy + 10, steps=6)
            page.mouse.move(d["x"] + d["width"] / 2, d["y"] + d["height"] / 2, steps=45)
            time.sleep(0.35)
            page.mouse.up()
            time.sleep(0.8)

        def type_slow(text, delay=55):
            page.keyboard.type(text, delay=delay)

        aside = page.locator("aside")
        project = lambda name: aside.get_by_text(name, exact=True).first

        page.goto(BASE)
        page.wait_for_selector("text=PROJECTS")
        page.evaluate("() => document.fonts.load('700 60px Caveat')")
        page.mouse.move(W - 300, 300)
        time.sleep(1.0)

        # Title
        trim = now()
        sk("card", "<div class='over'>fusion · How it works</div><h1>A tab is a <span>mix of repos</span></h1><div class='rule'></div>"
                   "<p>Code panes for each project, one terminal under them, and Claude that sees exactly that mix.</p>")
        time.sleep(1.2)
        say("intro")
        settle()
        sk("card", "")
        time.sleep(0.6)
        shot("start")

        # 1. Projects, and cloning one
        say("projects", 1, "Your projects")
        b = frame(aside.locator("div.flex.min-h-0.flex-1").first)
        sk("note", "your checkouts", b["x"] + b["width"] + 30, b["y"] + 20, -3, 50)
        settle()
        sk("clear")

        clone_btn = page.locator("button[title^='Clone Repository']")
        say("clone")
        circle(clone_btn)
        time.sleep(0.5)
        click(clone_btn)
        url = page.get_by_placeholder("git@github.com:org/repo.git")
        url.wait_for()
        sk("clear")
        click(url, 0.2)
        type_slow("git@github.com:acme/analytics.git", 35)
        time.sleep(0.4)
        click(page.get_by_role("button", name="Clone", exact=True))
        page.wait_for_selector("text=Cloning", state="detached", timeout=15000)
        time.sleep(0.6)
        circle(project("analytics"), "#6FE8C8")
        shot("cloned")
        settle()
        sk("clear")

        imp = page.locator("button[title^='Import from GitHub']")
        say("import")
        circle(imp)
        time.sleep(0.4)
        click(imp)
        org = page.get_by_placeholder("https://github.com/acme")
        org.wait_for()
        sk("clear")
        click(org, 0.2)
        page.keyboard.press("Meta+A")
        type_slow("acme", 80)
        click(page.get_by_role("button", name="Show repos"))
        page.wait_for_selector("text=mobile-app")
        time.sleep(0.6)
        for name in ("mobile-app", "design-system"):
            click(page.locator("label").filter(has_text=name).locator("input[type=checkbox]").first, 0.2)
            time.sleep(0.3)
        click(page.get_by_role("button", name="Import 2"))
        page.wait_for_selector("text=2 cloned", timeout=15000)
        time.sleep(0.8)
        shot("imported")
        click(page.get_by_role("button", name="Done"))
        time.sleep(0.6)
        settle()

        # 2. Mix projects in a tab
        say("mix", 2, "Mix them in a tab")
        drag(project("storefront"), page.get_by_text("drag projects here to make a mix"))
        time.sleep(0.6)
        settle()
        say("mix2")
        pane = page.locator("section").filter(has=page.get_by_text("feat/checkout-v2")).first
        drag(project("payments-api"), pane)
        time.sleep(0.8)
        shot("mixed")
        settle()

        # 3. Code panes: git colours, the diff
        say("panes", 3, "Code panes")
        click(page.get_by_role("button", name="src").first, 0.2)
        time.sleep(0.3)
        click(page.get_by_role("button", name="components").first, 0.2)
        time.sleep(0.3)
        cart = page.get_by_role("button", name="Cart.tsx").first
        circle(cart, "#e2c08d")
        click(cart, 0.3)
        time.sleep(1.2)
        shot("diff")
        settle()
        sk("clear")

        # 4. Claude in the tab
        term_hdr = page.locator("section header").filter(has=page.locator("button[title='Type claude in the terminal']")).first
        claude_btn = page.locator("button[title='Type claude in the terminal']")
        say("claude", 4, "Claude in the tab")
        circle(claude_btn, "#d97757")
        time.sleep(0.4)
        click(claude_btn)
        time.sleep(1.4)
        shot("claude")
        settle()
        sk("clear")

        say("edit")
        type_slow("Add a free-shipping banner to the cart", 45)
        time.sleep(0.3)
        page.keyboard.press("Enter")
        time.sleep(5.0)  # the scripted answer edits Cart.tsx: the editor reloads, the diff grows
        shot("edited")
        settle()

        say("tokens")
        time.sleep(1.5)
        circle(term_hdr.locator("span[title*='API list prices']").first, "#d97757")
        shot("tokens")
        settle()
        sk("clear")

        # 5. Access follows the tab
        pay = page.locator("section").filter(has=page.get_by_text("payments-api")).filter(has=page.locator("header")).first
        remove = pay.locator("button[title^='Remove from this tab']").first
        say("scope", 5, "Access follows the tab")
        circle(remove, "#ff8a80")
        time.sleep(0.4)
        click(remove)
        time.sleep(1.6)
        shot("restarted")
        settle()
        sk("clear")

        say("scope2")
        page.locator(".xterm").last.click()
        type_slow("Check the charge handler in payments", 40)
        page.keyboard.press("Enter")
        time.sleep(2.4)
        shot("no-access")
        settle()

        # 6. Pull and branches
        pull = page.locator("button[title*='to pull']").first
        say("pull", 6, "Pull and branches")
        circle(pull, "#4daafc")
        time.sleep(0.6)
        click(pull)
        page.wait_for_selector("text=Pulled in the background", timeout=10000)
        time.sleep(1.2)
        frame(page.locator("text=Pulled in the background").locator("xpath=ancestor::div[contains(@class,'absolute')][1]"))
        time.sleep(1.4)
        shot("pulled")
        settle()
        sk("clear")

        chip = page.locator("button[title='Switch branch']").first
        say("branch")
        circle(chip)
        time.sleep(0.3)
        click(chip)
        time.sleep(0.6)
        type_slow("feat/free-shipping", 45)
        time.sleep(0.5)
        frame(page.get_by_text("Create and push feat/free-shipping"))
        time.sleep(0.6)
        click(page.get_by_text("Create and push feat/free-shipping"))
        time.sleep(1.6)
        shot("branch")
        settle()
        sk("clear")

        # 7. Search
        say("search", 7, "Search the project")
        page.get_by_role("button", name="Cart.tsx").first.click()
        page.keyboard.press("Meta+Shift+F")
        time.sleep(0.5)
        type_slow("formatPrice", 70)
        time.sleep(1.2)
        hit = page.locator("mark", has_text="formatPrice").nth(1)
        circle(hit)
        time.sleep(0.4)
        click(hit)
        time.sleep(1.2)
        shot("search")
        settle()
        sk("clear")

        # 8. Zoom
        store = page.locator("section").filter(has=page.get_by_text("feat/free-shipping")).first
        say("zoom", 8, "Zoom")
        dblclick(store.locator("header").first)
        time.sleep(1.6)
        shot("zoomed")
        settle()
        say("unzoom")
        dblclick(store.locator("header").first)
        time.sleep(1.2)
        settle()

        # 9. Terminal tabs
        say("terminals", 9, "Terminal tabs")
        click(page.locator("button[title^='New terminal tab']"))
        time.sleep(1.0)
        page.locator(".xterm").last.click()
        type_slow("watch kubectl get pods -n shop", 40)
        page.keyboard.press("Enter")
        time.sleep(1.2)
        page.keyboard.press("Meta+D")
        time.sleep(1.0)
        page.keyboard.press("Meta+Shift+D")
        time.sleep(1.2)
        shot("splits")
        settle()

        say("restore")
        time.sleep(0.5)
        settle()
        sk("step", 0, "")

        sk("card", "<div class='over'>fusion</div><h1>Keys</h1><div class='rule'></div><ul>"
                   "<li><b>⌘T · ⌘⇧T</b><span>a new mix · a terminal tab</span></li>"
                   "<li><b>⌘D · ⌘⇧D</b><span>split right · split down</span></li>"
                   "<li><b>⌘⇧F</b><span>search the project</span></li>"
                   "<li><b>⌘⇧2</b><span>screenshot into the terminal</span></li></ul>")
        time.sleep(0.8)
        say("outro")
        settle()
        time.sleep(1.2)
        end = now()

        if errors:
            print("page errors:", *errors[:5], sep="\n  ")
        video = None if DRY else page.video.path()
        ctx.close()
        browser.close()
    return video, trim, end, [(at - trim, key) for at, key in cues]


def main() -> None:
    if DRY:
        shutil.rmtree(SHOTS, ignore_errors=True)
        SHOTS.mkdir(parents=True)
        record({k: None for k in SCRIPT})
        print("dry run: screenshots in", SHOTS)
        return
    shutil.rmtree(TMP, ignore_errors=True)
    TMP.mkdir(parents=True)
    clips = kit.voice_clips(SCRIPT, TMP)
    video, trim, end, cues = record(clips)
    length = end - trim
    track = TMP / "soundtrack.wav"
    kit.soundtrack(track, length + 0.5, cues, clips)
    kit.mux(video, trim, length, track, OUT)
    kit.write_chapters(cues, CHAPTERS, OUT)
    print(OUT, f"{length:.0f}s", f"{OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
