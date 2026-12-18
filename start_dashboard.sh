#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR"
WEB_PORT="8080"
APP_URL="http://127.0.0.1:${WEB_PORT}/index.html"

API_SCRIPTS=(
    "$PROJECT_DIR/python/weather_api.py"
    "$PROJECT_DIR/python/transport_api.py"
    "$PROJECT_DIR/python/deezer_api.py"
    "$PROJECT_DIR/python/velib_api.py"
    "$PROJECT_DIR/python/bring!_api.py"
    "$PROJECT_DIR/python/calendar_api.py"
    "$PROJECT_DIR/python/todo_api.py"
    "$PROJECT_DIR/python/tv_bridge.py"
)

PIDS=()

cleanup() {
    echo ""
    echo "Arrêt des services Python et du serveur web..."
    for pid in "${PIDS[@]}"; do
        if kill -0 "$pid" 2>/dev/null; then
            kill "$pid" 2>/dev/null || true
        fi
    done
    exit 0
}

trap cleanup INT TERM EXIT

# Utilisation prioritaire du Python de l'environnement virtuel .venv
if [ -x "$PROJECT_DIR/.venv/bin/python" ]; then
    PYTHON_CMD="$PROJECT_DIR/.venv/bin/python"
elif [ -x "$PROJECT_DIR/.venv/Scripts/python.exe" ]; then
    PYTHON_CMD="$PROJECT_DIR/.venv/Scripts/python.exe"
elif command -v python3 >/dev/null 2>&1; then
    PYTHON_CMD="python3"
elif command -v python >/dev/null 2>&1; then
    PYTHON_CMD="python"
else
    echo "Erreur : Python introuvable (ni .venv ni PATH)."
    read -r -p "Appuie sur Entrée pour quitter..."
    exit 1
fi

echo "Python utilisé : $PYTHON_CMD"

cd "$PROJECT_DIR" || {
    echo "Erreur : impossible d'accéder à $PROJECT_DIR"
    read -r -p "Appuie sur Entrée pour quitter..."
    exit 1
}

if [ -f "$PROJECT_DIR/.env" ]; then
    set -a
    # shellcheck disable=SC1091
    source "$PROJECT_DIR/.env"
    set +a
fi

echo "=== Démarrage des APIs Python ==="
for script in "${API_SCRIPTS[@]}"; do
    if [ -f "$script" ]; then
        echo "Lancement : $script"
        "$PYTHON_CMD" "$script" &
        PIDS+=($!)
    else
        echo "Attention : fichier introuvable -> $script"
    fi
done

echo "Démarrage du serveur web local sur http://127.0.0.1:${WEB_PORT} ..."
"$PYTHON_CMD" -m http.server "$WEB_PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
PIDS+=($!)

sleep 2

echo "Ouverture de l'application : $APP_URL"
if command -v start >/dev/null 2>&1; then
    start "" "$APP_URL"
elif command -v cmd.exe >/dev/null 2>&1; then
    cmd.exe /c start "" "$APP_URL" >/dev/null 2>&1
elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$APP_URL" >/dev/null 2>&1
else
    echo "Ouvre manuellement : $APP_URL"
fi

echo ""
echo "Application lancée. Garde cette fenêtre ouverte (ou fais Ctrl+C pour tout arrêter)."
wait