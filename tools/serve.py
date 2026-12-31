"""在這台電腦試用：開 http://localhost:8010/ 。只有這台電腦連得到，不會自動上傳。
網址和埠號要和 Google Cloud 裡「已授權的 JavaScript 來源」一樣，所以埠號固定。"""
import functools
import os
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

if __package__:
    from . import sync_modules
    from .backup import ALLOWED
    from .common import ROOT
else:
    import sync_modules
    from backup import ALLOWED
    from common import ROOT

PORT = 8010


class Handler(SimpleHTTPRequestHandler):
    # Windows 的登錄檔有時會把 .js 當成純文字，所以在這裡寫死
    extensions_map = {"": "application/octet-stream", ".html": "text/html; charset=utf-8",
                      ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp",
                      ".png": "image/png", ".webmanifest": "application/manifest+json; charset=utf-8"}

    def do_GET(self):
        name = self.path.split("?")[0].lstrip("/")
        if name and not ALLOWED.match(name):                            # 只給程式檔，資料夾裡的其他東西一律不給
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        self.send_error(405)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"                               # Windows 上這個選項會讓兩個程式搶同一個埠號


def main():
    try:
        server = Server(("127.0.0.1", PORT), functools.partial(Handler, directory=ROOT))
    except OSError:
        sys.exit(f"✕ 開不起來：{PORT} 連接埠被占用了。可能已經開著（看看其他黑色視窗）。")
    url = f"http://localhost:{PORT}/"
    print("患者資料庫（線上版試用）：", url, "（關掉這個視窗就會結束）", flush=True)
    try:
        sync_modules.check()
    except (OSError, RuntimeError) as e:
        print("模組檢查失敗：", e, flush=True)
    if not os.environ.get("DB_NO_BROWSER"):
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    server.serve_forever()


if __name__ == "__main__":
    main()
