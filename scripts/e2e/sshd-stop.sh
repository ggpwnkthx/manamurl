#!/bin/sh
set -u

if [ -n "${MANAMURL_E2E_SSHD_DIR:-}" ]; then
  DIR=$MANAMURL_E2E_SSHD_DIR
elif [ -n "${XDG_RUNTIME_DIR:-}" ]; then
  DIR=$XDG_RUNTIME_DIR/manamurl-e2e-sshd
else
  DIR=/tmp/manamurl-e2e-sshd-$(id -u)
fi

if [ ! -d "$DIR" ]; then
  exit 0
fi

if [ ! -f "$DIR/sshd_config" ]; then
  printf '%s is not a directory of sshd-start.sh\n' "$DIR" >&2
  exit 1
fi

PIDFILE=$DIR/sshd.pid
ROOT_PID=
if [ -f "$PIDFILE" ]; then
  ROOT_PID=$(cat "$PIDFILE" 2>/dev/null || true)
fi

is_alive() {
  if ! kill -0 "$1" 2>/dev/null; then
    return 1
  fi
  state=$(ps -o stat= -p "$1" 2>/dev/null | tr -d ' ')
  case "$state" in
    "" | Z*) return 1 ;;
    *) return 0 ;;
  esac
}

is_server_pid() {
  if [ -z "$1" ] || ! is_alive "$1"; then
    return 1
  fi
  server_args=$(ps -o args= -p "$1" 2>/dev/null || true)
  case "$server_args" in
    *"$DIR/sshd_config"*) return 0 ;;
    *) return 1 ;;
  esac
}

CHILDREN=
collect_descendants() {
  for child_pid in $(pgrep -P "$1" 2>/dev/null || true); do
    CHILDREN="${CHILDREN} ${child_pid}"
    collect_descendants "${child_pid}"
  done
}

if is_server_pid "$ROOT_PID"; then
  collect_descendants "$ROOT_PID"
  kill "$ROOT_PID" 2>/dev/null || true
  for child in $CHILDREN; do
    kill "$child" 2>/dev/null || true
  done

  i=0
  while [ "$i" -lt 50 ]; do
    alive=0
    for pid in $ROOT_PID $CHILDREN; do
      if is_alive "$pid"; then
        alive=1
      fi
    done
    if [ "$alive" -eq 0 ]; then
      break
    fi
    sleep 0.1
    i=$((i + 1))
  done

  for pid in $ROOT_PID $CHILDREN; do
    if is_alive "$pid"; then
      kill -9 "$pid" 2>/dev/null || true
    fi
  done

  i=0
  while [ "$i" -lt 20 ]; do
    alive=0
    for pid in $ROOT_PID $CHILDREN; do
      if is_alive "$pid"; then
        alive=1
      fi
    done
    if [ "$alive" -eq 0 ]; then
      break
    fi
    sleep 0.05
    i=$((i + 1))
  done
fi

rm -rf "$DIR"
