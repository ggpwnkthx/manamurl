#!/bin/sh
set -eu

bin=/opt/manamurl/bin
lib=/opt/manamurl/lib
libexec=/opt/manamurl/libexec

mkdir -p "$bin" "$lib" "$libexec"

cp -L /opt/manamurl/node/bin/node "$bin/node"
cp -L /usr/bin/tini "$bin/tini"
cp -L /opt/manamurl-clients/usr/bin/docker "$bin/docker"
cp -L /opt/manamurl-clients/usr/libexec/docker/cli-plugins/docker-compose "$libexec/docker-compose"
cp -L /usr/bin/podman-remote "$libexec/podman"

case "$(uname -m)" in
  aarch64 | arm64)
    loader=ld-linux-aarch64.so.1
    ;;
  *)
    loader=ld-linux-x86-64.so.2
    ;;
esac

for program in "$bin/node" "$bin/tini" "$bin/docker" "$libexec/docker-compose" "$libexec/podman"; do
  libraries=$(ldd "$program")
  if printf '%s\n' "$libraries" | grep -q 'not found'; then
    exit 1
  fi
  printf '%s\n' "$libraries" | while IFS= read -r line; do
    line=${line#"${line%%[![:space:]]*}"}
    case "$line" in
      *"=>"*)
        path=${line#*=> }
        path=${path%% *}
        ;;
      /*)
        path=${line%% *}
        ;;
      *)
        continue
        ;;
    esac
    case "$path" in
      /*)
        cp -L "$path" "$lib/$(basename "$path")"
        ;;
      *)
        continue
        ;;
    esac
  done
done

if [ ! -e "$lib/$loader" ] || [ ! -e "$lib/libc.so.6" ]; then
  exit 1
fi

patchelf --set-rpath "$lib" "$bin/node"
patchelf --set-interpreter "$lib/$loader" "$bin/node"
patchelf --set-rpath "$lib" "$bin/tini"
patchelf --set-interpreter "$lib/$loader" "$bin/tini"
patchelf --set-rpath "$lib" "$bin/docker"
patchelf --set-interpreter "$lib/$loader" "$bin/docker"

for name in docker-compose podman; do
  printf '#!/bin/sh\nexec %s/%s --library-path %s %s/%s "$@"\n' \
    "$lib" "$loader" "$lib" "$libexec" "$name" > "$bin/$name"
  chmod 755 "$bin/$name"
done

ln -s ../bun/bin/bun "$bin/bun"
ln -s ../npm/bin/npm-cli.js "$bin/npm"
ln -s ../npm/bin/npx-cli.js "$bin/npx"
rm -f /opt/manamurl/node/bin/node
