// Fusion: one tab mixes several repos. The tab's terminal, and the Claude session in it,
// see only those repos.

mod fsx;
mod git;
mod projects;
mod session;
mod pty;
mod shot;
mod tab;
mod watch;

/// An app opened from the Dock or the Finder gets launchd's PATH (/usr/bin:/bin:…), not the
/// user's: git would not find its credential helpers (gh in /opt/homebrew/bin) or hooks.
/// So the PATH comes from the user's login shell, once, before anything runs git.
/// The shell's own output (a prompt, a greeting) is around the markers and is dropped.
fn login_path() {
    use std::io::Read;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};
    const MARK: &str = "__FUSION_PATH__";
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let Ok(mut child) = Command::new(&shell)
        .args(["-ilc", &format!("printf '{MARK}%s{MARK}' \"$PATH\"")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    else {
        return;
    };
    // A shell whose startup files wait for something must not hold the app.
    let deadline = Instant::now() + Duration::from_secs(3);
    while child.try_wait().ok().flatten().is_none() {
        if Instant::now() > deadline {
            let _ = child.kill();
            return;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let mut out = String::new();
    let _ = child.stdout.take().map(|mut s| s.read_to_string(&mut out));
    if let Some(path) = out.split(MARK).nth(1).filter(|p| p.contains('/')) {
        std::env::set_var("PATH", path);
    }
}

fn main() {
    login_path();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(projects::Projects::default())
        .manage(pty::Ptys::default())
        .manage(watch::Watches::default())
        .invoke_handler(tauri::generate_handler![
            projects::projects_load,
            projects::project_add,
            projects::project_clone,
            projects::layout_load,
            projects::layout_save,
            fsx::read_dir,
            fsx::read_file,
            fsx::write_file,
            git::git_status,
            git::git_head_file,
            git::git_fetch,
            git::git_branches,
            git::git_switch,
            git::git_publish,
            git::github_url,
            git::open_url,
            tab::tab_sync,
            tab::tab_close,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            pty::pty_states,
            shot::screenshot,
        ])
        .run(tauri::generate_context!())
        .expect("Fusion failed to start");
}
