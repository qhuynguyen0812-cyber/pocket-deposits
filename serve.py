"""Serve the public preview and local wallet lookup on loopback. Python 3.10+."""
import json
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from capture import ROOT, snapshot

class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/scan" or self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            return self.send_error(404)
        origin = self.headers.get("Origin")
        if origin and origin != f"http://127.0.0.1:{self.server.server_port}":
            return self.send_error(403)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if size < 2 or size > 256:
                return self.send_error(400)
            wallet = json.loads(self.rfile.read(size))["address"]
            result, status = snapshot(wallet), 200
        except (ValueError, KeyError, TypeError, OSError):
            result, status = {"error":"Lookup unavailable. Check the address or try again later."}, 400
        data = json.dumps(result, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)

if __name__ == "__main__":
    print("Open http://127.0.0.1:8914", flush=True)
    ThreadingHTTPServer(("127.0.0.1",8914), partial(Handler, directory=str(ROOT / "demo"))).serve_forever()
