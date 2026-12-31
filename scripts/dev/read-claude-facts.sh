#!/bin/sh
set -eu

if [ "${MANAMURL_ALLOW_PUBLIC:-}" != "1" ]; then
  printf '%s\n' 'Set MANAMURL_ALLOW_PUBLIC=1 to contact registry.npmjs.org.' >&2
  exit 1
fi

version="${1:?usage: sh scripts/dev/read-claude-facts.sh <version>}"

podman run --rm -i docker.io/library/node:22-bookworm sh -s "$version" <<'CLAUDE'
set -eu
npm i -g --silent "@anthropic-ai/claude-code@$1"
claude --version
claude --help
claude auth --help
claude auth login --help
CLAUDE
