set -l local_env "$HOME/.local/bin/env.fish"
if test -r "$local_env"
    source "$local_env"
end

# Environment variables
set -gx XDG_CONFIG_HOME "$HOME/.config"

# Herdr embeds Ghostty's VT engine. Its Kitty graphics renderer is enabled in
# the Herdr config, but it does not set TERM_PROGRAM itself. Advertise the
# supported graphics protocol so Pi renders images instead of placeholders.
if set -q HERDR_ENV
    set -gx TERM_PROGRAM ghostty
end

# Pi image previews can use Kitty graphics passthrough inside tmux when the
# outer terminal supports it. Other terminals fall back to ANSI block previews.
if test "$TERM_PROGRAM" = ghostty; or test "$TERM_PROGRAM" = kitty; or test "$TERM_PROGRAM" = WezTerm; or set -q KITTY_WINDOW_ID; or set -q WEZTERM_PANE
    set -gx PI_TMUX_IMAGE_PROTOCOL kitty
end

# Prefer Bitwarden Desktop's SSH agent when its socket is available. Fall back
# to the user-systemd agent so SSH remains usable when Bitwarden is not running.
if test -S "$HOME/.bitwarden-ssh-agent.sock"
    set -gx SSH_AUTH_SOCK "$HOME/.bitwarden-ssh-agent.sock"
else if set -q XDG_RUNTIME_DIR; and test -S "$XDG_RUNTIME_DIR/ssh-agent.socket"
    set -gx SSH_AUTH_SOCK "$XDG_RUNTIME_DIR/ssh-agent.socket"
end

set -gx EZA_CONFIG_DIR "$HOME/.config/eza"

# .NET / Azure DevOps
set -gx ARTIFACTS_CREDENTIALPROVIDER_SESSIONTOKENCACHE_ENABLED true
set -gx ARTIFACTS_CREDENTIALPROVIDER_MSAL_FILECACHE_ENABLED true
