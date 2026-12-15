#!/bin/bash
# Baut die ruhige Fassung eines Videos OHNE Lippenbewegung: kurze, leicht bewegte
# Einstellungen der Person (vor und zurück gespielt, damit sie nahtlos aneinander
# passen), Namensschild mit Pegelanzeige und die Sprachaufnahme darüber.
#
# Aufruf:
#   video-ruhig.sh <ziel.mp4> <namensschild.png> <stimme.wav> <standbild.jpg> <folge>
#   folge: Liste "clip.mp4:letztes_bild", durch Komma getrennt. Jeder Eintrag läuft
#          vorwärts und wieder zurück. Beispiel: "a.mp4:72,b.mp4:72,a.mp4:72"
# Schreibt daneben <ziel>.jpg als Standbild (1920x1080) aus Standbild + Namensschild.
set -euo pipefail
ZIEL="$1"; SCHILD="$2"; STIMME="$3"; BILD="$4"; FOLGE="$5"
FF=/opt/homebrew/bin/ffmpeg
VOR=0.5; NACH=1.0
DAUER=$(/opt/homebrew/bin/ffprobe -v error -show_entries format=duration -of csv=p=0 "$STIMME")
GESAMT=$(python3 -c "print(round($VOR + $DAUER + $NACH, 2))")

EIN=(); GRAPH=""; KETTE=""; I=0
IFS=',' read -ra TEILE <<< "$FOLGE"
for t in "${TEILE[@]}"; do
  CLIP="${t%%:*}"; ENDE="${t##*:}"
  EIN+=( -i "$CLIP" )
  GRAPH+="[$I:v]trim=end_frame=$ENDE,setpts=PTS-STARTPTS,split[v$I][x$I];[x$I]reverse,trim=start_frame=1:end_frame=$(( ENDE - 1 )),setpts=PTS-STARTPTS[r$I];"
  KETTE+="[v$I][r$I]"
  I=$(( I + 1 ))
done
N=$(( I * 2 ))
A=$I; S=$(( I + 1 ))
GRAPH+="${KETTE}concat=n=$N:v=1:a=0,setpts=N/16/TB,fps=16,minterpolate=fps=25:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,"
GRAPH+="trim=duration=$GESAMT,setpts=PTS-STARTPTS,scale=1920:1080:flags=lanczos,unsharp=5:5:0.5:5:5:0.0[bild];"
GRAPH+="[$A:a]aresample=48000,adelay=$(python3 -c "print(int($VOR*1000))"):all=1,apad=whole_dur=$GESAMT,asplit[ton][mess];"
GRAPH+="[mess]showwaves=s=76x56:mode=cline:rate=25:colors=0x7DF0B5:scale=sqrt,format=rgba,colorkey=black:0.12:0.08[welle];"
GRAPH+="[bild][$S:v]overlay=0:0[b2];[b2][welle]overlay=78:74:shortest=1,format=yuv420p[aus]"

$FF -v error -y "${EIN[@]}" -i "$STIMME" -i "$SCHILD" -filter_complex "$GRAPH" \
  -map "[aus]" -map "[ton]" -t "$GESAMT" -r 25 \
  -c:v libx264 -preset slow -crf 18 -profile:v high -pix_fmt yuv420p \
  -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart "$ZIEL"

$FF -v error -y -i "$BILD" -i "$SCHILD" -filter_complex "[0:v]scale=1920:1080:flags=lanczos[b];[b][1:v]overlay=0:0" -frames:v 1 -q:v 2 "${ZIEL%.mp4}.jpg"
echo "$ZIEL ${GESAMT}s"
