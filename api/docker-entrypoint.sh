#!/bin/sh
# Runs the API as the unprivileged "node" user.
#
# /data is normally a bind mount that Docker created owned by root, which that user could not
# write to. So the container starts as root just long enough to hand the directory over, then
# drops privileges for good. Started with an explicit --user, it skips this and runs as given.
set -e

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  chown -R node:node "$DATA_DIR"
  exec su-exec node "$@"
fi

exec "$@"
