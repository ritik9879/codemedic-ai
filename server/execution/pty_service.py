from __future__ import annotations

import asyncio
import fcntl
import os
import pty
import signal
import struct
import termios
import time
from dataclasses import dataclass, field
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI(title="CodeMedic PTY Terminal", docs_url=None, redoc_url=None)

MAX_TIMEOUT_MS = 120_000
MIN_TIMEOUT_MS = 100
MAX_INPUT_BYTES = 64_000


def _normalize_input(data: str) -> str:
    return data.replace("\r\n", "\n").replace("\r", "\n")


DEFAULT_TIMEOUT_MS = 30_000


def _process_rows() -> list[tuple[int, int, int]]:
    rows: list[tuple[int, int, int]] = []
    try:
        entries = os.listdir("/proc")
    except OSError:
        return rows
    for entry in entries:
        if not entry.isdigit():
            continue
        try:
            with open(f"/proc/{entry}/stat", encoding="utf-8") as stat_file:
                line = stat_file.read()
            closing = line.rfind(")")
            if closing < 0:
                continue
            fields = line[closing + 2 :].split()
            if len(fields) < 4:
                continue
            rows.append((int(entry), int(fields[1]), int(fields[2])))
        except (OSError, ValueError):
            continue
    return rows


def _descendant_groups(root_pid: int) -> set[int]:
    rows = _process_rows()
    children: dict[int, list[int]] = {}
    for pid, ppid, _pgid in rows:
        children.setdefault(ppid, []).append(pid)
    descendants = {root_pid}
    pending = [root_pid]
    while pending:
        parent = pending.pop()
        for child in children.get(parent, []):
            if child not in descendants:
                descendants.add(child)
                pending.append(child)
    return {pgid for pid, _ppid, pgid in rows if pid in descendants}


def _bounded_timeout(value: Any) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return DEFAULT_TIMEOUT_MS
    return max(MIN_TIMEOUT_MS, min(MAX_TIMEOUT_MS, parsed))


