#!/bin/sh
printf '%s\n' "$*" >> /home/agent/test-agent.log

has_continue=0
for argument in "$@"; do
  if [ "$argument" = "--continue" ]; then
    has_continue=1
  fi
done

if [ "$has_continue" = "1" ] && [ ! -f /home/agent/test-agent.conversation ]; then
  exit 1
fi

: > /home/agent/test-agent.conversation
while IFS= read -r line; do
  :
done
