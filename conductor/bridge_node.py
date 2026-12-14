"""Line-JSON bridge to the Node attention CLI (`attention/cli.mjs`).

One long-lived `node attention/cli.mjs` process per Bridge. Each call writes
one JSON request line to its stdin and reads one JSON response line from its
stdout. The protocol is the one documented at the top of cli.mjs:

    {"op": "step",   "state": ..., "event": ..., "levels"?: ...}
        -> {"code", "state", "frame", "hash"}
    {"op": "frame",  "state": ..., "levels"?: ...}  -> {"frame", "hash"}
    {"op": "levels", "raw"?: ...}                   -> {"levels"} | {"error"}

A response carrying "error" raises BridgeError. Nothing here talks to the
network; the bridge only ever runs the local Node twin.
"""
import json
import os
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CLI = ROOT / 'attention' / 'cli.mjs'


class BridgeError(RuntimeError):
    """The Node CLI answered with {"error": ...} or stopped responding."""


def _node_executable():
    node = os.environ.get('NODE') or shutil.which('node')
    if not node:
        raise BridgeError('node not found on PATH (set NODE to its path)')
    return node


class Bridge:
    def __init__(self):
        if not CLI.exists():
            raise BridgeError(f'missing {CLI}')
        self._proc = subprocess.Popen(
            [_node_executable(), str(CLI)],
            cwd=str(ROOT),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding='utf-8',
            bufsize=1,
        )

    def _call(self, request):
        proc = self._proc
        if proc is None or proc.poll() is not None:
            raise BridgeError('bridge is closed')
        proc.stdin.write(json.dumps(request, separators=(',', ':')) + '\n')
        proc.stdin.flush()
        line = proc.stdout.readline()
        if not line:
            err = proc.stderr.read() if proc.poll() is not None else ''
            raise BridgeError(f'node CLI gave no response{": " + err.strip() if err else ""}')
        resp = json.loads(line)
        if isinstance(resp, dict) and 'error' in resp:
            raise BridgeError(resp['error'])
        return resp

    def step(self, state, event, levels=None):
        req = {'op': 'step', 'state': state, 'event': event}
        if levels is not None:
            req['levels'] = levels
        return self._call(req)

    def frame(self, state, levels=None):
        req = {'op': 'frame', 'state': state}
        if levels is not None:
            req['levels'] = levels
        return self._call(req)

    def levels(self, raw=None):
        req = {'op': 'levels'}
        if raw is not None:
            req['raw'] = raw
        return self._call(req)['levels']

    def close(self):
        proc = self._proc
        self._proc = None
        if proc is None:
            return
        try:
            if proc.stdin and not proc.stdin.closed:
                proc.stdin.close()
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
        finally:
            for f in (proc.stdout, proc.stderr):
                if f and not f.closed:
                    f.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False

    def __del__(self):
        try:
            self.close()
        except Exception:
            pass