@dataclass
class PtySession:
    pid: int
    master_fd: int
    stderr_fd: int
    loop: asyncio.AbstractEventLoop
    started_at: float
    return_code: int | None = None
    terminated: bool = False
    timed_out: bool = False
    descendant_groups: set[int] = field(default_factory=set)

    @classmethod
    def start(cls, command: str, args: list[str], loop: asyncio.AbstractEventLoop) -> "PtySession":
        stderr_read, stderr_write = os.pipe()
        pid, master_fd = pty.fork()
        if pid == 0:
            try:
                os.close(stderr_read)
                os.dup2(stderr_write, 2)
                os.close(stderr_write)
                os.execvp(command, [command, *args])
            finally:
                os._exit(127)
        os.close(stderr_write)
        os.set_blocking(master_fd, False)
        os.set_blocking(stderr_read, False)
        return cls(pid=pid, master_fd=master_fd, stderr_fd=stderr_read, loop=loop, started_at=time.monotonic())

    def resize(self, cols: Any, rows: Any) -> None:
        try:
            width = max(10, min(300, int(cols)))
            height = max(3, min(100, int(rows)))
        except (TypeError, ValueError):
            raise ValueError("Invalid terminal size")
        fcntl.ioctl(self.master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", height, width, 0, 0))

    def write(self, data: str) -> None:
        normalized = _normalize_input(data)
        if not normalized:
            return
        if len(normalized.encode("utf-8")) > MAX_INPUT_BYTES:
            raise ValueError("Terminal input is too large")
        os.write(self.master_fd, normalized.encode("utf-8"))

    def _remember_descendant_groups(self) -> None:
        self.descendant_groups.update(_descendant_groups(self.pid))

    def _signal_descendant_groups(self, signum: int) -> None:
        self._remember_descendant_groups()
        for pgid in sorted(self.descendant_groups):
            if pgid == self.pid:
                continue
            try:
                os.killpg(pgid, signum)
            except (ProcessLookupError, PermissionError):
                continue

    def terminate(self) -> None:
        if self.return_code is not None:
            return
        self.terminated = True
        self._remember_descendant_groups()
        self._signal_descendant_groups(signal.SIGTERM)
        try:
            os.killpg(self.pid, signal.SIGTERM)
        except ProcessLookupError:
            return
        except PermissionError:
            try:
                os.kill(self.pid, signal.SIGTERM)
            except ProcessLookupError:
                return

    def kill(self) -> None:
        if self.return_code is not None:
            return
        self._signal_descendant_groups(signal.SIGKILL)
        try:
            os.killpg(self.pid, signal.SIGKILL)
        except ProcessLookupError:
            return
        except PermissionError:
            try:
                os.kill(self.pid, signal.SIGKILL)
            except ProcessLookupError:
                return

    async def wait(self) -> int | None:
        while self.return_code is None:
            waited_pid, status = await self.loop.run_in_executor(None, os.waitpid, self.pid, os.WNOHANG)
            if waited_pid == self.pid:
                self._signal_descendant_groups(signal.SIGTERM)
                time.sleep(0.05)
                self._signal_descendant_groups(signal.SIGKILL)
                if os.WIFEXITED(status):
                    self.return_code = os.WEXITSTATUS(status)
                elif os.WIFSIGNALED(status):
                    self.return_code = -os.WTERMSIG(status)
                break
            await asyncio.sleep(0.02)
        return self.return_code

    def close(self) -> None:
        for fd in (self.master_fd, self.stderr_fd):
            try:
                os.close(fd)
            except OSError:
                pass


async def _send(websocket: WebSocket, payload: dict[str, Any]) -> None:
    try:
        await websocket.send_json(payload)
    except Exception:
        return


async def _read_fd(loop: asyncio.AbstractEventLoop, fd: int) -> bytes | None:
    ready: asyncio.Future[bytes | None] = loop.create_future()

    def read_ready() -> None:
        try:
            data = os.read(fd, 4096)
        except BlockingIOError:
            return
        except OSError:
            if not ready.done():
                ready.set_result(None)
            return
        if not ready.done():
            ready.set_result(data or None)

    loop.add_reader(fd, read_ready)
    try:
        return await ready
    finally:
        loop.remove_reader(fd)


async def _stream_fd(websocket: WebSocket, session: PtySession, fd: int, stream: str) -> None:
    while True:
        data = await _read_fd(session.loop, fd)
        if not data:
            return
        await _send(websocket, {"type": stream, "data": data.decode("utf-8", errors="replace")})


@app.websocket("/ws")
async def terminal_socket(websocket: WebSocket) -> None:
    await websocket.accept()
    await _send(websocket, {"type": "connected"})
    session: PtySession | None = None
    stream_tasks: list[asyncio.Task[None]] = []
    timeout_task: asyncio.Task[None] | None = None
    exit_task: asyncio.Task[None] | None = None
    finalized = False

    async def finalize(local_session: PtySession, code: int | None) -> None:
        nonlocal session, finalized
        if finalized:
            return
        finalized = True
        local_session.return_code = code
        if timeout_task is not None:
            timeout_task.cancel()
        try:
            await asyncio.wait_for(asyncio.gather(*stream_tasks, return_exceptions=True), timeout=1.0)
        except asyncio.TimeoutError:
            for task in stream_tasks:
                task.cancel()
            await asyncio.gather(*stream_tasks, return_exceptions=True)
        await _send(websocket, {"type": "exit", "code": code, "timed_out": local_session.timed_out})
        local_session.close()
        if session is local_session:
            session = None

    async def observe_exit(local_session: PtySession) -> None:
        code = await local_session.wait()
        await finalize(local_session, code)

    async def timeout_watch(local_session: PtySession, timeout_ms: int) -> None:
        await asyncio.sleep(timeout_ms / 1000)
        if local_session.return_code is None:
            local_session.timed_out = True
            await _send(websocket, {"type": "timeout"})
            local_session.terminate()
            await asyncio.sleep(0.25)
            if local_session.return_code is None:
                local_session.kill()

    async def stop_active() -> None:
        if session is None:
            return
        session.terminate()
        await asyncio.sleep(0.25)
        if session.return_code is None:
            session.kill()

    try:
        while True:
            message = await websocket.receive_json()
            message_type = message.get("type")
            if message_type == "start":
                if session is not None:
                    await _send(websocket, {"type": "error", "message": "Terminal session already started"})
                    continue
                command = message.get("command")
                args = message.get("args", [])
                if not isinstance(command, str) or not command or not isinstance(args, list) or not all(isinstance(item, str) for item in args):
                    await _send(websocket, {"type": "error", "message": "Invalid terminal command"})
                    continue
                timeout_ms = _bounded_timeout(message.get("timeout_ms"))
                await _send(websocket, {"type": "starting", "timeout_ms": timeout_ms})
                finalized = False
                session = PtySession.start(command, args, asyncio.get_running_loop())
                local_session = session
                await _send(websocket, {"type": "started", "pid": local_session.pid})
                await _send(websocket, {"type": "ready"})
                stream_tasks = [
                    asyncio.create_task(_stream_fd(websocket, local_session, local_session.master_fd, "stdout")),
                    asyncio.create_task(_stream_fd(websocket, local_session, local_session.stderr_fd, "stderr")),
                ]
                exit_task = asyncio.create_task(observe_exit(local_session))
                timeout_task = asyncio.create_task(timeout_watch(local_session, timeout_ms))
            elif message_type == "resize":
                if session is not None:
                    try:
                        session.resize(message.get("cols"), message.get("rows"))
                        await _send(websocket, {"type": "resized", "cols": int(message.get("cols")), "rows": int(message.get("rows"))})
                    except (OSError, ValueError) as error:
                        await _send(websocket, {"type": "error", "message": str(error)})
            elif message_type == "input":
                if session is None:
                    await _send(websocket, {"type": "error", "message": "Terminal is not running"})
                    continue
                try:
                    session.write(str(message.get("data", "")))
                    await _send(websocket, {"type": "stdin_delivered"})
                except (OSError, ValueError) as error:
                    await _send(websocket, {"type": "error", "message": str(error)})
            elif message_type == "terminate":
                if session is not None:
                    session.terminate()
                    await _send(websocket, {"type": "terminated"})
            else:
                await _send(websocket, {"type": "error", "message": "Invalid terminal message"})
    except WebSocketDisconnect:
        pass
    finally:
        if timeout_task is not None:
            timeout_task.cancel()
        if exit_task is not None and not exit_task.done():
            exit_task.cancel()
        for task in stream_tasks:
            task.cancel()
        if session is not None:
            local_session = session
            await stop_active()
            await local_session.wait()
            local_session.close()
            session = None
