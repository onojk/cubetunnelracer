#!/usr/bin/env python3
"""serve.py [PORT] -- serves the game folder and accepts POST /replay (saved to replays/<date>_<song>.json)."""
import sys, os, re, json, datetime
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
ROOT = os.path.dirname(os.path.abspath(__file__)); os.chdir(ROOT)
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8780

class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):   # never let Chrome keep an old game.js: every update shows up on the next launch
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_POST(self):
        if self.path.split('?')[0] != '/replay': self.send_error(404); return
        n = int(self.headers.get('Content-Length', 0))
        if n <= 0 or n > 50_000_000: self.send_error(400); return
        body = self.rfile.read(n)
        try: rp = json.loads(body)
        except Exception: self.send_error(400); return
        title = re.sub(r'[^A-Za-z0-9]+', '_', (rp.get('song') or {}).get('title') or 'race').strip('_')[:40] or 'race'
        os.makedirs('replays', exist_ok=True)
        name = f"replays/{datetime.datetime.now():%Y%m%d_%H%M%S}_{title}.json"
        with open(name, 'wb') as f: f.write(body)
        out = name.encode(); self.send_response(200); self.send_header('Content-Type', 'text/plain')
        self.send_header('Content-Length', str(len(out))); self.end_headers(); self.wfile.write(out)

ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
