#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Desktop host launcher for upstream magiasave.server without modifying magiasave/."""

import argparse
from copy import copy
import json
import os
import sys
import threading
import time
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse


def main(argv=None):
    parser = argparse.ArgumentParser(description="MAGIA-Windows Save Editor Host")
    parser.add_argument("--archive", required=True, help="Input MagiaOfflineSlotArchive/v1 ZIP")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=0, help="0 = OS ephemeral port")
    parser.add_argument("--data-dir", required=True, help="Path to save-editor-data/")
    parser.add_argument("--assets-dir", required=True, help="Path to save-editor-assets/")
    parser.add_argument("--web-dir", required=True, help="Path to save-editor web/")
    parser.add_argument("--slot-output-dir", default="", help="Optional staging dir for slot commit")
    args = parser.parse_args(argv)

    script_dir = os.path.dirname(os.path.abspath(__file__))
    if script_dir not in sys.path:
        sys.path.insert(0, script_dir)

    # Bind paths BEFORE importing magiasave.server (which reads WEB_DIR/ASSETS_DIR at import time)
    import magiasave.paths as mpaths

    abs_web = os.path.abspath(args.web_dir)
    abs_assets = os.path.abspath(args.assets_dir)
    abs_data = os.path.abspath(args.data_dir)
    mpaths.web_dir = lambda: abs_web
    mpaths.assets_dir = lambda: abs_assets
    mpaths.data_dir = lambda: abs_data

    from magiasave import server as mserver

    session = mserver.Session(os.path.abspath(args.archive))
    output_dir = os.path.abspath(args.slot_output_dir) if args.slot_output_dir else ""
    save_counter = {"n": 0}

    class DesktopSaveEditorHandler(mserver.Handler):
        def do_GET(self):
            parsed = urlparse(self.path)
            if parsed.path == "/api/health":
                return self._json(
                    {
                        "ok": True,
                        "port": self.server.server_address[1],
                        "archive": self.session.archive.path if self.session.archive else None,
                        "dirty": bool(self.session.editor.dirty) if self.session.editor else False,
                        "hasSlotCommit": bool(output_dir),
                    }
                )
            return super().do_GET()

        def api_save(self, body):
            result = super().api_save(body)
            if result.get("ok") and result.get("saved"):
                print("MAGIA_SAVE_EDITOR_SAVED " + json.dumps(result["saved"], ensure_ascii=False), flush=True)
            return result

        def do_POST(self):
            parsed = urlparse(self.path)
            if parsed.path == "/api/shutdown":
                self._json({"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            if parsed.path == "/api/commit-slot":
                try:
                    if not output_dir:
                        return self._json({"ok": False, "error": "slot_output_dir_not_configured"}, status=400)
                    os.makedirs(output_dir, exist_ok=True)
                    body = self._read_json()
                    label = body.get("label")
                    save_counter["n"] += 1
                    out_path = os.path.join(
                        output_dir,
                        "committed-%d-%d.zip" % (int(time.time() * 1000), save_counter["n"]),
                    )
                    with self.session.lock:
                        editor = self.session.require()
                        info = copy(editor.archive).save(out_path, profile=editor.profile, label=label)
                        self.session.open(out_path)
                    print("MAGIA_SAVE_EDITOR_SAVED " + json.dumps(info, ensure_ascii=False), flush=True)
                    return self._json({"ok": True, "saved": info})
                except Exception as exc:
                    return self._json({"ok": False, "error": str(exc)}, status=400)
            return super().do_POST()

    DesktopSaveEditorHandler.session = session
    httpd = ThreadingHTTPServer((args.host, args.port), DesktopSaveEditorHandler)
    actual_port = httpd.server_address[1]
    ready_payload = {
        "ok": True,
        "host": args.host,
        "port": actual_port,
        "url": "http://%s:%d/" % (args.host, actual_port),
        "archive": os.path.abspath(args.archive),
    }
    print("MAGIA_SAVE_EDITOR_READY " + json.dumps(ready_payload, ensure_ascii=False), flush=True)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
