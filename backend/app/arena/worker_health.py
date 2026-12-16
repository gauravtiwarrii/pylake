"""Loopback-only operational probe; never includes job IDs or grading data."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock, Thread
from time import monotonic


class WorkerHealth:
    def __init__(self):
        self._lock = Lock()
        self._ready = False
        self._tick = monotonic()

    def update(self, ready: bool):
        with self._lock:
            self._ready, self._tick = ready, monotonic()

    def response(self, path: str):
        with self._lock:
            live = monotonic() - self._tick < 180
            ready = live and self._ready
        if path == '/healthz':
            return (200 if live else 503), {'live': live}
        if path == '/readyz':
            return (200 if ready else 503), {'ready': ready, 'production_enabled': False}
        return 404, {'error': 'not_found'}

    def serve(self, port: int):
        health = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                status, body = health.response(self.path)
                encoded = json.dumps(body).encode()
                self.send_response(status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Content-Length', str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)

            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
        Thread(target=server.serve_forever, daemon=True, name='arena-health').start()
        return server
