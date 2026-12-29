#!/bin/sh
set -eu

directory=$(mktemp -d)
cd "$directory"
apt-get update --error-on=any
apt-get download docker.io docker-compose-v2
mkdir -p /opt/manamurl-clients
for package in ./*.deb; do
  dpkg-deb --extract "$package" /opt/manamurl-clients
done
rm -rf "$directory"
