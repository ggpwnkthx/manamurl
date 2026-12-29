#!/bin/sh
set -eu

apt-get update --error-on=any
apt-get install --yes --no-install-recommends "$@"
rm -rf /var/lib/apt/lists/*
