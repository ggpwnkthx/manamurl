#!/bin/sh
set -eu

if [ "$#" -ne 1 ]; then
  echo "usage: sh nested-rootfs.sh <directory>" >&2
  exit 2
fi

target=$1
rm -rf "$target"
mkdir -p "$target/bin" "$target/lib" "$target/lib64" "$target/tmp" "$target/root" "$target/etc"

copy_libraries() {
  binary=$1
  ldd "$binary" 2>/dev/null | while IFS= read -r line; do
    for word in $line; do
      case "$word" in
        /*)
          dest="$target$word"
          mkdir -p "$(dirname "$dest")"
          cp -L "$word" "$dest"
          ;;
      esac
    done
  done
}

for program in sh id cat touch sleep stat; do
  path=$(command -v "$program" 2>/dev/null || true)
  if [ -z "$path" ]; then
    for candidate in "/bin/$program" "/usr/bin/$program"; do
      if [ -x "$candidate" ]; then
        path=$candidate
        break
      fi
    done
  fi
  if [ -z "$path" ] || [ ! -e "$path" ]; then
    echo "nested-rootfs.sh: program not found: $program" >&2
    exit 1
  fi
  cp -L "$path" "$target/bin/$program"
  chmod 0755 "$target/bin/$program"
  copy_libraries "$path"
done
