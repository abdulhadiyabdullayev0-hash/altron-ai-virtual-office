#!/usr/bin/env bash
# ALTRON AI Virtual Office — start script.
# Birinchi ishga tushirishda .venv yaratadi va kutubxonalarni o'rnatadi,
# keyingi safar ularni qayta o'rnatmaydi (workspace saqlanib qoladi).
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8000}"
VENV=".venv"

if [ ! -x "$VENV/bin/python" ]; then
  echo "[run.sh] virtualenv yaratilmoqda..."
  python3 -m venv "$VENV"
fi

if ! "$VENV/bin/python" -c "import fastapi, httpx, uvicorn" >/dev/null 2>&1; then
  echo "[run.sh] kutubxonalar o'rnatilmoqda..."
  "$VENV/bin/pip" install -q --upgrade pip
  "$VENV/bin/pip" install -q -r requirements.txt
fi

echo "[run.sh] http://0.0.0.0:$PORT"
exec "$VENV/bin/python" -m uvicorn app:app --host 0.0.0.0 --port "$PORT"
