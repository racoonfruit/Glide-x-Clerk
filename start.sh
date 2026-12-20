#!/bin/sh
set -eu
# Pass only the three Glide settings to the process.
awk '/^GLIDE_(BASE_URL|CLIENT_ID|CLIENT_SECRET)=/{print}' .env | node --env-file=/dev/stdin --env-file=.env.local server.ts
