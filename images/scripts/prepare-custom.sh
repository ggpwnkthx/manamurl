#!/bin/sh
set -eu

if [ ! -e /lib64/ld-linux-x86-64.so.2 ] && [ ! -e /lib/ld-linux-aarch64.so.1 ] && [ ! -e /usr/lib/ld-linux-aarch64.so.1 ]; then
  echo "manamurl-cause: programs_absent glibc"
  exit 1
fi

certificate_files=""
for candidate in /opt/manamurl-build/certificates/*.crt; do
  if [ -f "$candidate" ]; then
    certificate_files="$candidate"
  fi
done

if [ -n "$certificate_files" ]; then
  if command -v update-ca-certificates >/dev/null 2>&1; then
    cp /opt/manamurl-build/certificates/*.crt /usr/local/share/ca-certificates/
    update-ca-certificates
  elif command -v update-ca-trust >/dev/null 2>&1; then
    cp /opt/manamurl-build/certificates/*.crt /etc/pki/ca-trust/source/anchors/
    update-ca-trust
  else
    echo "manamurl-cause: programs_absent update-ca-certificates or update-ca-trust"
    exit 1
  fi
fi

if ! command -v git >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1; then
    apt-get update --error-on=any
    apt-get install --yes --no-install-recommends git
  elif command -v dnf >/dev/null 2>&1; then
    dnf install --assumeyes git
  fi
  if ! command -v git >/dev/null 2>&1; then
    echo "manamurl-cause: programs_absent git, apt-get or dnf"
    exit 1
  fi
fi

mkdir -p /usr/libexec/docker/cli-plugins
ln -sf /opt/manamurl/bin/docker-compose /usr/libexec/docker/cli-plugins/docker-compose
