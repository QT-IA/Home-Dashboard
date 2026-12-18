import asyncio
import os
from pathlib import Path
import re
import socket
from flask import Flask, jsonify, request
from androidtvremote2 import AndroidTVRemote

BASE_DIR = Path(__file__).resolve().parent


def load_local_env(env_path: Path) -> None:
    if not env_path.is_file():
        raise RuntimeError(f"Fichier .env introuvable : {env_path}")
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def require_env(name: str) -> str:
    val = os.environ.get(name, "").strip()
    if not val:
        raise RuntimeError(f"Variable manquante dans .env : {name}")
    return val


def resolve_local_path(env_name: str) -> str:
    raw = require_env(env_name)
    p = Path(raw)
    return str(p if p.is_absolute() else (BASE_DIR / p).resolve())


load_local_env(BASE_DIR / ".env")

app = Flask(__name__)

TV_IP = require_env("TCL_TV_IP")
TV_MAC = require_env("TCL_TV_MAC")
BROADCAST_IP = require_env("TV_WOL_BROADCAST")
CERT_FILE = resolve_local_path("TV_CERT_FILE")
KEY_FILE = resolve_local_path("TV_KEY_FILE")
CLIENT_NAME = require_env("TV_CLIENT_NAME")
ALLOWED_ORIGINS = {
    origin.strip()
    for origin in os.environ.get("TV_ALLOWED_ORIGINS", "http://127.0.0.1:8080,http://localhost:8080").split(",")
    if origin.strip()
}

APP_TARGETS = {
    "netflix": "nflx://www.netflix.com",
    "youtube": "https://www.youtube.com",
    "prime": "https://app.primevideo.com",
    "disney": "https://www.disneyplus.com",
    "canal": "https://www.canalplus.com",
}


@app.after_request
def add_cors_headers(response):
    origin = request.headers.get("Origin")
    if origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
    response.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return response


@app.route("/api/tv/launch", methods=["OPTIONS"])
def tv_launch_options():
    return ("", 204)


def send_wol(mac: str, broadcast: str = BROADCAST_IP) -> None:
    cleaned = re.sub(r"[^0-9a-fA-F]", "", mac)
    if len(cleaned) != 12:
        raise ValueError("Adresse MAC invalide pour le WoL")
    payload = bytes.fromhex("FF" * 6 + cleaned * 16)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        sock.sendto(payload, (broadcast, 9))


async def _launch_remote(app_link: str) -> None:
    remote = AndroidTVRemote(CLIENT_NAME, CERT_FILE, KEY_FILE, TV_IP)
    try:
        await remote.async_connect()
        remote.send_launch_app_command(app_link)
        await asyncio.sleep(1.0)
    finally:
        remote.disconnect()


@app.post("/api/tv/launch")
def tv_launch():
    data = request.get_json(silent=True) or {}
    app_key = (data.get("app") or "").strip().lower()
    wake_if_off = bool(data.get("wakeIfOff", True))

    wol_sent = False
    if wake_if_off and TV_MAC:
        try:
            send_wol(TV_MAC)
            wol_sent = True
        except Exception as exc:
            return jsonify({"ok": False, "error": f"WoL: {exc}"}), 500

    target = data.get("appLink") or APP_TARGETS.get(app_key)
    if not target:
        return jsonify({"ok": False, "error": "Application inconnue"}), 400

    try:
        asyncio.run(_launch_remote(target))
        return jsonify({"ok": True, "mode": "remote_v2", "app": app_key, "wolSent": wol_sent})
    except Exception as exc:
        app.logger.exception("remote_v2 launch failed")
        return jsonify({"ok": False, "mode": "remote_v2", "wolSent": wol_sent, "error": str(exc)}), 502


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5008)