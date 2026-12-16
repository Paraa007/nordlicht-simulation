#!/bin/bash
# Lippensynchrone Fassung eines Videos: Standbild + fertige Sprachaufnahme gehen an
# ein Avatar-Modell (HeyGen Avatar 6 über OpenRouter). Das Ergebnis bekommt das
# Namensschild mit Pegelanzeige und wird auf die Vorgaben der App gebracht
# (H.264 High, 1920x1080, 25 fps, AAC Stereo, faststart).
#
# Erprobt am 15.12.2026. Preise: heygen/heygen-avatar-6 0,10 USD je Sekunde (1080p),
# heygen/heygen-avatar-6-turbo 0,05 USD je Sekunde. Das Modell nimmt kein Seitenverhältnis
# an (es folgt dem Bild) und kennt genau eine Zusatzoption: motion_expressiveness
# mit den Werten "default" oder "less".
#
# Guthaben: OpenRouter rechnet vor dem Start mit dem Höchstpreis eines Auftrags, nicht mit
# der wirklichen Länge. Für Avatar 6 lehnte es am 15.12.2026 bei 10,93 USD Guthaben ab
# ("maximum cost exceeds your available credits"), bei 13,82 USD lief es. Turbo lief auch
# mit 9,45 USD. Während ein Auftrag läuft, sind 6 USD gesperrt; direkt danach kann der
# nächste Auftrag ein bis zwei Minuten lang abgelehnt werden ("in-flight"). Ein
# mitgegebenes "duration" ändert daran nichts.
#
# Aufruf (Schlüssel vorher laden: set -a; . ./.env.local; set +a):
#   avatar-rendern.sh <ziel.mp4> <standbild-1080.jpg> <stimme.wav> <arbeitsordner> <namensschild.png> [modell]
# Umgebung (alles freiwillig):
#   AVATAR_PROMPT   Regieanweisung auf Englisch
#   AVATAR_AUSDRUCK less (Standard) oder default
#   AVATAR_CRF      Qualitätsstufe der Endfassung, Standard 18 (höher = kleinere Datei)
#   AVATAR_NEU=1    auch dann neu rendern, wenn das Rohvideo schon im Arbeitsordner liegt
#   AVATAR_EXTRA    zusätzliche Sekunden Stille vor dem ersten Wort, die nur das Modell bekommt
#                   (Standard 0). Das Modell öffnet den Mund oft schon vor dem ersten Laut. Mit
#                   mehr Vorlauf gibt es Bilder mit geschlossenem Mund, bei denen man einsteigen kann.
#   AVATAR_SCHNITT  so viele Sekunden werden vom Anfang des Rohvideos wieder weggeschnitten
#                   (Standard = AVATAR_EXTRA, höchstens AVATAR_EXTRA + 0.5). Lässt sich ohne
#                   neues Rendern ändern, weil nur die Nachbearbeitung wiederholt wird.
#
# Liegt <arbeitsordner>/<name>-avatar-roh.mp4 schon vor, wird NICHT neu gerendert (kostet
# sonst jedes Mal Geld), sondern nur die Nachbearbeitung wiederholt.
set -euo pipefail
ZIEL="$1"; BILD="$2"; STIMME="$3"; WORK="$4"; SCHILD="$5"; MODELL="${6:-heygen/heygen-avatar-6}"
FF=/opt/homebrew/bin/ffmpeg
FP=/opt/homebrew/bin/ffprobe
HIER="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$WORK"
NAME="$(basename "${ZIEL%.mp4}")"
ROH="$WORK/$NAME-avatar-roh.mp4"
VOR=0.5; NACH=1.0
PROMPT="${AVATAR_PROMPT:-The person speaks calmly and naturally straight to the camera. Natural blinking, subtle head movement, mouth closed when not speaking, static camera, unchanged background.}"
AUSDRUCK="${AVATAR_AUSDRUCK:-less}"
CRF="${AVATAR_CRF:-18}"
EXTRA="${AVATAR_EXTRA:-0}"
SCHNITT="${AVATAR_SCHNITT:-$EXTRA}"
DAUER=$($FP -v error -show_entries format=duration -of csv=p=0 "$STIMME")
# Vorlauf in der fertigen Datei: 0,5 s, wenn genau der Extra-Vorlauf weggeschnitten wird
VORFERTIG=$(python3 -c "print(round($VOR + $EXTRA - $SCHNITT, 3))")
GESAMT=$(python3 -c "print(round($VORFERTIG + $DAUER + $NACH, 2))")

