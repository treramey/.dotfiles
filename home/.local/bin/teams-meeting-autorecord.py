#!/usr/bin/python
"""Record Teams calls through its opt-in D-Bus API, never microphone activity."""

from dataclasses import dataclass
from datetime import datetime
import json
import logging
import os
from pathlib import Path
import signal
import socket
import subprocess
import threading
import time

from gi.repository import Gio, GLib


TEAMS_BUS = "com.github.IsmaelMartinez.teams_for_linux"
TEAMS_PATH = "/com/github/IsmaelMartinez/teams_for_linux"
TEAMS_INTERFACE = "com.github.IsmaelMartinez.teams_for_linux.Control"
ACTIVE_RECORDING = {"recording", "paused"}
RECORDER_STATES = ACTIVE_RECORDING | {"off", "idle", "stopping", "transcribing", "done"}
DISCONNECT_GRACE = 5.0
LOG = logging.getLogger("teams-meeting-autorecord")


@dataclass(frozen=True)
class RecorderStatus:
    """Only the live recorder's state and title are needed for safe ownership."""

    state: str
    title: str = ""

    @classmethod
    def parse(cls, line: bytes) -> "RecorderStatus":
        data = json.loads(line)
        if not isinstance(data, dict):
            raise ValueError("Recorder status is not an object")
        state, title = data.get("state"), data.get("title", "")
        if not isinstance(state, str) or state not in RECORDER_STATES:
            raise ValueError("Recorder status has an unknown state")
        if not isinstance(title, str):
            raise ValueError("Recorder status has an invalid title")
        return cls(state, title)


class CallRecordingPolicy:
    """A manual stop suppresses recording until the next observed Teams call."""

    def __init__(self, owned_title: str | None = None):
        self.owned_title = owned_title
        self.handled_call = False
        self.disconnected_since: float | None = None

    def decide(self, in_call: bool | None, recorder: RecorderStatus, now: float) -> str:
        if self.owned_title:
            if recorder.state in ACTIVE_RECORDING and recorder.title == self.owned_title:
                self.handled_call = True
            else:
                # Renaming or replacing a recording relinquishes ownership.
                self.owned_title = None
        if in_call is True:
            self.disconnected_since = None
            if self.handled_call:
                return "wait"
            if recorder.state in ACTIVE_RECORDING:
                self.handled_call = True
                return "wait"
            return "wait" if recorder.state == "stopping" else "start"
        if self.disconnected_since is None:
            self.disconnected_since = now
        if now - self.disconnected_since < DISCONNECT_GRACE:
            return "wait"
        self.handled_call = False
        return "stop" if self.owned_title else "wait"


def read_teams_call(bus: Gio.DBusConnection) -> bool | None:
    """Read selected-profile call state without starting Teams or joining calls."""
    try:
        reply = bus.call_sync(
            TEAMS_BUS, TEAMS_PATH, TEAMS_INTERFACE, "GetState", None,
            GLib.VariantType.new("(s)"), Gio.DBusCallFlags.NO_AUTO_START, 1500, None,
        )
    except GLib.Error as error:
        name = Gio.DBusError.get_remote_error(error)
        if name in {"org.freedesktop.DBus.Error.ServiceUnknown",
                    "org.freedesktop.DBus.Error.NameHasNoOwner"}:
            return None
        raise
    data = json.loads(reply.unpack()[0])
    if not isinstance(data, dict) or type(data.get("inCall")) is not bool:
        raise ValueError("Teams GetState has no Boolean inCall")
    return data["inCall"]


