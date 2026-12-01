#!/bin/sh
set -eu
clave=$(cat /run/secrets/redis_password)
case "$clave" in ''|*[!A-Za-z0-9_-]*) exit 1 ;; esac
test "${#clave}" -ge 32
umask 077
cat >/tmp/redis.conf <<EOF
bind 0.0.0.0
protected-mode yes
requirepass $clave
save ""
appendonly no
maxmemory 64mb
maxmemory-policy allkeys-lru
EOF
exec redis-server /tmp/redis.conf
