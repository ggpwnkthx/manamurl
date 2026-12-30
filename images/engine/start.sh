#!/bin/sh
set -eu
mkdir -p /storage/home /storage/tmp /run/engine
export HOME=/storage/home
export TMPDIR=/storage/tmp
export XDG_RUNTIME_DIR=/run/engine
exec podman system service --time=0 tcp://127.0.0.1:2375
