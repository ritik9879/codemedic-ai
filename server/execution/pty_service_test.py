import asyncio
import inspect
import os
import sys

from fastapi.testclient import TestClient

from pty_service import app, PtySession


def receive_until(ws, predicate, limit=40):
    messages = []
    for _ in range(limit):
        message = ws.receive_json()
        messages.append(message)
        if predicate(message):
            return messages
    raise AssertionError(f"Expected message was not received: {messages}")


def test_interactive_stdin_stdout_stderr_and_exit():
    with TestClient(app) as client:
        with client.websocket_connect("/ws") as ws:
            assert ws.receive_json()["type"] == "connected"
            ws.send_json({
                "type": "start",
                "command": sys.executable,
                "args": ["-u", "-c", "import sys; print('out', flush=True); print('err', file=sys.stderr, flush=True); print(input(), flush=True)"],
                "timeout_ms": 3000,
            })
            ready = receive_until(ws, lambda item: item["type"] == "ready")
            assert any(item["type"] == "started" for item in ready)
            ws.send_json({"type": "input", "data": "Ritik\r"})
            messages = receive_until(ws, lambda item: item["type"] == "exit")
            assert any(item["type"] == "stdout" and "out" in item["data"] for item in messages)
            assert any(item["type"] == "stderr" and "err" in item["data"] for item in messages)
            assert any(item["type"] == "stdout" and "Ritik" in item["data"] for item in messages)
            assert messages[-1]["type"] == "exit"


def test_resize_updates_terminal_dimensions():
    with TestClient(app) as client:
        with client.websocket_connect("/ws") as ws:
            ws.receive_json()
            ws.send_json({"type": "start", "command": sys.executable, "args": ["-u", "-c", "import time; time.sleep(2)"], "timeout_ms": 3000})
            receive_until(ws, lambda item: item["type"] == "ready")
            ws.send_json({"type": "resize", "cols": 120, "rows": 40})
            resized = receive_until(ws, lambda item: item["type"] == "resized")
            assert resized[-1]["cols"] == 120
            assert resized[-1]["rows"] == 40
            ws.send_json({"type": "terminate"})
            receive_until(ws, lambda item: item["type"] == "exit")


def test_timeout_terminates_and_cleans_up():
    with TestClient(app) as client:
        with client.websocket_connect("/ws") as ws:
            ws.receive_json()
            ws.send_json({"type": "start", "command": sys.executable, "args": ["-u", "-c", "import time; time.sleep(10)"], "timeout_ms": 100})
            messages = receive_until(ws, lambda item: item["type"] == "exit")
            assert any(item["type"] == "timeout" for item in messages)
            assert messages[-1]["type"] == "exit"


def test_explicit_termination_is_bounded():
    with TestClient(app) as client:
        with client.websocket_connect("/ws") as ws:
            ws.receive_json()
            ws.send_json({"type": "start", "command": sys.executable, "args": ["-u", "-c", "while True: pass"], "timeout_ms": 5000})
            receive_until(ws, lambda item: item["type"] == "ready")
            ws.send_json({"type": "terminate"})
            messages = receive_until(ws, lambda item: item["type"] == "exit")
            assert any(item["type"] == "terminated" for item in messages)
            assert messages[-1]["type"] == "exit"


def test_implementation_does_not_use_communicate():
    source = inspect.getsource(PtySession)
    assert "communicate(" not in source
