#!/bin/sh
set -eu

passwd_name=$(getent passwd 59000 | cut -d: -f1)
if [ -n "$passwd_name" ] && [ "$passwd_name" != "agent" ]; then
  exit 1
fi
group_name=$(getent group 59000 | cut -d: -f1)
if [ -n "$group_name" ] && [ "$group_name" != "agent" ]; then
  exit 1
fi

if [ -e /bin/bash ]; then
  shell=/bin/bash
else
  shell=/bin/sh
fi

if [ -z "$passwd_name" ]; then
  groupadd --gid 59000 agent
  useradd --uid 59000 --gid 59000 --create-home --home-dir /home/agent --shell "$shell" agent
fi

mkdir -p /workspace
chown 59000:59000 /workspace
