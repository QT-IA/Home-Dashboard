import asyncio
import os
from pathlib import Path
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

HOST = require_env("TCL_TV_IP")
CERT = resolve_local_path("TV_CERT_FILE")
KEY = resolve_local_path("TV_KEY_FILE")
CLIENT_NAME = require_env("TV_CLIENT_NAME")


async def pair_tv() -> None:
    remote = AndroidTVRemote(CLIENT_NAME, CERT, KEY, HOST)
    await remote.async_generate_cert_if_missing()
    await remote.async_start_pairing()
    code = input("Code PIN affiché sur la TV : ").strip()
    await remote.async_finish_pairing(code)
    print("Appairage réussi.")
    remote.disconnect()


if __name__ == "__main__":
    asyncio.run(pair_tv())