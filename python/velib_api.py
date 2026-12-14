import json
import math
import time
import urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

INFO_URL = "https://velib-metropole-opendata.smovengo.cloud/opendata/Velib_Metropole/station_information.json"
STATUS_URL = "https://velib-metropole-opendata.smovengo.cloud/opendata/Velib_Metropole/station_status.json"
CACHE_FILE = Path(__file__).resolve().parent / "cache" / "velib.json"

REF_LAT = 48.8565
REF_LON = 2.3982

def _fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "HomeDashboard/1.0"})
    with urllib.request.urlopen(req, timeout=8) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _dist_m(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)))


def get_nearby_velib(limit: int = 6, max_age_s: int = 30) -> dict:
    CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
    if CACHE_FILE.exists() and (time.time() - CACHE_FILE.stat().st_mtime) < max_age_s:
        return json.loads(CACHE_FILE.read_text(encoding="utf-8"))

    info_stations = _fetch_json(INFO_URL).get("data", {}).get("stations", [])
    status_stations = _fetch_json(STATUS_URL).get("data", {}).get("stations", [])
    status_by_id = {str(s.get("station_id")): s for s in status_stations if s.get("station_id") is not None}

    items = []
    for st in info_stations:
        lat, lon = st.get("lat"), st.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        sid = str(st.get("station_id"))
        stt = status_by_id.get(sid, {})

        mech = 0
        elec = 0
        for entry in stt.get("num_bikes_available_types") or []:
            if isinstance(entry, dict):
                mech += int(entry.get("mechanical") or 0)
                elec += int(entry.get("ebike") or 0)

        total_bikes = int(stt.get("num_bikes_available") or (mech + elec))
        if mech == 0 and elec == 0 and total_bikes > 0:
            mech = total_bikes

        docks_free = int(stt.get("num_docks_available") or 0)
        items.append({
            "id": sid,
            "name": st.get("name") or "Station Velib",
            "distanceM": _dist_m(REF_LAT, REF_LON, float(lat), float(lon)),
            "capacity": int(st.get("capacity") or (total_bikes + docks_free)),
            "totalBikes": total_bikes,
            "mechanical": mech,
            "electric": elec,
            "docksFree": docks_free,
            "isRenting": bool(stt.get("is_renting")),
            "isReturning": bool(stt.get("is_returning")),
        })

    items.sort(key=lambda x: x["distanceM"])
    payload = {"stations": items[:limit], "updatedAt": int(time.time())}
    CACHE_FILE.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return payload

class VelibHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path in ("/api/velib", "/velib"):
            try:
                data = get_nearby_velib(limit=6, max_age_s=30)
                self._send_json(200, data)
            except Exception as exc:
                self._send_json(500, {"error": str(exc), "stations": []})
        else:
            self._send_json(404, {"error": "Not found"})

    def log_message(self, format: str, *args) -> None:
        return


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 5004), VelibHandler)
    print("API Velib en écoute sur http://127.0.0.1:5004/api/velib")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()