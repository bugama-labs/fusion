# Fusion

A small macOS IDE where **a tab is a mix of repos**. Each repo gets a code pane, one terminal sits under them, and `claude` in that terminal reaches exactly those repos.

![A tab with two repos side by side and Claude working in the terminal under them](docs/media/fusion.svg)

- **Tabs that mix repos.** Drag projects onto a tab. Claude's access follows the tab.
- **An editor that keeps up.** Edits from Claude show as they happen, with change bars and a diff against HEAD.
- **Terminals.** Split like iTerm. They come back after a restart, running what they ran.
- **Tasks.** A board per tab (To do, In progress, Done, Archive), with reminders and flags.
- **Sets.** Save some tabs as a set, close them all, and open them again later.
- **⌘K.** Jump to any tab, set or project.

![The tasks board: a card moves to Done, and a new task is added from the round button](docs/media/tasks.svg)

![⌘K: typing "win" finds a saved set and a project](docs/media/palette.svg)

*The pictures use a made-up workspace.*

## Install

Apple Silicon, macOS 13 or later.

```sh
gh release download -R yevgeniyo-ps/fusion -p '*.dmg'
open Fusion_*_aarch64.dmg
```

Drag **Fusion** to **Applications**. The app is signed ad hoc: if you downloaded the DMG in a browser, clear the quarantine once with `xattr -dr com.apple.quarantine /Applications/Fusion.app`.

For the Claude features, put the [`claude` CLI](https://docs.claude.com/en/docs/claude-code) on your PATH.

## Build

Node 24+, Rust and the Xcode Command Line Tools.

```sh
npm ci
npm run tauri build      # the app and the DMG, in src-tauri/target/release/bundle/
npm run tauri dev        # development
```

## How the scoping works

Each tab has a folder in `~/Library/Application Support/dev.fusion.ide/tabs/<id>/` with a `CLAUDE.md` and a symlink per project. In the tab's terminal, `claude` starts in that folder with one `--add-dir` per project. Add or remove a project and the session restarts with `--resume`: the conversation stays, the access follows the tab.

Your data (projects, tabs, terminals) lives in `~/Library/Application Support/dev.fusion.ide/`.

## License

MIT
