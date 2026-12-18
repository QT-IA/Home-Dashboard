import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ENV_FILE = os.path.join(BASE_DIR, ".env")


def _load_dotenv() -> None:
    if not os.path.exists(ENV_FILE):
        return
    with open(ENV_FILE, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v


_load_dotenv()
TODOIST_TOKEN = os.environ.get("TODOIST_API_TOKEN", "").strip()
TODOIST_BASE = "https://api.todoist.com/api/v1"


def _todoist_request(method: str, path: str, payload: dict | None = None):
    data = None
    headers = {
        "Authorization": f"Bearer {TODOIST_TOKEN}",
        "Accept": "application/json",
    }
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"

    req = Request(f"{TODOIST_BASE}{path}", data=data, headers=headers, method=method)
    with urlopen(req, timeout=10) as resp:
        raw = resp.read().decode("utf-8").strip()
        return json.loads(raw) if raw else {}


def _extract_list(data, key_options: tuple[str, ...] = ("results", "items", "data")) -> list:
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in key_options:
            if isinstance(data.get(key), list):
                return data[key]
    return []


def _map_importance(priority: int | None) -> str:
    if priority in (4, 3):
        return "high"
    return "normal"


def _fetch_all_open_tasks() -> list[dict]:
    if not TODOIST_TOKEN:
        return []

    projects_raw = _todoist_request("GET", "/projects")
    projects = _extract_list(projects_raw, ("results", "projects", "items", "data"))
    project_names = {
        str(p.get("id")): (p.get("name") or "Todoist")
        for p in projects
        if isinstance(p, dict) and p.get("id") is not None
    }

    tasks_raw = _todoist_request("GET", "/tasks")
    tasks_data = _extract_list(tasks_raw, ("results", "tasks", "items", "data"))
    formatted_tasks: list[dict] = []

    for item in tasks_data:
        if not isinstance(item, dict):
            continue
        if item.get("checked") is True or item.get("is_completed") is True:
            continue

        due_obj = item.get("due") or {}
        due_date = (due_obj.get("date") or "")[:10]
        proj_id = str(item.get("project_id") or "")
        list_name = project_names.get(proj_id, "Todoist")

        formatted_tasks.append({
            "id": str(item.get("id")),
            "title": item.get("content") or "Tâche",
            "listName": list_name,
            "dueDate": due_date,  # "YYYY-MM-DD" ou ""
            "dueLabel": f"Échéance {due_date}" if due_date else "",
            "dueSort": due_date or "9999-12-31",
            "priority": item.get("priority") or 1,
            "importance": _map_importance(item.get("priority")),
        })

    formatted_tasks.sort(key=lambda t: (t["dueSort"], t["title"].lower()))
    return formatted_tasks


class TodoHandler(BaseHTTPRequestHandler):
    def _set_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._set_cors_headers()
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8", errors="replace")
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}

    def do_OPTIONS(self):
        try:
            self.send_response(204)
            self._set_cors_headers()
            self.end_headers()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/todo":
            try:
                tasks = _fetch_all_open_tasks()
                self._send_json({"tasks": tasks})
            except HTTPError as exc:
                detail = ""
                try:
                    detail = exc.read().decode("utf-8", errors="replace")
                except Exception:
                    detail = str(exc)
                self._send_json(
                    {"tasks": [], "error": f"Todoist HTTP {exc.code}: {detail}"},
                    status=502,
                )
            except Exception as exc:
                self._send_json({"tasks": [], "error": str(exc)}, status=502)
            return
        self._send_json({"error": "Not found"}, status=404)

    def do_POST(self):
        parsed = urlparse(self.path)
        if not TODOIST_TOKEN:
            self._send_json({"error": "TODOIST_API_TOKEN manquant"}, status=500)
            return

        try:
            if parsed.path == "/api/todo":
                body = self._read_json_body()
                title = str(body.get("title") or body.get("content") or "").strip()
                if not title:
                    self._send_json({"error": "Le titre de la tâche est requis"}, status=400)
                    return

                payload = {"content": title}
                if body.get("dueString"):
                    payload["due_string"] = str(body["dueString"]).strip()

                created = _todoist_request("POST", "/tasks", payload)
                self._send_json({"ok": True, "task": created}, status=201)
                return

            if parsed.path.startswith("/api/todo/") and parsed.path.endswith("/complete"):
                parts = [p for p in parsed.path.split("/") if p]
                # Attendu: ["api", "todo", "<task_id>", "complete"]
                if len(parts) != 4:
                    self._send_json({"error": "Chemin invalide"}, status=400)
                    return
                task_id = parts[2]
                _todoist_request("POST", f"/tasks/{task_id}/close")
                self._send_json({"ok": True, "id": task_id}, status=200)
                return

            if parsed.path.startswith("/api/todo/") and parsed.path.endswith("/update"):
                parts = [p for p in parsed.path.split("/") if p]
                # Attendu: ["api", "todo", "<task_id>", "update"]
                if len(parts) != 4:
                    self._send_json({"error": "Chemin invalide"}, status=400)
                    return
                task_id = parts[2]
                body = self._read_json_body()
                payload: dict = {}

                if "title" in body or "content" in body:
                    clean_title = str(body.get("title") or body.get("content") or "").strip()
                    if clean_title:
                        payload["content"] = clean_title

                if "priority" in body:
                    prio = int(body["priority"])
                    if prio in (1, 2, 3, 4):
                        payload["priority"] = prio
                elif "importance" in body:
                    payload["priority"] = 4 if body["importance"] == "high" else 1

                if "dueDate" in body:
                    due_val = str(body["dueDate"] or "").strip()
                    if due_val:
                        payload["due_date"] = due_val
                    else:
                        payload["due_string"] = "no date"

                if not payload:
                    self._send_json({"error": "Aucun champ à mettre à jour"}, status=400)
                    return

                updated = _todoist_request("POST", f"/tasks/{task_id}", payload)
                self._send_json({"ok": True, "task": updated}, status=200)
                return
            
            self._send_json({"error": "Not found"}, status=404)
        except HTTPError as exc:
            detail = ""
            try:
                detail = exc.read().decode("utf-8", errors="replace")
            except Exception:
                detail = str(exc)
            self._send_json(
                {"ok": False, "error": f"Todoist HTTP {exc.code}: {detail}"},
                status=502,
            )
        except Exception as exc:
            self._send_json({"ok": False, "error": str(exc)}, status=502)

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    print("Service Todoist (API v1) actif sur http://127.0.0.1:5007/api/todo")
    ThreadingHTTPServer(("127.0.0.1", 5007), TodoHandler).serve_forever()