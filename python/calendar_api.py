import json
import os
import re
import threading
import time
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ENV_FILE = os.path.join(BASE_DIR, ".env")
DEFAULT_ALERT_MINUTES_BEFORE = 5.0


def _load_dotenv() -> None:
    if not os.path.exists(ENV_FILE):
        return
    with open(ENV_FILE, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v


_load_dotenv()

REFRESH_INTERVAL_SEC = 60

_cache_lock = threading.Lock()
_cached_events = []
_last_updated = ""


def _unfold_ics(raw_text: str) -> str:
    return re.sub(r"\r?\n[ \t]", "", raw_text)


def _unescape_ics(val: str) -> str:
    return (
        val.replace("\\n", " ")
        .replace("\\N", " ")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
        .strip()
    )


def _parse_ics_dt(raw_val: str):
    cleaned = raw_val.strip()
    if ":" in cleaned:
        cleaned = cleaned.split(":")[-1].strip()

    # Journée entière YYYYMMDD
    if re.fullmatch(r"\d{8}", cleaned):
        dt = datetime.strptime(cleaned, "%Y%m%d")
        return dt.replace(tzinfo=datetime.now().astimezone().tzinfo), True

    # Date-heure UTC YYYYMMDDTHHMMSSZ
    if cleaned.endswith("Z") and len(cleaned) >= 16:
        dt = datetime.strptime(cleaned[:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc)
        return dt.astimezone(), False

    # Date-heure locale ou avec offset
    m = re.match(r"^(\d{8}T\d{6})", cleaned)
    if m:
        dt = datetime.strptime(m.group(1), "%Y%m%dT%H%M%S")
        return dt.replace(tzinfo=datetime.now().astimezone().tzinfo), False

    return None, False


FR_DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
FR_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]


def _format_time_label(start_dt: datetime, end_dt, all_day: bool) -> str:
    now = datetime.now(start_dt.tzinfo)
    if start_dt.date() == now.date():
        day_word = "Aujourd'hui"
    else:
        day_name = FR_DAYS[start_dt.weekday()]
        month_name = FR_MONTHS[start_dt.month - 1]
        day_word = f"{day_name} {start_dt.day} {month_name}"

    if all_day:
        return f"{day_word} • Journée entière"

    start_hm = start_dt.strftime("%H:%M")
    if end_dt:
        return f"{day_word} • {start_hm} – {end_dt.strftime('%H:%M')}"
    return f"{day_word} • {start_hm}"


def _fetch_ics_events(url: str, source_name: str) -> list:
    if not url:
        return []
    req = Request(url, headers={"User-Agent": "HomeDashboardCalendar/1.0"})
    with urlopen(req, timeout=15) as resp:
        text = _unfold_ics(resp.read().decode("utf-8", errors="replace"))

    cal_name_match = re.search(r"^X-WR-CALNAME(?:;[^:]*)?:(.*)$", text, flags=re.MULTILINE)
    calendar_label = _unescape_ics(cal_name_match.group(1)) if cal_name_match else ""

    now = datetime.now().astimezone()
    events = []

    for block in re.findall(r"BEGIN:VEVENT(.*?)END:VEVENT", text, flags=re.DOTALL):
        uid = ""
        summary = "Événement"
        location = ""
        dtstart_raw = ""
        dtend_raw = ""

        for line in block.splitlines():
            if line.startswith("UID:"):
                uid = _unescape_ics(line[4:])
            elif line.startswith("SUMMARY"):
                summary = _unescape_ics(line.split(":", 1)[1] if ":" in line else "")
            elif line.startswith("LOCATION"):
                location = _unescape_ics(line.split(":", 1)[1] if ":" in line else "")
            elif line.startswith("DTSTART"):
                dtstart_raw = line
            elif line.startswith("DTEND"):
                dtend_raw = line

        start_dt, all_day = _parse_ics_dt(dtstart_raw)
        if not start_dt:
            continue
        end_dt, _ = _parse_ics_dt(dtend_raw) if dtend_raw else (None, False)

        alarms = []
        if not all_day and start_dt:
            alert_dt = start_dt - timedelta(minutes=DEFAULT_ALERT_MINUTES_BEFORE)
            alarms = [{
                "minutesBefore": DEFAULT_ALERT_MINUTES_BEFORE,
                "alertAtIso": alert_dt.isoformat(),
                "_alertTs": alert_dt.timestamp(),
            }]

        next_alarm = alarms[0] if alarms else None

        compare_ref = end_dt or start_dt
        alarm_ref_ts = next_alarm["_alertTs"] if next_alarm else compare_ref.timestamp()
        # Garde l'événement si sa fin est dans le futur OU si son alerte vient de passer (< 120s)
        if compare_ref < now and (now.timestamp() - alarm_ref_ts) > 120:
            continue

        base_uid = uid or f"{summary}-{start_dt.isoformat()}"
        event_id = f"{source_name}-{calendar_label}-{base_uid}-{start_dt.isoformat()}"
        events.append({
            "id": event_id,
            "title": summary,
            "location": location,
            "source": source_name,
            "calendarName": calendar_label,
            "startIso": start_dt.isoformat(),
            "timeLabel": _format_time_label(start_dt, end_dt, all_day),
            "alertAtIso": next_alarm["alertAtIso"] if next_alarm else None,
            "alarmMinutesBefore": next_alarm["minutesBefore"] if next_alarm else None,
            "alarms": [
                {"minutesBefore": a["minutesBefore"], "alertAtIso": a["alertAtIso"]}
                for a in alarms
            ],
            "_sortTs": start_dt.timestamp(),
        })

    return events


def _split_urls(raw_env: str) -> list:
    if not raw_env:
        return []
    parts = re.split(r"[,\n]+", raw_env)
    seen = set()
    unique_urls = []
    for u in parts:
        cleaned = u.strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            unique_urls.append(cleaned)
    return unique_urls


GOOGLE_ICS_URLS = _split_urls(os.environ.get("GOOGLE_ICS_URL", ""))
ICLOUD_ICS_URLS = _split_urls(os.environ.get("ICLOUD_ICS_URL", ""))


def _normalize_title(title: str) -> str:
    cleaned = re.sub(r"\s+", " ", (title or "")).strip().lower()
    return cleaned


def _dedupe_events(events: list) -> list:
    seen = set()
    unique_events = []

    for ev in events:
        key = (
            _normalize_title(ev.get("title", "")),
            ev.get("startIso", ""),
        )
        if key in seen:
            continue
        seen.add(key)
        unique_events.append(ev)

    return unique_events


def refresh_calendar_cache() -> dict:
    global _cached_events, _last_updated
    combined = []

    sources_to_fetch = (
        [(url, "google") for url in GOOGLE_ICS_URLS]
        + [(url, "icloud") for url in ICLOUD_ICS_URLS]
    )

    for url, src in sources_to_fetch:
        try:
            combined.extend(_fetch_ics_events(url, src))
        except Exception as exc:
            print(f"[ERREUR calendrier {src} ({url[:45]}...)]:", exc)

    combined = _dedupe_events(combined)
    combined.sort(key=lambda e: e["_sortTs"])
    clean_events = [
        {k: v for k, v in item.items() if k != "_sortTs"}
        for item in combined[:25]
    ]

    with _cache_lock:
        if clean_events or (not GOOGLE_ICS_URLS and not ICLOUD_ICS_URLS):
            _cached_events = clean_events
        _last_updated = datetime.now().isoformat()
        payload = {
            "updated_at": _last_updated,
            "events": list(_cached_events),
        }
    return payload


def _background_loop() -> None:
    while True:
        time.sleep(REFRESH_INTERVAL_SEC)
        try:
            refresh_calendar_cache()
        except Exception:
            pass


class CalendarHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/calendar"):
            with _cache_lock:
                payload = {
                    "updated_at": _last_updated,
                    "events": list(_cached_events),
                }
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    print("Service calendrier actif sur http://127.0.0.1:5006/api/calendar")
    refresh_calendar_cache()
    threading.Thread(target=_background_loop, daemon=True).start()
    ThreadingHTTPServer(("127.0.0.1", 5006), CalendarHandler).serve_forever()