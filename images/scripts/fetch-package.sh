#!/bin/sh
set -eu

name=$1
version=$2
integrity=$3
directory=$4

last_part=${name##*/}
url="${REGISTRY}/${name}/-/${last_part}-${version}.tgz"
file=$(mktemp)

if ! status=$(curl --silent --show-error --output "$file" --write-out '%{http_code}' "$url"); then
  rm -f "$file"
  exit 1
fi

case "$status" in
  200)
    ;;
  401|403)
    rm -f "$file"
    printf 'manamurl-cause: registry_sign_in\n' >&2
    exit 1
    ;;
  404)
    rm -f "$file"
    printf 'manamurl-cause: not_found\n' >&2
    exit 1
    ;;
  *)
    rm -f "$file"
    printf 'fetch-package: status %s\n' "$status" >&2
    exit 1
    ;;
esac

actual="sha512-$(openssl dgst -sha512 -binary "$file" | openssl base64 -A)"
if [ "$actual" != "$integrity" ]; then
  rm -f "$file"
  printf 'manamurl-cause: hash_not_correct\n' >&2
  exit 1
fi

mkdir -p "$directory"
tar -xzf "$file" -C "$directory" --strip-components=1
rm -f "$file"
