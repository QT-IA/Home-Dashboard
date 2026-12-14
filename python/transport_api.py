import csv
import io
import json
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import Request, urlopen

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(BASE_DIR, "cache")
CACHE_FILE = os.path.join(CACHE_DIR, "transport.json")
CATALOG_CACHE_FILE = os.path.join(CACHE_DIR, "catalog.json")
ENV_FILE = os.path.join(BASE_DIR, ".env")

DEFAULT_ALEXANDRE_DUMAS_REF = "STIF:StopArea:SP:463117:"
IDFM_LINES_REF_CSV_URL = (
    "https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets/"
    "referentiel-des-lignes/exports/csv?lang=fr&timezone=Europe%2FParis&use_labels=false&delimiter=%3B"
)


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
PRIM_API_KEY = os.environ.get("PRIM_API_KEY", "").strip()
PRIM_STOP_MONITORING_URL = "https://prim.iledefrance-mobilites.fr/marketplace/stop-monitoring"
PRIM_STOPS_LINES_CSV_URL = os.environ.get("PRIM_STOPS_LINES_CSV_URL", "").strip()
REFRESH_INTERVAL_SEC = 60
MEMORY_CACHE_TTL_SEC = 45

_catalog_lock = threading.Lock()
_catalog_memory = None
_departures_cache = {}
_departures_lock = threading.Lock()


def _http_get_raw(url: str, with_prim_key: bool = True, timeout: int = 20) -> bytes:
    headers = {"Accept": "application/json, text/csv, */*"}
    if with_prim_key:
        if not PRIM_API_KEY:
            raise RuntimeError("PRIM_API_KEY non définie")
        headers["apikey"] = PRIM_API_KEY
    req = Request(url, headers=headers)
    with urlopen(req, timeout=timeout) as resp:
        return resp.read()


def normalize_stop_ref(raw_stop_id: str) -> str:
    cleaned = (raw_stop_id or "").strip()
    if not cleaned:
        return ""
    if cleaned.startswith("STIF:"):
        return cleaned if cleaned.endswith(":") else f"{cleaned}:"
    if cleaned.startswith("IDFM:monomodalStopPlace:"):
        num = cleaned.split("IDFM:monomodalStopPlace:", 1)[1].strip(":")
        return f"STIF:StopArea:SP:{num}:" if num else ""
    if cleaned.startswith("IDFM:"):
        num = cleaned.split("IDFM:", 1)[1].strip(":")
        return f"STIF:StopPoint:Q:{num}:" if num else ""
    return cleaned


def _detect_transport_type(mode_raw: str, code_raw: str = "", line_raw: str = "") -> str:
    m = (mode_raw or "").strip().lower()
    c = (code_raw or "").strip().upper()
    l = (line_raw or "").strip().upper()

    if "rer" in m or "rapidtransit" in m or "suburban" in m or "rail" in m:
        return "rer"
    if c.startswith("RER ") or l.startswith("RER"):
        return "rer"
    if "metro" in m or "métro" in m or "subway" in m:
        return "metro"
    if "tram" in m:
        return "tram"
    if "bus" in m or "coach" in m:
        return "bus"
    return ""


def _natural_sort_key(label: str):
    parts = re.split(r"(\d+)", (label or "").lower())
    return [int(p) if p.isdigit() else p for p in parts]


def _normalize_text_for_match(text: str) -> str:
    cleaned = (text or "").lower()
    cleaned = re.sub(r"[^a-z0-9àâäéèêëîïôöùûüç\s]", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _normalize_hex(hex_val: str, fallback: str) -> str:
    if not hex_val:
        return fallback
    cleaned = str(hex_val).strip().lstrip("#")
    if len(cleaned) in (3, 6):
        return f"#{cleaned}"
    return fallback


def _contrast_text_color(bg_hex: str) -> str:
    cleaned = bg_hex.lstrip("#")
    if len(cleaned) != 6:
        return "#ffffff"
    r, g, b = int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16)
    luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    return "#0f172a" if luminance > 0.62 else "#ffffff"


