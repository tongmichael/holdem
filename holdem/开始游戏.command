#!/bin/bash
cd /Users/tong/Desktop/holdem || exit 1
if ! lsof -nP -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then
  nohup python3 -m http.server 8090 >/tmp/holdem-8090.log 2>&1 &
  disown
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if lsof -nP -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then
      break
    fi
    sleep 0.15
  done
fi
open "http://127.0.0.1:8090/"
