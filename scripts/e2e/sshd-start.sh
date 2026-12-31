#!/bin/sh
set -eu

if [ -n "${MANAMURL_E2E_SSHD_DIR:-}" ]; then
  DIR=$MANAMURL_E2E_SSHD_DIR
elif [ -n "${XDG_RUNTIME_DIR:-}" ]; then
  DIR=$XDG_RUNTIME_DIR/manamurl-e2e-sshd
else
  DIR=/tmp/manamurl-e2e-sshd-$(id -u)
fi
PORT=${MANAMURL_E2E_SSHD_PORT:-2222}
USER_NAME=$(id -un)
PIDFILE=$DIR/sshd.pid
ENTRY="podman@ssh://$USER_NAME@127.0.0.1:$PORT"

SSHD=${MANAMURL_E2E_SSHD:-/usr/sbin/sshd}

if [ ! -f "$SSHD" ] || [ ! -x "$SSHD" ]; then
  printf 'openssh-server is not installed\n' >&2
  exit 1
fi

is_server_pid() {
  if [ -z "$1" ] || ! kill -0 "$1" 2>/dev/null; then
    return 1
  fi
  server_args=$(ps -o args= -p "$1" 2>/dev/null || true)
  case "$server_args" in
    *"$DIR/sshd_config"*) return 0 ;;
    *) return 1 ;;
  esac
}

if [ -f "$PIDFILE" ]; then
  RUNNING_PID=$(cat "$PIDFILE" 2>/dev/null || true)
  if is_server_pid "$RUNNING_PID"; then
    RUNNING_PORT=$(cat "$DIR/port" 2>/dev/null || printf '%s' "$PORT")
    printf 'podman@ssh://%s@127.0.0.1:%s\n' "$USER_NAME" "$RUNNING_PORT"
    exit 0
  fi
fi

find_real_ssh() {
  old_ifs=$IFS
  IFS=:
  for dir in $PATH; do
    case "$dir" in
      "$DIR/bin" | "$DIR/bin/") continue ;;
    esac
    if [ -x "$dir/ssh" ] && [ ! -d "$dir/ssh" ]; then
      IFS=$old_ifs
      printf '%s\n' "$dir/ssh"
      return 0
    fi
  done
  IFS=$old_ifs
  for candidate in /usr/bin/ssh /bin/ssh /usr/local/bin/ssh; do
    if [ -x "$candidate" ]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

REAL_SSH=$(find_real_ssh) || {
  printf 'ssh is not installed\n' >&2
  exit 1
}

umask 077
mkdir -p "$DIR"
chmod 700 "$DIR"
mkdir -p "$DIR/bin"
rm -f "$PIDFILE" "$DIR/port" "$DIR/host_key" "$DIR/host_key.pub" \
  "$DIR/client_key" "$DIR/client_key.pub" "$DIR/authorized_keys" \
  "$DIR/known_hosts" "$DIR/sshd_config" "$DIR/ssh_config" \
  "$DIR/sshd.log" "$DIR/bin/ssh"

ssh-keygen -q -t ed25519 -N '' -f "$DIR/host_key"
ssh-keygen -q -t ed25519 -N '' -f "$DIR/client_key"
cp "$DIR/client_key.pub" "$DIR/authorized_keys"
chmod 600 "$DIR/authorized_keys" "$DIR/host_key" "$DIR/client_key"

HOST_KEY_LINE=$(cat "$DIR/host_key.pub")
printf '127.0.0.1 %s\n[127.0.0.1]:%s %s\n' "$HOST_KEY_LINE" "$PORT" "$HOST_KEY_LINE" \
  > "$DIR/known_hosts"

cat > "$DIR/sshd_config" <<CONFIG
ListenAddress 127.0.0.1
Port $PORT
HostKey $DIR/host_key
AuthorizedKeysFile $DIR/authorized_keys
PidFile $PIDFILE
UsePAM no
PasswordAuthentication no
KbdInteractiveAuthentication no
StrictModes no
MaxSessions 10
CONFIG

cat > "$DIR/ssh_config" <<CONFIG
Host 127.0.0.1
  Port $PORT
  IdentityFile $DIR/client_key
  IdentitiesOnly yes
  UserKnownHostsFile $DIR/known_hosts
CONFIG

cat > "$DIR/bin/ssh" <<EOF_BIN
#!/bin/sh
exec "$REAL_SSH" -F "$DIR/ssh_config" "\$@"
EOF_BIN
chmod 755 "$DIR/bin/ssh"

: > "$DIR/sshd.log"
if ! "$SSHD" -f "$DIR/sshd_config" > "$DIR/sshd.log" 2>&1; then
  cat "$DIR/sshd.log" >&2
  exit 1
fi

DEADLINE=$(($(date +%s) + 10))
ANSWERED=0
while :; do
  if "$DIR/bin/ssh" -o BatchMode=yes -o ConnectTimeout=1 127.0.0.1 true >/dev/null 2>&1; then
    ANSWERED=1
    break
  fi
  if [ "$(date +%s)" -ge "$DEADLINE" ]; then
    break
  fi
  sleep 0.1
done

if [ "$ANSWERED" -ne 1 ]; then
  cat "$DIR/sshd.log" >&2
  cleanup_pid=$(cat "$PIDFILE" 2>/dev/null || true)
  if [ -n "$cleanup_pid" ]; then
    kill "$cleanup_pid" 2>/dev/null || true
  fi
  exit 1
fi

printf '%s\n' "$PORT" > "$DIR/port"
printf '%s\n' "$ENTRY"