def fetch_idfm_line_colors() -> dict:
    colors_map = {}
    try:
        raw_csv = _http_get_raw(IDFM_LINES_REF_CSV_URL, with_prim_key=False, timeout=20).decode(
            "utf-8-sig", errors="replace"
        )
        reader = csv.DictReader(io.StringIO(raw_csv), delimiter=";")
        for row in reader:
            mode_raw = (row.get("transportmode") or row.get("mode") or "").strip()
            code = (row.get("shortname_line") or row.get("shortname") or "").strip()
            line_long = (row.get("name_line") or row.get("route_long_name") or "").strip()
            t_key = _detect_transport_type(mode_raw, code, line_long)
            if not t_key or not code:
                continue

            bg = _normalize_hex(row.get("colourweb_hexa") or "", "")
            fg = _normalize_hex(row.get("textcolourweb_hexa") or "", "")
            if bg:
                colors_map[(t_key, code.upper())] = {
                    "color": bg,
                    "textColor": fg or _contrast_text_color(bg),
                }
    except Exception as exc:
        print("[ERREUR couleurs IDFM]:", exc)
    return colors_map


def load_or_build_catalog() -> dict:
    global _catalog_memory
    if _catalog_memory is not None:
        return _catalog_memory

    with _catalog_lock:
        if _catalog_memory is not None:
            return _catalog_memory

        os.makedirs(CACHE_DIR, exist_ok=True)
        if os.path.exists(CATALOG_CACHE_FILE):
            with open(CATALOG_CACHE_FILE, "r", encoding="utf-8") as f:
                cached = json.load(f)
                if cached.get("lines", {}).get("metro"):
                    _catalog_memory = cached
                    return cached

        official_colors = fetch_idfm_line_colors()

        catalog = {
            "types": [
                {"id": "metro", "label": "Métro"},
                {"id": "rer", "label": "RER"},
                {"id": "tram", "label": "Tramway"},
                {"id": "bus", "label": "Bus"},
            ],
            "lines": {
                "metro": {},
                "rer": {},
                "tram": {},
                "bus": {},
            },
            "default_selection": {
                "type": "metro",
                "line": "Ligne 2",
                "station": "Alexandre Dumas",
                "stopRef": DEFAULT_ALEXANDRE_DUMAS_REF,
            },
        }

        if PRIM_STOPS_LINES_CSV_URL:
            try:
                is_open_data_portal = "data.iledefrance-mobilites.fr" in PRIM_STOPS_LINES_CSV_URL
                raw_csv = _http_get_raw(
                    PRIM_STOPS_LINES_CSV_URL,
                    with_prim_key=not is_open_data_portal,
                    timeout=35,
                ).decode("utf-8-sig", errors="replace")
                reader = csv.DictReader(io.StringIO(raw_csv), delimiter=";")
                for row in reader:
                    mode_raw = (row.get("mode") or row.get("Mode") or row.get("transportmode") or "").strip()
                    code = (row.get("route_short_name") or row.get("shortname") or row.get("code_ligne") or "").strip()
                    raw_line_name = (
                        row.get("route_long_name")
                        or row.get("name_line")
                        or row.get("ligne")
                        or row.get("LineName")
                        or ""
                    ).strip()

                    t_key = _detect_transport_type(mode_raw, code, raw_line_name)
                    if not t_key:
                        continue

                    if t_key == "metro" and code:
                        line_name = f"Ligne {code}"
                    elif t_key == "rer" and code:
                        line_name = code if code.upper().startswith("RER") else f"RER {code}"
                    else:
                        line_name = raw_line_name or code

                    station_name = (row.get("stop_name") or row.get("nom_arret") or row.get("StopName") or "").strip()
                    raw_stop_id = (row.get("stop_id") or row.get("id_arret") or row.get("StopPointRef") or "").strip()
                    stop_ref = normalize_stop_ref(raw_stop_id)

                    ref_palette = official_colors.get((t_key, code.upper()), {})
                    color = _normalize_hex(
                        row.get("route_color") or row.get("colourweb_hexa") or ref_palette.get("color") or "",
                        "#2563eb",
                    )
                    text_color = _normalize_hex(
                        row.get("route_text_color")
                        or row.get("textcolourweb_hexa")
                        or ref_palette.get("textColor")
                        or "",
                        _contrast_text_color(color),
                    )

                    if not line_name or not station_name or not stop_ref:
                        continue

                    line_entry = catalog["lines"][t_key].setdefault(
                        line_name,
                        {
                            "code": code or line_name,
                            "color": color,
                            "textColor": text_color,
                            "directions": [],
                            "stations": [],
                        },
                    )

                    existing_station = next(
                        (s for s in line_entry["stations"] if s["name"] == station_name),
                        None,
                    )
                    if existing_station is None:
                        existing_station = {
                            "name": station_name,
                            "stopRef": stop_ref,
                            "stopRefs": [stop_ref],
                        }
                        line_entry["stations"].append(existing_station)
                    elif stop_ref not in existing_station["stopRefs"]:
                        existing_station["stopRefs"].append(stop_ref)

                    if t_key == "metro" and code == "2" and "alexandre dumas" in station_name.lower():
                        catalog["default_selection"]["line"] = line_name
                        catalog["default_selection"]["station"] = station_name
                        catalog["default_selection"]["stopRef"] = ",".join(existing_station["stopRefs"])

                for t_key in ("metro", "rer", "tram", "bus"):
                    sorted_lines = {}
                    for l_name in sorted(catalog["lines"][t_key].keys(), key=_natural_sort_key):
                        entry = catalog["lines"][t_key][l_name]
                        entry["stations"].sort(key=lambda s: _natural_sort_key(s["name"]))
                        sorted_lines[l_name] = entry
                    catalog["lines"][t_key] = sorted_lines

                with open(CATALOG_CACHE_FILE, "w", encoding="utf-8") as f:
                    json.dump(catalog, f, ensure_ascii=False, indent=2)
            except Exception as exc:
                print("[ERREUR construction catalogue CSV]:", exc)

        _catalog_memory = catalog
        return catalog


