#!/bin/bash
# Bringt eine Tondatei mit fester Verstärkung auf eine Ziel-Lautheit (kein Pumpen)
# und fängt Spitzen mit einem Begrenzer ab.
# Aufruf:  pegel.sh <eingang> <ausgang.wav> [ziel-LUFS, Standard -16]
set -euo pipefail
EIN="$1"; AUS="$2"; ZIEL="${3:--16}"
FF=/opt/homebrew/bin/ffmpeg
IST=$($FF -hide_banner -nostats -i "$EIN" -af ebur128 -f null - 2>&1 | awk '/Integrated loudness:/{f=1} f && /I:/{print $2; exit}')
GAIN=$(python3 -c "print(round($ZIEL - ($IST), 2))")
$FF -v error -y -i "$EIN" -af "volume=${GAIN}dB,alimiter=limit=0.84:attack=3:release=60:level=disabled,aresample=44100" -ar 44100 -ac 2 "$AUS"
echo "Lautheit vorher ${IST} LUFS, Verstärkung ${GAIN} dB"
