"""Run with python -m unittest discover -s checks -p 'test_herdr_app_theme.py'."""

import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "home/.local/bin/herdr-app-theme"
THEME = runpy.run_path(str(SCRIPT))


def palette(background="#000000", foreground="#ffffff"):
    return {
        "background": background,
        "foreground": foreground,
        "accent": "#808080",
        "cursor": foreground,
        "selection_background": "#404040",
        **{f"color{i}": f"#{i:02x}{i:02x}{i:02x}" for i in range(16)},
    }


class HerdrThemeTests(unittest.TestCase):
    def test_github_layout_refreshes_live_palette_and_keeps_queued_theme_resolvable(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            (home / "herdr-app.sock").touch()
            calls = []

            def run(argv, **kwargs):
                calls.append(argv[1:])
                return subprocess.CompletedProcess(argv, 0, json.dumps({"layout": "github-workspace"}), "")

            theme = THEME["build_herdr_theme"](palette(), {})
            with patch("shutil.which", return_value="herdr-app"), patch("subprocess.run", side_effect=run):
                THEME["refresh_herdr_theme"](home, theme)
            self.assertEqual(calls, [
                ["status"],
                ["do", "app.theme", "--name", "omarchy-terminal-refresh"],
                ["do", "app.theme", "--name", "omarchy-terminal"],
            ])
            # IPC acceptance can precede the layout consuming the queued theme.
            self.assertEqual(json.loads((home / "themes/omarchy-terminal-refresh.json").read_text()), theme)

    def test_terminal_palette_and_ui_foreground_are_not_replaced_by_herdr_defaults(self):
        for background, foreground in (("#101010", "#c0c0c0"), ("#eeeeee", "#202020")):
            with self.subTest(background=background):
                source = palette(background, foreground)
                result = THEME["build_herdr_theme"](source, {})
                self.assertEqual(result["ansi"], [source[f"color{i}"] for i in range(16)])
                self.assertEqual(result["selection"], source["selection_background"])
                self.assertEqual(result["cursor"], foreground)
                self.assertEqual(result["colors"]["foreground"], foreground)
                self.assertEqual(result["colors"]["chrome"], background)
                self.assertEqual(result["colors"]["accent"], source["accent"])
                self.assertNotEqual(result["colors"]["accent"], source["color6"])

    def test_shell_state_colors_and_surface_references_are_composited(self):
        shell = {
            "bar": {"background": "foreground", "background-alpha": 0.5},
            "hyprland": {"active-border": "#ff0000 #00ff00 45deg"},
            "popups": {"background": "hyprland.active-border"},
            "controls": {
                "normal-color": "#ff0000",
                "normal-fill-alpha": 0.2,
                "normal-border": "#00ff00",
                "normal-border-alpha": 0.4,
                "hover-cursor-color": "accent",
                "hover-cursor-fill-alpha": 0.5,
                "selected-color": "foreground",
                "selected-fill-alpha": 0.25,
                "focus-color": "#0000ff",
                "focus-border-alpha": 0.6,
            },
        }
        colors = THEME["build_herdr_theme"](palette(), shell)["colors"]
        self.assertEqual(colors["chrome"], "#808080")
        self.assertEqual(colors["popover"], "#ff0000")
        self.assertEqual(colors["raised"], "#330000")
        self.assertEqual(colors["border"], "#006600")
        self.assertEqual(colors["hover"], "#404040")
        self.assertEqual(colors["selected"], "#404040")
        self.assertEqual(colors["ring"], "#000099")

    def test_accent_button_text_chooses_the_more_readable_palette_color(self):
        for accent, expected in (("#dddddd", "#000000"), ("#222222", "#ffffff")):
            source = {**palette(), "accent": accent}
            colors = THEME["build_herdr_theme"](source, {})["colors"]
            self.assertEqual(colors["accent_foreground"], expected)

    def test_secondary_text_is_readable_on_picker_rows_without_changing_ansi_colors(self):
        for background, foreground, muted in (
            ("#0b0c16", "#ddf7ff", "#2d3450"),
            ("#fafafa", "#202020", "#d8d8d8"),
        ):
            with self.subTest(background=background):
                source = {**palette(background, foreground), "muted": muted, "color8": muted}
                theme = THEME["build_herdr_theme"](source, {})
                colors = theme["colors"]
                for role, minimum in (("muted", 5.5), ("dim", 4.5)):
                    self.assertNotEqual(colors[role], foreground)
                    for surface in ("popover", "hover", "selected"):
                        ratio = THEME["contrast_ratio"](colors[role], colors[surface])
                        self.assertGreaterEqual(ratio, minimum, f"{role} on {surface}")
                self.assertEqual(theme["ansi"][8], muted)

    def test_invalid_colors_and_cyclic_shell_references_fail_before_writing(self):
        for source, shell in (
            ({**palette(), "accent": "invalid"}, {}),
            ({**palette(), "color15": "#12345"}, {}),
            (palette(), {"popups": {"background": "popups.background"}}),
            (palette(), {"controls": {"normal-fill-alpha": float("nan")}}),
        ):
            with self.subTest(source=source, shell=shell), self.assertRaises(ValueError):
                THEME["build_herdr_theme"](source, shell)

    def test_cli_handles_symlink_theme_switches_and_keeps_last_good_palette(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            current = root / "state/omarchy/current"
            current.mkdir(parents=True)
            app_home = root / "app"
            env = {**os.environ, "XDG_STATE_HOME": str(root / "state"), "HERDR_APP_HOME": str(app_home)}

            def sync():
                return subprocess.run([sys.executable, str(SCRIPT)], env=env, capture_output=True, text=True)

            for name, source in (("dark", palette()), ("light", palette("#ffffff", "#000000"))):
                theme_dir = root / name
                theme_dir.mkdir()
                (theme_dir / "colors.toml").write_text(
                    "\n".join(f'{key} = "{value}"' for key, value in source.items()))
                (current / "theme").unlink(missing_ok=True)
                (current / "theme").symlink_to(theme_dir)
                result = sync()
                self.assertEqual(result.returncode, 0, result.stderr)
                output = app_home / "themes/omarchy-terminal.json"
                self.assertEqual(json.loads(output.read_text())["background"], source["background"])

            previous = output.read_bytes()
            modified = output.stat().st_mtime_ns
            self.assertEqual(sync().returncode, 0)
            self.assertEqual(output.stat().st_mtime_ns, modified)
            (current / "theme/colors.toml").write_text('background = "broken"')
            self.assertNotEqual(sync().returncode, 0)
            self.assertEqual(output.read_bytes(), previous)
            self.assertEqual(list(output.parent.iterdir()), [output])


if __name__ == "__main__":
    unittest.main()
