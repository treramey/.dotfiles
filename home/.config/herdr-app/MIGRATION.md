# Herdr 1 migration

Migrated from `~/.config/herdr/config.toml` to Herdr app 0.1.6 and core 0.1.13.
The old config and plugins remain unchanged. New files live in the dotfiles
repository under `home/.config/herdr-app/`. Herdr Core uses its defaults.
Only owned files are linked into the app home. Generated state stays outside Git.

## Active controls

`Ctrl+Space` is still the prefix. Release it, then press the second key.
The app's shipped shortcuts remain available too. Use `prefix+?` for help.

- Spaces: `Shift+N` creates one with a name prompt. `Shift+W` renames it.
  `Shift+D` closes it. `Shift+K` and `Shift+J` move between spaces.
- `s` and `Shift+S` open the built-in picker for tabs, spaces, and agents.
  This replaces workspace navigation, not Sesh directory search.
- `w` opens the Worktrunk picker in `personal` and `github-workspace`.
  In other layouts it opens the built-in picker.
- `Ctrl+F` and `prefix+t` open the Sesh Desktop picker for live spaces,
  configured sessions, and zoxide directories. `Ctrl+F` no longer reaches
  terminal programs. The port lives in `~/Work/herdr-plugin-sesh-fork/desktop/`,
  linked as `~/.config/herdr-app/mods/sesh`. Its helper is
  `~/.local/bin/herdr-sesh-desktop`. See the port's README for rebuild steps
  and limits. Configured pane layouts are not ported.
- Tabs: `c` creates one without a name prompt. `p` and `Right` move between tabs.
  `1` through `9` select a tab. `Shift+,` renames it. `Shift+X` closes it.
- Panes: `v` splits right, `h` splits down, `x` closes, and `m` zooms.
  `Tab` and `Shift+Tab` cycle panes in the current tab.
  `Ctrl+H/J/K/L` focus the pane to the left/down/up/right in every layout.
- `Alt+1` through `Alt+9` after the prefix focus agents in model order.
  That order can differ from the sidebar's priority order.
- In `2code`, `personal`, and `github-workspace`, `prefix+g` opens interactive
  lazygit in a centered dialog without changing tabs or panes. It uses the
  focused terminal's working directory and machine, or the space's folder
  when no terminal is focused. The target machine needs Git and lazygit on
  its PATH. Press `q` in lazygit or click **Close**. Pressing the shortcut
  again leaves the open dialog alone. In `2code`, `Ctrl+Shift+G` still opens
  the diff viewer.
- `l` returns to the previous app space, not the last Sesh session. `b` toggles
  the sidebar. `,` opens settings.
- `d` and `q` close the window. Core terminals keep running.

The `personal` layout contains a zero-height `personal-keys` mod for Fish
launches, pane cycling, agent selection, and previous-space navigation.
Those helpers only run in this layout. New local terminals created by these
shortcuts start Fish as a login shell. Remote tabs and splits use the remote
machine's default shell. Mouse buttons and shipped creation shortcuts still
use the core's default shell. Switch back with
`herdr-app do layout.switch --name personal` if needed.

In the personal layout, Worktrunk, Sesh, the built-in picker, and the new-space
prompt use a serialized open-once hotkey handler. Repeated shortcuts leave the
existing interface and its input untouched, even when another overlay is above
it. Closing it permits the shortcut to open it again. This guards our hotkeys,
not direct `mod.open` commands or shipped layouts.

In `2code`, `Ctrl+F` opens a machine-scoped adaptation of the
[Sesh picker](https://github.com/fullerzz/herdr-plugin-sesh). Type a name
or path, inspect the highlighted result in the preview, and press Enter to
switch to an existing space or open the selected directory or session.
`Ctrl+M` switches machines without mixing their results. To test the installed
picker, focus a local space in 2code and run `bash checks/herdr-2code-sesh.sh`.
The check creates and removes its own temporary directory and space.
To check the sidebar as well, run `bash checks/herdr-sidebar.sh /absolute/path 'visible text'`
with an existing local workspace or a zoxide directory. It checks the sidebar
on selection, before waiting for Git discovery, and restores the previous focus.

`Ctrl+W` opens the native Worktrunk picker in the personal layout. It lists
`wt list` results for the focused repository on its machine. Both Enter and
Ctrl+Enter select an existing space for that worktree when available. Otherwise,
Enter creates a new space with a shell. Ctrl+Enter creates one with the agent selected in the
header dropdown, initially Pi. Neither action types into the active terminal.
This still replaces shell word deletion.
See `mods/worktrunk/README.md` for requirements and limits.

## Settings

- Sounds are disabled. Zoom stays at 1.
- `herdr-app-theme` copies Omarchy's current palette into
  `~/.config/herdr-app/themes/omarchy-terminal.json`. Terminal colors stay intact.
  Semantic-only palettes are resolved with `omarchy theme color`. The UI uses
  Omarchy's foreground, background, accent, muted text, and `shell.toml` control
  fills and borders instead of Herdr's generated chrome. Without `shell.toml`,
  control states use Omarchy's default foreground blends.
  The `theme-set.d/20-herdr-app` hook refreshes it after a theme change.
  Run `herdr-app-theme` to apply it manually. On the `personal` and `main`
  layouts, the hook briefly selects an identical temporary theme and back to
  clear Herdr 0.1.9's color cache. It does not restart the app or its terminals.
  Other layouts keep their own looks. Generated theme files stay outside Git.
- The UI uses the desktop's current CaskaydiaMono Nerd Font. The terminal
  keeps MonoLisa Variable at 11 px. Pane corners are square, matching the current
  Hyprland rounding of 0. Focus borders use the shell's focus color.
  Shipped mods and native dialogs still own their internal corner radii.
- The cloned layout keeps pane gaps, borders, and named headers. The sidebar
  starts at 269 logical pixels, with a 151 to 302 pixel resize range. These
  approximate the old 32-column width and 18 to 36 column limits.
- Agent priority sorting and unnamed new tabs already match shipped defaults.

## Not migrated

These shortcuts remain unbound because their old implementations do not work here:

- Smart-splits handoff between Neovim splits and Herdr panes. The Desktop
  bindings move between Herdr panes directly.
- Annotate `prefix+a`, `Shift+A`, `Ctrl+A`, `Shift+M`, `o`, `Shift+O`, and `Ctrl+O`.
- Film Planner `prefix+n` and Pi/Neovim `prefix+Shift+E`. Their existing shell
  scripts still call the old `herdr` API and need separate ports.
- Copy mode `prefix+y` and resize mode `prefix+Shift+R`.
- Navigate-mode movement keys. The new picker has its own arrow-key navigation.
- Reload `prefix+r`. The app reloads owned settings and keys on save.

The app has no direct settings for the old mobile-width threshold, focus redraw,
Ctrl-modified right-click, scroll-line count, toast placement and delay, clipboard
toasts, status-dot style, or blanket close confirmation. Native menus, scrolling,
toasts, and close prompts retain their shipped behavior. Shift+right-click opens
the app menu. No unsupported keys were added to settings.json.

The old onboarding flag, update channel, SSH-config management, nested-session
restriction, and experimental flags were not copied. Core handles persistence
and terminal capabilities itself. Restoring a lost terminal gives it a shell,
not the old `resume_agents_on_restore` behavior.

The original app keys and settings were backed up under
`~/.local/state/herdr-app/migration-backup-20261029-124850/`.
