# Omarchy dotfiles

Configuration under `home/` is symlinked into `$HOME` with GNU Stow.
Edit the source files directly. Changes are live without applying or watching.

```sh
sudo pacman -S stow
git clone https://github.com/treramey/.dotfiles.git ~/.dotfiles
cd ~/.dotfiles
./dot init
```

`dot stow` is the default command. It refreshes file symlinks without folding
shared directories, so application state stays outside this repository.
Pi, shared skills, and the Neovim submodule use whole-directory live links.
Missing submodules are initialized. Existing checkouts are not reset.

```sh
dot status             # preview links and conflicts without writing
dot stow               # refresh symlinks
dot doctor             # check links and submodule state
dot unstow             # remove owned links, preserve unrelated files
dot edit               # open this repository in $EDITOR
```

## Moving from copied files

Existing files cause a conflict instead of being overwritten.
Run `./dot stow --backup` to move conflicting files into
`~/.dotfiles-backup-*` and link the repository versions.
Compare those backups before deleting them. Do not use Stow's `--adopt`,
which replaces repository files with deployed copies.

The CLI no longer uses chezmoi or Watchman. Remove any old auto-apply watcher
before migration. Installed tools and their state are not deleted automatically.

Credentials, generated palettes, dependency trees, and plugin output are
excluded by `home/.stow-local-ignore` and Git ignore rules.

## Automatic Teams recording

The systemd user unit is managed locally, not installed by Stow. On a new
machine, provide a user unit named `teams-meeting-autorecord.service` that runs
`/usr/bin/python %h/.local/bin/teams-meeting-autorecord.py`.

`teams-meeting-autorecord.service` records calls in Teams for Linux's selected
account using its local D-Bus call status. Set `dbusControl.enabled` to `true`
in your local `~/.config/teams-for-linux/config.json`, restart Teams, then
enable the watcher:

```sh
systemctl --user enable --now teams-meeting-autorecord.service
journalctl --user -u teams-meeting-autorecord.service -f
```

The recorder opens in a fresh compact window. The bar widget shows its status.
Recording stops after Teams has been disconnected for five seconds, then the
recorder transcribes normally into `~/Documents/Meetings`. A new call can record
while the previous meeting transcribes. Use a floating Meeting Recorder window
rule in Hyprland so compact mode can shrink the window.

Manual recordings are left alone. Pause stays paused. Manually stopping an
automatic recording prevents another start during that call. Keep its generated
title until the recording finishes; renaming it relinquishes automatic control.
This is local microphone and computer-audio capture, not Teams cloud recording.
It does not notify other participants. Normal recorder settings still apply,
including webcam capture and any configured actions or agent-generated chapters.

Disable automatic recording with
`systemctl --user disable --now teams-meeting-autorecord.service`. This also stops
any recording owned by the watcher. Check failures in its journal.

### Private transcript uploads to adrive

The recorder's `config.toml` enables the automatic action
`Upload transcript privately to adrive`. It uploads only `transcript.md` through
`~/.local/bin/adrive`, using the meeting date and title as its name. The CLI must
already be logged in. Audio and video stay local.

Uploads run after transcription and chapters finish, including imports and
**Transcribe again**. Each run creates a new private file. Failures appear in the
recorder; retry from its **Actions** menu. Set `auto = false` in
`home/.config/omarchy-meeting-recorder/config.toml` to make uploads manual.
