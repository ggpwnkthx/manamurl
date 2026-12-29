#!/bin/sh
while read -r line; do
  case "$line" in
    ID=ubuntu)
      exit 0
      ;;
  esac
done < /etc/os-release

printf 'manamurl-cause: system_not_ubuntu\n' >&2
exit 1
