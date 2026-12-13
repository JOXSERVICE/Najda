#!/bin/sh
set -eu

WEB_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
BACKEND_DIR="$WEB_DIR/backend"
FRONTEND_DIR="$WEB_DIR/frontend"
LOCAL_DIR="$HOME/Library/Application Support/NajdaLocal"
MONGOD_BIN=${MONGOD_BIN:-"$LOCAL_DIR/mongodb/bin/mongod"}
MONGO_DATA_DIR="$LOCAL_DIR/data"
MONGO_LOG="$LOCAL_DIR/mongod.log"
MONGO_PORT=${MONGO_PORT:-27018}
API_PORT=${API_PORT:-5002}
WEB_PORT=${WEB_PORT:-5174}
MONGO_URI="mongodb://127.0.0.1:$MONGO_PORT/disaster-platform"

MONGO_PID=
BACKEND_PID=
FRONTEND_PID=
STARTED_MONGO=0

stop_process() {
  if [ -n "$1" ]; then
    kill "$1" 2>/dev/null || true
    wait "$1" 2>/dev/null || true
  fi
}

cleanup() {
  trap - EXIT INT TERM
  stop_process "$FRONTEND_PID"
  stop_process "$BACKEND_PID"
  if [ "$STARTED_MONGO" -eq 1 ]; then
    stop_process "$MONGO_PID"
  fi
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ ! -x "$MONGOD_BIN" ]; then
  echo "MongoDB was not found at: $MONGOD_BIN" >&2
  echo "Set MONGOD_BIN to a local mongod executable." >&2
  exit 1
fi

if [ ! -x "$FRONTEND_DIR/node_modules/.bin/vite" ] ||
   [ ! -d "$BACKEND_DIR/node_modules/mongoose" ]; then
  echo "Install the existing frontend and backend dependencies before starting." >&2
  exit 1
fi

for port in "$API_PORT" "$WEB_PORT"; do
  if nc -z 127.0.0.1 "$port" >/dev/null 2>&1; then
    echo "Port $port is already in use; no existing process was stopped." >&2
    exit 1
  fi
done

check_mongo() {
  (
    cd "$BACKEND_DIR"
    MONGO_URI="$MONGO_URI" node -e 'const mongoose=require("mongoose");mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:1500}).then(async()=>{await mongoose.connection.db.admin().ping();await mongoose.disconnect()}).catch(()=>process.exit(1))'
  ) >/dev/null 2>&1
}

if ! check_mongo; then
  if nc -z 127.0.0.1 "$MONGO_PORT" >/dev/null 2>&1; then
    echo "Port $MONGO_PORT is open but does not accept a local MongoDB connection." >&2
    exit 1
  fi

  mkdir -p "$MONGO_DATA_DIR"
  "$MONGOD_BIN" \
    --dbpath "$MONGO_DATA_DIR" \
    --bind_ip 127.0.0.1 \
    --port "$MONGO_PORT" \
    --logpath "$MONGO_LOG" \
    --logappend &
  MONGO_PID=$!
  STARTED_MONGO=1

  attempt=0
  until check_mongo; do
    if ! kill -0 "$MONGO_PID" 2>/dev/null; then
      echo "Local MongoDB exited before it became ready." >&2
      exit 1
    fi
    if [ "$attempt" -ge 30 ]; then
      echo "Timed out waiting for local MongoDB." >&2
      exit 1
    fi
    sleep 1
    attempt=$((attempt + 1))
  done
fi

(
  cd "$BACKEND_DIR"
  HOST=0.0.0.0 \
  PORT="$API_PORT" \
  MONGO_URI="$MONGO_URI" \
  USE_MOCK_SLUDI=true \
  FRONTEND_URL="${FRONTEND_URL:-http://localhost:$WEB_PORT}" \
    node app.js
) &
BACKEND_PID=$!

wait_for_url() {
  url=$1
  service=$2
  pid=$3
  attempt=0

  until curl -fsS --max-time 2 "$url" >/dev/null 2>&1; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "$service exited before it became ready." >&2
      return 1
    fi
    if [ "$attempt" -ge 30 ]; then
      echo "Timed out waiting for $service." >&2
      return 1
    fi
    sleep 1
    attempt=$((attempt + 1))
  done
}

wait_for_url "http://127.0.0.1:$API_PORT/api/health" "Backend" "$BACKEND_PID"

(
  cd "$FRONTEND_DIR"
  NAJDA_TUNNEL_HOST="${NAJDA_TUNNEL_HOST:-}" \
  VITE_API_BASE_URL="${VITE_API_BASE_URL:-http://127.0.0.1:$API_PORT}" \
    ./node_modules/.bin/vite --host localhost --port "$WEB_PORT" --strictPort
) &
FRONTEND_PID=$!

wait_for_url "http://localhost:$WEB_PORT/login" "Frontend" "$FRONTEND_PID"

echo "Najda local app is ready:"
echo "  Frontend: http://localhost:$WEB_PORT"
echo "  API:      http://127.0.0.1:$API_PORT"
echo "  MongoDB:  127.0.0.1:$MONGO_PORT (local only)"
echo "Press Ctrl+C to stop services started by this script. Local database files are kept."

wait