# 0,5 s Vorlauf und 1,0 s Nachlauf, damit die Person nicht mitten im Wort startet oder endet.
# Das Modell schneidet am Ende rund 0,1 s Stille ab, deshalb gehen 0,4 s mehr Stille hinein.
$FF -v error -y -i "$STIMME" -af "adelay=$(python3 -c "print(int(($VOR+$EXTRA)*1000))"):all=1,apad=pad_dur=$(python3 -c "print($NACH + 0.4)")" \
  -ar 44100 -ac 1 -b:a 160k "$WORK/$NAME-avatar.mp3"

if [ ! -s "$ROH" ] || [ "${AVATAR_NEU:-0}" = "1" ]; then
  AVATAR_MODELL="$MODELL" AVATAR_PROMPT="$PROMPT" AVATAR_AUSDRUCK="$AUSDRUCK" \
  AVATAR_BILD="$BILD" AVATAR_TON="$WORK/$NAME-avatar.mp3" python3 - > "$WORK/$NAME-avatar.json" <<'PY'
import json, os
e = os.environ
body = {
    "model": e["AVATAR_MODELL"],
    "prompt": e["AVATAR_PROMPT"],
    "resolution": "1080p",
    "input_references": [
        {"type": "image_url", "image_url": {"url": "@datei:" + e["AVATAR_BILD"]}},
        {"type": "audio_url", "audio_url": {"url": "@datei:" + e["AVATAR_TON"]}},
    ],
    "provider": {"options": {"heygen": {"motion_expressiveness": e["AVATAR_AUSDRUCK"]}}},
}
print(json.dumps(body, indent=2))
PY
  node "$HIER/or.mjs" video --body-file "$WORK/$NAME-avatar.json" --out "$ROH.teil" --pause 15
  mv "$ROH.teil" "$ROH"
else
  echo "Rohvideo liegt schon vor, es wird nicht neu gerendert: $ROH"
fi

# Bild vom Modell, Ton aus der eigenen Sprachaufnahme auf derselben Zeitachse (das Modell
# gibt den Ton unverschoben zurück, geprüft per Kreuzkorrelation). Fehlen am Ende Bilder,
# bleibt das letzte stehen. Dazu Namensschild und Pegelanzeige wie in der ruhigen Fassung.
GRAPH="[0:v]scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=25,"
GRAPH+="trim=start=$SCHNITT,setpts=PTS-STARTPTS,"
GRAPH+="tpad=stop_mode=clone:stop_duration=2,trim=duration=$GESAMT,setpts=PTS-STARTPTS[bild];"
GRAPH+="[1:a]aresample=48000,adelay=$(python3 -c "print(int($VORFERTIG*1000))"):all=1,apad=whole_dur=$GESAMT,asplit[ton][mess];"
GRAPH+="[mess]showwaves=s=76x56:mode=cline:rate=25:colors=0x7DF0B5:scale=sqrt,format=rgba,colorkey=black:0.12:0.08[welle];"
GRAPH+="[bild][2:v]overlay=0:0[b2];[b2][welle]overlay=78:74:shortest=1,format=yuv420p[aus]"
$FF -v error -y -i "$ROH" -i "$STIMME" -i "$SCHILD" -filter_complex "$GRAPH" \
  -map "[aus]" -map "[ton]" -t "$GESAMT" -r 25 \
  -c:v libx264 -preset slow -crf "$CRF" -profile:v high -pix_fmt yuv420p \
  -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart "$ZIEL"
# Standbild: das erste Bild des Videos (Namensschild schon drin)
$FF -v error -y -i "$ZIEL" -frames:v 1 -q:v 2 "${ZIEL%.mp4}.jpg"
echo "$ZIEL ${GESAMT}s fertig. Vor der Freigabe Kontaktbögen ansehen (kontaktbogen.py) und den Ton per Sprache-zu-Text gegenprüfen."