def _parse_passage_minutes(expected_iso: str):
    if not expected_iso:
        return None, "--"
    try:
        target = datetime.fromisoformat(expected_iso.replace("Z", "+00:00"))
        now = datetime.now(target.tzinfo) if target.tzinfo else datetime.now()
        diff_min = max(0, round((target - now).total_seconds() / 60))
        label = "À l'approche" if diff_min == 0 else f"{diff_min} min"
        return diff_min, label
    except Exception:
        return None, "--"


def _passage_sort_key(label: str):
    if not label or label == "--":
        return 999999
    if "approche" in label.lower():
        return 0
    m = re.search(r"(\d+)", label)
    return int(m.group(1)) if m else 999998


def _fetch_single_ref_visits(ref: str) -> list:
    url = f"{PRIM_STOP_MONITORING_URL}?MonitoringRef={quote(ref, safe=':')}"
    raw = json.loads(_http_get_raw(url, with_prim_key=True, timeout=8).decode("utf-8"))
    return (
        raw.get("Siri", {})
        .get("ServiceDelivery", {})
        .get("StopMonitoringDelivery", [{}])[0]
        .get("MonitoredStopVisit", [])
    )


def fetch_stop_monitoring(monitoring_refs_csv: str, station_name: str = "") -> tuple:
    refs = [normalize_stop_ref(r) for r in monitoring_refs_csv.split(",") if r.strip()]
    grouped_entries = {}
    has_delayed = False
    has_cancelled = False
    all_visits = []

    if refs:
        with ThreadPoolExecutor(max_workers=min(4, len(refs))) as pool:
            futures = {pool.submit(_fetch_single_ref_visits, ref): ref for ref in refs}
            for fut in as_completed(futures):
                try:
                    visits = fut.result()
                    if isinstance(visits, list):
                        all_visits.extend(visits)
                except Exception as exc:
                    print("[ERREUR stop-monitoring]:", exc)

    for v in all_visits:
        mvj = v.get("MonitoredVehicleJourney", {})
        dest_list = mvj.get("DestinationName", [])
        direction = (
            dest_list[0].get("value")
            if isinstance(dest_list, list) and dest_list and isinstance(dest_list[0], dict)
            else str(dest_list[0]) if dest_list else "Direction inconnue"
        )

        call = mvj.get("MonitoredCall", {})
        status_dep = (call.get("DepartureStatus") or "").lower()
        status_arr = (call.get("ArrivalStatus") or "").lower()
        if "cancel" in status_dep or "cancel" in status_arr:
            has_cancelled = True
            continue
        if "delay" in status_dep or "delay" in status_arr or "late" in status_dep:
            has_delayed = True

        expected = call.get("ExpectedDepartureTime") or call.get("ExpectedArrivalTime") or ""
        mins, label = _parse_passage_minutes(expected)
        sort_val = mins if mins is not None else _passage_sort_key(label)
        grouped_entries.setdefault(direction, []).append((sort_val, label))

    norm_station = _normalize_text_for_match(station_name)
    directions_items = list(grouped_entries.items())

    # Si la station est un terminus (une des directions correspond à la station courante),
    # on ne conserve que la/les direction(s) opposée(s)
    if norm_station and len(directions_items) > 1:
        opposite_items = [
            (d, entries)
            for d, entries in directions_items
            if _normalize_text_for_match(d) != norm_station
        ]
        if opposite_items:
            directions_items = opposite_items

    results = []
    for direction, entries in directions_items[:2]:
        entries.sort(key=lambda pair: pair[0])
        sorted_times = [lbl for _, lbl in entries[:3]]
        results.append({
            "direction": direction,
            "terminus": f"Vers {direction}",
            "times": sorted_times,
            "affluence": "Temps réel IDFM",
        })

    if not results:
        traffic_level = "disrupted"
        traffic_status = "Aucun passage prévu / Service interrompu"
    elif has_cancelled:
        traffic_level = "disrupted"
        traffic_status = "Perturbations importantes sur la ligne"
    elif has_delayed:
        traffic_level = "slow"
        traffic_status = "Trafic ralenti / irrégulier"
    else:
        traffic_level = "ok"
        traffic_status = "Trafic normal sur la ligne"

    return results, traffic_level, traffic_status


