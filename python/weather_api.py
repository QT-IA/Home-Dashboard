import json
import os
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.request import urlopen

LAT = 48.8565
LON = 2.3982
REFRESH_INTERVAL_SEC = 600  # 10 minutes
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(BASE_DIR, "cache")
CACHE_FILE = os.path.join(CACHE_DIR, "weather.json")

API_URL = (
    f"https://api.open-meteo.com/v1/forecast?latitude={LAT}&longitude={LON}"
    "&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m,weather_code"
    "&hourly=temperature_2m,precipitation_probability,weather_code"
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
    "&timezone=Europe%2FParis"
)

_cache_lock = threading.Lock()


def fetch_and_cache_weather() -> dict:
    os.makedirs(CACHE_DIR, exist_ok=True)
    with _cache_lock:
        try:
            with urlopen(API_URL, timeout=10) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            payload["fetched_at"] = datetime.now().isoformat()
            with open(CACHE_FILE, "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, indent=2)
            return payload
        except Exception:
            if os.path.exists(CACHE_FILE):
                with open(CACHE_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
            raise


def background_updater():
    while True:
        time.sleep(REFRESH_INTERVAL_SEC)
        try:
            fetch_and_cache_weather()
        except Exception:
            pass


class WeatherHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/weather"):
            try:
                data = fetch_and_cache_weather()
                body = json.dumps(data, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:
                self.send_response(503)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(exc)}).encode("utf-8"))
        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    print("Service météo local actif sur http://127.0.0.1:5001/api/weather (MAJ auto toutes les 10 min)")
    try:
        fetch_and_cache_weather()
    except Exception as e:
        print("Avertissement démarrage météo :", e)

    t = threading.Thread(target=background_updater, daemon=True)
    t.start()
    HTTPServer(("127.0.0.1", 5001), WeatherHandler).serve_forever()