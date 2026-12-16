#!/usr/bin/env bash
# Render a composition then normalize loudness for TikTok/Reels/Shorts (-14 LUFS)
set -euo pipefail
ID=${1:-QuizEVC1}; OUT=${2:-out/$ID.mp4}
B=$(ls -d /opt/pw-browsers/chromium_headless_shell-*/*/ 2>/dev/null | head -1)chrome-headless-shell
npx remotion render "$ID" out/raw.mp4 --crf=18 ${B:+--browser-executable=$B}
ffmpeg -y -loglevel error -i out/raw.mp4 -c:v copy -af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:a aac -b:a 192k -ar 44100 "$OUT"
rm out/raw.mp4 && echo "$OUT"