def build_transport_payload(stop_ref: str = "", station_name: str = "", force_refresh: bool = False) -> dict:
    os.makedirs(CACHE_DIR, exist_ok=True)
    catalog = load_or_build_catalog()
    raw_refs = stop_ref.strip() or catalog.get("default_selection", {}).get("stopRef", "")
    effective_stop_ref = ",".join(
        r for r in (normalize_stop_ref(part) for part in raw_refs.split(",")) if r
    )
    effective_station = station_name.strip() or catalog.get("default_selection", {}).get("station", "")
    cache_key = f"{effective_stop_ref}|{effective_station}"

    now_ts = time.time()
    if not force_refresh:
        with _departures_lock:
            cached_entry = _departures_cache.get(cache_key)
            if cached_entry and (now_ts - cached_entry["ts"]) < MEMORY_CACHE_TTL_SEC:
                return cached_entry["payload"]

    payload = {
        "fetched_at": datetime.now().isoformat(),
        "api_configured": bool(PRIM_API_KEY),
        "default_selection": catalog.get("default_selection", {}),
        "types": catalog.get("types", []),
        "lines": catalog.get("lines", {}),
        "departures": [],
        "traffic_level": "slow",
        "traffic_status": "En attente des données temps réel",
    }

    if PRIM_API_KEY and effective_stop_ref:
        try:
            deps, t_level, t_status = fetch_stop_monitoring(effective_stop_ref, effective_station)
            payload["departures"] = deps
            payload["traffic_level"] = t_level
            payload["traffic_status"] = t_status
        except Exception as exc:
            payload["error"] = str(exc)
            payload["traffic_level"] = "disrupted"
            payload["traffic_status"] = "Indisponibilité temps réel"

    with _departures_lock:
        _departures_cache[cache_key] = {"ts": time.time(), "payload": payload}

    try:
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
    except Exception:
        pass

    return payload


def background_updater():
    while True:
        time.sleep(REFRESH_INTERVAL_SEC)
        try:
            build_transport_payload(force_refresh=True)
        except Exception:
            pass


class TransportHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/transport":
            params = parse_qs(parsed.query)
            stop_ref = params.get("stop_ref", [""])[0].strip()
            station_name = params.get("station", [""])[0].strip()
            data = build_transport_payload(stop_ref=stop_ref, station_name=station_name)
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            try:
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                pass
        else:
            try:
                self.send_response(404)
                self.end_headers()
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                pass

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    print("Service transport local actif sur http://127.0.0.1:5002/api/transport")
    build_transport_payload(force_refresh=True)
    t = threading.Thread(target=background_updater, daemon=True)
    t.start()
    ThreadingHTTPServer(("127.0.0.1", 5002), TransportHandler).serve_forever()