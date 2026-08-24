import os
import signal
import subprocess
import sys
import time


def _signal_group(pid: int, signum: int) -> None:
    try:
        os.killpg(pid, signum)
    except ProcessLookupError:
        pass


def _reap_children() -> None:
    while True:
        try:
            waited_pid, _ = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return
        if waited_pid == 0:
            return


def main() -> int:
    if len(sys.argv) < 2:
        return 64

    child = subprocess.Popen(sys.argv[1:], start_new_session=True)
    stopping = False

    def stop(signum: int, _frame: object) -> None:
        nonlocal stopping
        if stopping:
            return
        stopping = True
        _signal_group(child.pid, signum)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGHUP, stop)

    return_code = child.wait()
    if return_code == 0:
        # A successful parent must not leave a surviving descendant behind.
        _signal_group(child.pid, signal.SIGTERM)
        time.sleep(0.05)
        _signal_group(child.pid, signal.SIGKILL)
    else:
        _signal_group(child.pid, signal.SIGKILL)

    deadline = time.monotonic() + 0.5
    while time.monotonic() < deadline:
        _reap_children()
        try:
            os.kill(child.pid, 0)
        except ProcessLookupError:
            break
        time.sleep(0.01)
    _reap_children()
    return return_code if return_code >= 0 else 128 - return_code


if __name__ == "__main__":
    raise SystemExit(main())