class MeetingRecorder:
    """Bounded local IPC; the GTK app runs outside the watcher's systemd unit."""

    def __init__(self, runtime: Path, stopping: threading.Event):
        self.socket_path = runtime / "omarchy-meeting-recorder.sock"
        self.stopping = stopping

    def status(self) -> RecorderStatus:
        try:
            with socket.socket(socket.AF_UNIX) as client:
                client.settimeout(2)
                client.connect(str(self.socket_path))
                with client.makefile("rb") as stream:
                    line = stream.readline(16385)
        except (FileNotFoundError, ConnectionRefusedError):
            return RecorderStatus("off")
        if len(line) > 16384 or not line.endswith(b"\n"):
            raise ValueError("Recorder status is incomplete or too long")
        return RecorderStatus.parse(line)

    def send(self, commands: str) -> None:
        with socket.socket(socket.AF_UNIX) as client:
            client.settimeout(2)
            client.connect(str(self.socket_path))
            client.sendall((commands + "\n").encode())

    def start(self, title: str) -> bool:
        status = self.status()
        launched = status.state == "off"
        if launched:
            subprocess.run(
                ["systemd-run", "--user", "--collect", "--quiet",
                 "--property=PartOf=graphical-session.target",
                 "--description=Teams meeting recorder",
                 "/usr/bin/omarchy-meeting-recorder"],
                check=True, timeout=5,
            )
            deadline = time.monotonic() + 15
            while status.state == "off" and time.monotonic() < deadline:
                if self.stopping.wait(0.25):
                    return False
                status = self.status()
        if status.state in ACTIVE_RECORDING | {"stopping"}:
            return False  # A manual recording may have started since the last poll.
        if status.state == "off":
            raise RuntimeError("Recorder did not open its control socket")
        # A fresh window has known full mode; compact is a toggle, not a setter.
        prefix = "" if launched else "new-window\n"
        self.send(prefix + "start " + title)
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            if self.stopping.wait(0.25):
                return False
            status = self.status()
            if status.state in ACTIVE_RECORDING and status.title == title:
                if status.state == "recording":
                    self.send("compact")
                LOG.info("Started automatic Teams recording: %s", title)
                return True
        raise RuntimeError("Could not confirm that Teams recording started")

    def stop_owned(self, title: str) -> None:
        status = self.status()
        if status.state in ACTIVE_RECORDING and status.title == title:
            self.send("stop")
            deadline = time.monotonic() + 10
            while status.state in ACTIVE_RECORDING and status.title == title:
                if time.monotonic() >= deadline:
                    raise RuntimeError("Could not confirm that Teams recording stopped")
                time.sleep(0.25)
                status = self.status()
            LOG.info("Stopped automatic Teams recording; transcription follows")


def save_recording_owner(path: Path, title: str | None) -> None:
    """Keep crash recovery in the session runtime directory, never in Git."""
    if title is None:
        path.unlink(missing_ok=True)
    else:
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(title) + "\n")
        temporary.replace(path)


def report_recording_error(error: Exception) -> None:
    LOG.error("Teams auto-recording failed: %s", error)
    try:
        subprocess.run(
            ["notify-send", "--app-name=Teams auto-record", "--urgency=critical",
             "Check Teams recording", "Automatic recording had an error. Check the recorder window."],
            check=True, timeout=3,
        )
    except (OSError, subprocess.SubprocessError) as notification_error:
        LOG.warning("Teams auto-recording notification failed: %s", notification_error)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    stopping = threading.Event()
    for signum in (signal.SIGTERM, signal.SIGINT):
        signal.signal(signum, lambda *_: stopping.set())
    runtime = Path(os.environ["XDG_RUNTIME_DIR"])
    owner_path = runtime / "teams-meeting-autorecord" / "owner.json"
    owner_path.parent.mkdir(mode=0o700, exist_ok=True)
    owner = json.loads(owner_path.read_text()) if owner_path.exists() else None
    if owner is not None and not isinstance(owner, str):
        raise ValueError("Teams recording ownership file has an invalid title")
    policy = CallRecordingPolicy(owner)
    recorder = MeetingRecorder(runtime, stopping)
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    availability: bool | None = None
    next_error_notice = 0.0
    LOG.info("Watching Teams calls; existing manual recordings are left alone")
    try:
        while not stopping.is_set():
            try:
                in_call = read_teams_call(bus)
                available = in_call is not None
                if available != availability:
                    LOG.info("Teams call detection connected" if available else
                             "Waiting for Teams D-Bus; restart Teams after enabling dbusControl")
                    availability = available
                action = policy.decide(in_call, recorder.status(), time.monotonic())
                save_recording_owner(owner_path, policy.owned_title)
                if action == "start":
                    title = datetime.now().strftime("Teams %Y-%m-%d %H.%M.%S")
                    policy.owned_title = title
                    save_recording_owner(owner_path, title)
                    if recorder.start(title):
                        policy.handled_call = True
                elif action == "stop":
                    recorder.stop_owned(policy.owned_title)
                    policy.owned_title = None
                    save_recording_owner(owner_path, None)
            except (OSError, ValueError, RuntimeError, GLib.Error, subprocess.SubprocessError) as error:
                now = time.monotonic()
                if now >= next_error_notice:
                    report_recording_error(error)
                    next_error_notice = now + 60
                else:
                    LOG.warning("Teams auto-recording retry: %s", error)
            stopping.wait(2)
    finally:
        if policy.owned_title:
            recorder.stop_owned(policy.owned_title)
        save_recording_owner(owner_path, None)


if __name__ == "__main__":
    main()
