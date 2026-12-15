#!/bin/bash
# Lippensynchrone Fassung eines Videos: Standbild + fertige Sprachaufnahme gehen an
# ein Avatar-Modell (HeyGen Avatar 6 über OpenRouter), das Ergebnis wird auf die
# Vorgaben der App gebracht (H.264, 1920x1080, 25 fps, AAC, faststart).
#
# NICHT bis zum Ende erprobt: Am 15.12.2026 lehnte OpenRouter schon den 4-Sekunden-Test
# mit "Insufficient credits" ab (Kontoguthaben rund 2,50 USD). Kosten laut Preisliste:
# heygen/heygen-avatar-6-turbo 0,05 USD je Sekunde, heygen/heygen-avatar-6 0,10 USD je Sekunde.
#
# Aufruf (Schlüssel vorher laden: set -a; . ./.env.local; set +a):
#   avatar-rendern.sh <ziel.mp4> <standbild-1080.jpg> <stimme.wav> <arbeitsordner> [modell]
set -euo pipefail
ZIEL="$1"; BILD="$2"; STIMME="$3"; WORK="$4"; MODELL="${5:-heygen/heygen-avatar-6-turbo}"
FF=/opt/homebrew/bin/ffmpeg
HIER="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$WORK"
NAME="$(basename "${ZIEL%.mp4}")"

# 0,5 s Vorlauf und 1,0 s Nachlauf, damit die Person nicht mitten im Wort startet oder endet
$FF -v error -y -i "$STIMME" -af "adelay=500:all=1,apad=pad_dur=1.0" -ar 44100 -ac 1 -b:a 160k "$WORK/$NAME-avatar.mp3"

cat > "$WORK/$NAME-avatar.json" <<JSON
{
  "model": "$MODELL",
  "prompt": "The person speaks calmly and naturally straight to the camera. Natural blinking, subtle head movement, static camera, unchanged background.",
  "resolution": "1080p",
  "aspect_ratio": "16:9",
  "input_references": [
    { "type": "image_url", "image_url": { "url": "@datei:$BILD" } },
    { "type": "audio_url", "audio_url": { "url": "@datei:$WORK/$NAME-avatar.mp3" } }
  ]
}
JSON
node "$HIER/or.mjs" video --body-file "$WORK/$NAME-avatar.json" --out "$WORK/$NAME-avatar-roh.mp4"

# Bild vom Modell, Ton aus der eigenen Sprachaufnahme (gleiche Lautheit wie die übrigen Medien)
$FF -v error -y -i "$WORK/$NAME-avatar-roh.mp4" -i "$WORK/$NAME-avatar.mp3" -map 0:v -map 1:a \
  -vf "scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=25,format=yuv420p" \
  -c:v libx264 -preset slow -crf 18 -profile:v high -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest -movflags +faststart "$ZIEL"
$FF -v error -y -i "$ZIEL" -frames:v 1 -q:v 2 "${ZIEL%.mp4}.jpg"
echo "$ZIEL fertig. Vor der Freigabe Einzelbilder ansehen und den Ton per Sprache-zu-Text gegenprüfen."
