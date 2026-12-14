import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import Request, urlopen

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ENV_FILE = os.path.join(BASE_DIR, ".env")
DEEZER_API_BASE = "https://api.deezer.com"


def _load_dotenv_if_present() -> None:
    if not os.path.exists(ENV_FILE):
        return
    with open(ENV_FILE, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


_load_dotenv_if_present()
DEEZER_ACCESS_TOKEN = os.environ.get("DEEZER_ACCESS_TOKEN", "").strip()


def _deezer_get(path: str, params: dict | None = None) -> dict:
    query_parts = []
    if params:
        for k, v in params.items():
            if v:
                query_parts.append(f"{quote(str(k))}={quote(str(v))}")
    if DEEZER_ACCESS_TOKEN:
        query_parts.append(f"access_token={quote(DEEZER_ACCESS_TOKEN)}")
    qs = f"?{'&'.join(query_parts)}" if query_parts else ""
    url = f"{DEEZER_API_BASE}{path}{qs}"
    req = Request(url, headers={"Accept": "application/json"})
    with urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _format_track(item: dict) -> dict:
    album = item.get("album") or {}
    artist = item.get("artist") or {}
    return {
        "id": item.get("id"),
        "title": item.get("title") or "Titre inconnu",
        "artist": artist.get("name") or "Artiste inconnu",
        "album": album.get("title") or "",
        "cover": album.get("cover_medium") or album.get("cover") or "",
        "duration": int(item.get("duration") or 0),
        "preview": item.get("preview") or "",
        "link": item.get("link") or "",
    }


class DeezerHandler(BaseHTTPRequestHandler):
    def _send_json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    def do_GET(self):
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)

        if parsed.path == "/api/deezer/status":
            self._send_json({
                "service": "deezer",
                "configured": bool(DEEZER_ACCESS_TOKEN),
                "public_search_ready": True,
            })
            return

        if parsed.path == "/api/deezer/search":
            q = params.get("q", [""])[0].strip()
            if not q:
                self._send_json({"tracks": []})
                return
            try:
                raw = _deezer_get("/search", {"q": q, "limit": 12})
                tracks = [_format_track(t) for t in raw.get("data", []) if t.get("type") == "track"]
                self._send_json({"tracks": tracks})
            except Exception as exc:
                self._send_json({"tracks": [], "error": str(exc)}, status=502)
            return

        if parsed.path == "/api/deezer/me":
            if not DEEZER_ACCESS_TOKEN:
                self._send_json({
                    "connected": False,
                    "error": "DEEZER_ACCESS_TOKEN manquant dans python/.env",
                    "tracks": [],
                })
                return
            try:
                favs = _deezer_get("/user/me/tracks", {"limit": 25})
                if "error" in favs:
                    self._send_json({
                        "connected": False,
                        "error": favs["error"].get("message", "Token Deezer invalide"),
                        "tracks": [],
                    })
                    return
                tracks = [_format_track(t) for t in favs.get("data", [])]
                self._send_json({"connected": True, "tracks": tracks})
            except Exception as exc:
                self._send_json({"connected": False, "error": str(exc), "tracks": []}, status=502)
            return

        if parsed.path == "/api/deezer/favorites":
            try:
                if DEEZER_ACCESS_TOKEN:
                    favs = _deezer_get("/user/me/tracks", {"limit": 20})
                    if "error" not in favs and isinstance(favs.get("data"), list):
                        tracks = [_format_track(t) for t in favs.get("data", [])]
                        self._send_json({
                            "authenticated": True,
                            "playlist_name": "Coups de cœur Deezer",
                            "tracks": tracks,
                        })
                        return

                chart = _deezer_get("/chart/0/tracks", {"limit": 15})
                tracks = [_format_track(t) for t in chart.get("data", [])]
                self._send_json({
                    "authenticated": False,
                    "playlist_name": "Coups de cœur / Top Deezer",
                    "tracks": tracks,
                })
            except Exception as exc:
                self._send_json({
                    "authenticated": False,
                    "playlist_name": "Coups de cœur Deezer",
                    "tracks": [],
                    "error": str(exc),
                }, status=502)
            return

        self._send_json({"error": "Route introuvable"}, status=404)

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    print("Service Deezer local actif sur http://127.0.0.1:5003/api/deezer/status")
    ThreadingHTTPServer(("127.0.0.1", 5003), DeezerHandler).serve_forever()