import asyncio
import json
import os
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import aiohttp
from bring_api import Bring

HOST = "127.0.0.1"
PORT = 5005
CACHE_TTL_S = 15

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"


def load_env_file():
    if not ENV_FILE.exists():
        return
    for raw_line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


load_env_file()

_cache = {"ts": 0.0, "list_uuid": "", "payload": None}


def _to_plain(obj):
    if obj is None or isinstance(obj, (str, int, float, bool)):
        return obj
    if isinstance(obj, dict):
        return {str(k): _to_plain(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set)):
        return [_to_plain(x) for x in obj]
    if hasattr(obj, "model_dump") and callable(obj.model_dump):
        return _to_plain(obj.model_dump())
    if hasattr(obj, "to_dict") and callable(obj.to_dict):
        return _to_plain(obj.to_dict())
    if hasattr(obj, "dict") and callable(obj.dict):
        return _to_plain(obj.dict())
    if hasattr(obj, "__dict__"):
        return {
            str(k): _to_plain(v)
            for k, v in vars(obj).items()
            if not str(k).startswith("_") and not callable(v)
        }
    return str(obj)


def _normalize_items(raw_items):
    # Tente d'abord l'accès direct aux attributs de BringListResponse
    purchase_raw = []
    if hasattr(raw_items, "purchase"):
        purchase_raw = getattr(raw_items, "purchase") or []
    elif hasattr(raw_items, "items"):
        inner_items = getattr(raw_items, "items")
        if hasattr(inner_items, "purchase"):
            purchase_raw = getattr(inner_items, "purchase") or []
        elif isinstance(inner_items, dict):
            purchase_raw = inner_items.get("purchase") or []
        elif isinstance(inner_items, list):
            purchase_raw = inner_items
    else:
        plain = _to_plain(raw_items)
        if isinstance(plain, dict):
            if isinstance(plain.get("items"), dict):
                purchase_raw = plain["items"].get("purchase") or []
            else:
                purchase_raw = plain.get("purchase") or plain.get("items") or []
        elif isinstance(plain, list):
            purchase_raw = plain

    normalized = []
    for it in purchase_raw:
        item = _to_plain(it)
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or item.get("itemId") or "").strip()
        if not name:
            continue
        normalized.append({
            "name": name,
            "itemId": str(item.get("itemId") or name),
            "spec": str(item.get("specification") or item.get("spec") or "").strip(),
            "uuid": str(item.get("uuid") or ""),
        })
    return normalized

async def _with_bring(action_coro):
    email = os.environ.get("BRING_EMAIL", "").strip()
    password = os.environ.get("BRING_PASSWORD", "").strip()
    if not email or not password:
        raise RuntimeError("BRING_EMAIL ou BRING_PASSWORD manquant dans python/.env")

    async with aiohttp.ClientSession() as session:
        bring = Bring(session, email, password)
        await bring.login()
        return await action_coro(bring)


def run_async(coro):
    return asyncio.run(coro)


def _extract_lists(raw_lists_resp):
    plain = _to_plain(raw_lists_resp)
    raw_lists = []
    if isinstance(plain, dict):
        raw_lists = plain.get("lists") or []
    elif isinstance(plain, list):
        raw_lists = plain

    formatted = []
    for lst in raw_lists:
        item = _to_plain(lst)
        if not isinstance(item, dict):
            continue
        uuid = item.get("listUuid") or item.get("uuid") or ""
        name = item.get("name") or "Courses"
        if uuid:
            formatted.append({"uuid": uuid, "name": name})
    return formatted

