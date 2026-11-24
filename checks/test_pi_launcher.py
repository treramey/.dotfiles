"""Run with python -m unittest discover -s checks -p 'test_pi_launcher.py'."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


LAUNCHER = Path(__file__).resolve().parents[1] / "home/.local/bin/pi"
RECORDER_FLAGS = [
    "--no-extensions",
    "--no-skills",
    "--no-prompt-templates",
    "--no-context-files",
]


class PiLauncherTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.runtime = self.root / "runtime"
        self.runtime.mkdir()
        tools = self.root / "bin"
        tools.mkdir()
        mise = tools / "mise"
        mise.write_text(
            f"#!{sys.executable}\n"
            "import json, os, sys\n"
            "if sys.argv[1] == 'use':\n"
            "    sys.exit(int(os.environ.get('TEST_MISE_USE_EXIT', '0')))\n"
            "assert sys.argv[1:4] == ['x', 'npm:@earendil-works/pi-coding-agent', '--']\n"
            "print(json.dumps({'args': sys.argv[4:], "
            "'cache_disabled': os.environ.get('NODE_DISABLE_COMPILE_CACHE')}))\n"
            "sys.exit(int(os.environ.get('TEST_PI_EXIT', '0')))\n"
        )
        mise.chmod(0o755)
        self.env = {
            **os.environ,
            "PATH": f"{tools}:{os.environ['PATH']}",
            "XDG_RUNTIME_DIR": str(self.runtime),
            "TMPDIR": str(self.root),
        }
        self.env.pop("NODE_DISABLE_COMPILE_CACHE", None)

    def launch(self, cwd, args, **env):
        cwd.mkdir(exist_ok=True)
        return subprocess.run(
            [str(LAUNCHER), *args], cwd=cwd, env={**self.env, **env},
            capture_output=True, text=True, timeout=5,
        )

    def test_recorder_disables_cache_and_storage_extensions_without_changing_prompt(self):
        args = ["-p", "--no-tools", "--no-session", "literal $HOME 'prompt' with spaces"]
        result = self.launch(self.runtime / "omarchy-meeting-recorder-agent-123-456", args)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {
            "args": ["pi", *RECORDER_FLAGS, *args], "cache_disabled": "1",
        })

    def test_normal_pi_and_unrelated_headless_calls_keep_extensions_and_cache(self):
        for args in ([], ["-p", "--no-tools", "--no-session", "hello"]):
            with self.subTest(args=args):
                result = self.launch(self.root / "project", args)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(json.loads(result.stdout), {
                    "args": ["pi", *args], "cache_disabled": None,
                })

    def test_recorder_fallback_temp_directory_is_also_isolated(self):
        self.env.pop("XDG_RUNTIME_DIR")
        result = self.launch(self.root / "omarchy-meeting-recorder-agent-123-456", ["-p"])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {
            "args": ["pi", *RECORDER_FLAGS, "-p"], "cache_disabled": "1",
        })

    def test_unrelated_pi_preserves_explicit_cache_setting_and_exit_status(self):
        result = self.launch(self.root / "project", ["--version"],
                             NODE_DISABLE_COMPILE_CACHE="0", TEST_PI_EXIT="23")
        self.assertEqual(result.returncode, 23, result.stderr)
        self.assertEqual(json.loads(result.stdout), {
            "args": ["pi", "--version"], "cache_disabled": "0",
        })

    def test_mise_failure_does_not_launch_pi(self):
        result = self.launch(self.root / "project", [], TEST_MISE_USE_EXIT="7")
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, "")


if __name__ == "__main__":
    unittest.main()