def fetch_bring_snapshot(requested_list_uuid: str = "", force: bool = False):
    now = time.time()
    if (
        not force
        and _cache["payload"] is not None
        and (now - _cache["ts"]) < CACHE_TTL_S
        and (not requested_list_uuid or requested_list_uuid == _cache["list_uuid"])
    ):
        return _cache["payload"]

    async def _load(bring: Bring):
        lists_resp = await bring.load_lists()
        formatted_lists = _extract_lists(lists_resp)
        if not formatted_lists:
            return {
                "ok": False,
                "error": "Aucune liste Bring! trouvée sur ce compte.",
                "lists": [],
                "activeListUuid": "",
                "items": [],
            }

        target_uuid = requested_list_uuid or _cache["list_uuid"] or formatted_lists[0]["uuid"]
        if not any(l["uuid"] == target_uuid for l in formatted_lists):
            target_uuid = formatted_lists[0]["uuid"]

        raw_list = await bring.get_list(target_uuid)
        items = _normalize_items(raw_list)
        active_name = next((l["name"] for l in formatted_lists if l["uuid"] == target_uuid), "Courses")

        return {
            "ok": True,
            "lists": formatted_lists,
            "activeListUuid": target_uuid,
            "activeListName": active_name,
            "items": items,
            "updatedAt": int(now),
        }

    payload = run_async(_with_bring(_load))
    if payload.get("ok"):
        _cache["ts"] = now
        _cache["list_uuid"] = payload.get("activeListUuid", "")
        _cache["payload"] = payload
    return payload


def add_bring_item(list_uuid: str, name: str, spec: str = ""):
    clean_name = (name or "").strip()
    clean_spec = (spec or "").strip()
    if not clean_name:
        raise ValueError("Nom d'article vide")

    async def _add(bring: Bring):
        target_uuid = list_uuid or _cache["list_uuid"]
        if not target_uuid:
            lists = _extract_lists(await bring.load_lists())
            if not lists:
                raise RuntimeError("Aucune liste Bring! disponible")
            target_uuid = lists[0]["uuid"]
        await bring.save_item(target_uuid, clean_name, clean_spec)
        return target_uuid

    used_uuid = run_async(_with_bring(_add))
    return fetch_bring_snapshot(used_uuid, force=True)


def complete_bring_item(list_uuid: str, item_id: str):
    clean_id = (item_id or "").strip()
    if not clean_id:
        raise ValueError("Identifiant d'article manquant")

    async def _complete(bring: Bring):
        target_uuid = list_uuid or _cache["list_uuid"]
        if not target_uuid:
            lists = _extract_lists(await bring.load_lists())
            if not lists:
                raise RuntimeError("Aucune liste Bring! disponible")
            target_uuid = lists[0]["uuid"]
        await bring.complete_item(target_uuid, clean_id)
        return target_uuid

    used_uuid = run_async(_with_bring(_complete))
    return fetch_bring_snapshot(used_uuid, force=True)


class BringHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def _set_headers(self, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw.strip() else {}

    def do_OPTIONS(self):
        self._set_headers(204)

    def do_GET(self):
        parsed = urlparse(self.path)
        clean_path = parsed.path.rstrip("/") or "/"
        if clean_path not in ("/api/bring", "/"):
            self._set_headers(404)
            self.wfile.write(json.dumps({"ok": False, "error": f"Route inconnue: {clean_path}"}).encode("utf-8"))
            return

        qs = parse_qs(parsed.query)
        list_uuid = (qs.get("list_uuid") or [""])[0]
        force = (qs.get("refresh") or ["0"])[0] in ("1", "true", "yes")

        try:
            data = fetch_bring_snapshot(requested_list_uuid=list_uuid, force=force)
            self._set_headers(200)
            self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))
        except Exception as exc:
            traceback.print_exc()
            self._set_headers(500)
            self.wfile.write(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False).encode("utf-8"))

    def do_POST(self):
        parsed = urlparse(self.path)
        clean_path = parsed.path.rstrip("/") or "/"
        try:
            body = self._read_json_body()
            if clean_path == "/api/bring/add":
                data = add_bring_item(
                    list_uuid=body.get("list_uuid", ""),
                    name=body.get("name", ""),
                    spec=body.get("spec", ""),
                )
            elif clean_path == "/api/bring/complete":
                data = complete_bring_item(
                    list_uuid=body.get("list_uuid", ""),
                    item_id=body.get("item_id", ""),
                )
            else:
                self._set_headers(404)
                self.wfile.write(json.dumps({"ok": False, "error": f"Route POST inconnue: {clean_path}"}).encode("utf-8"))
                return

            self._set_headers(200)
            self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))
        except Exception as exc:
            traceback.print_exc()
            self._set_headers(400)
            self.wfile.write(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False).encode("utf-8"))


def main():
    server = ThreadingHTTPServer((HOST, PORT), BringHandler)
    print(f"[Bring API] En écoute sur http://{HOST}:{PORT}/api/bring")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()