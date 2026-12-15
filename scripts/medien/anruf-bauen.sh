#!/bin/bash
# Baut den Anruf des CFO (R4) und das schleifbare Klingeln.
#
# Aufruf:  anruf-bauen.sh <stimme.wav> <arbeitsordner> <zielordner>
#   stimme.wav     trockene Sprachaufnahme des Skripts (Sprachausgabe)
#   arbeitsordner  Zwischenstände; erwartet dort den Ordner "murmel" mit einigen
#                  beliebigen Sprachaufnahmen (werden rückwärts gespielt und verhallt,
#                  also unverständlich) für Stimmengewirr und ferne Durchsage
#   zielordner     erhält r4-anruf-cfo.mp3 und r4-klingeln.mp3
set -euo pipefail

STIMME="$1"; WORK="$2"; ZIEL="$3"
FF=/opt/homebrew/bin/ffmpeg
HIER="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$WORK" "$ZIEL"

python3 "$HIER/telefon-ton.py" "$WORK"

# --- Klingeln: kleiner Lautsprecher eines Tischtelefons im Raum -------------
RAUM="highpass=f=300,lowpass=f=4200,aecho=0.9:0.88:29|61|103|167|241:0.30|0.22|0.16|0.11|0.07"
# leiser Raumton unter allem, damit zwischen den Rufen keine digitale Stille steht
$FF -v error -y -f lavfi -i "anoisesrc=color=pink:amplitude=0.02:seed=7:duration=45" -af "highpass=f=120,lowpass=f=2500,volume=-8dB" -ar 44100 -ac 1 "$WORK/raumton.wav"
$FF -v error -y -i "$WORK/klingeln-roh.wav" -i "$WORK/raumton.wav" -filter_complex "[0:a]$RAUM,volume=-7dB[k];[1:a]atrim=duration=7.0[t];[k][t]amix=inputs=2:normalize=0" -ar 44100 -ac 2 "$WORK/klingeln.wav"
# exakt 7,0 s, Anfang und Ende in Stille -> sauber schleifbar
$FF -v error -y -i "$WORK/klingeln.wav" -t 7.0 -ar 44100 -ac 2 -c:a libmp3lame -b:a 192k "$ZIEL/r4-klingeln.mp3"

# --- Stimme: Pausen an den Rändern kappen, dezent metallisch färben ---------
# Kammfilter mit sehr kurzen Verzögerungen plus ein Hauch Flanger: klingt leicht
# nach Blech, bleibt aber gut verständlich.
METALL="aecho=1.0:0.92:3.1|5.7:0.26|0.16,flanger=delay=1.5:depth=1.2:regen=18:width=22:speed=0.35"
$FF -v error -y -i "$STIMME" -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=8:release=120:makeup=3,$METALL" -ar 44100 -ac 1 "$WORK/stimme-metall.wav"
DAUER=$(/opt/homebrew/bin/ffprobe -v error -show_entries format=duration -of csv=p=0 "$WORK/stimme-metall.wav")

# --- Flughafen: Hallenrauschen, Stimmengewirr, ferne Durchsage --------------
HALL="aecho=0.8:0.75:83|147|229|367|521:0.45|0.38|0.3|0.22|0.15"
MURMEL=( "$WORK"/murmel/* )
EIN=(); GRAPH=""; N=0
for f in "${MURMEL[@]}"; do
  EIN+=( -stream_loop 3 -i "$f" )
  VERS=$(( N * 3 + 1 ))
  GRAPH+="[$N:a]aresample=44100,pan=mono|c0=c0,areverse,atrim=start=$VERS,asetpts=PTS-STARTPTS,lowpass=f=1500,highpass=f=180,volume=0.5[m$N];"
  N=$(( N + 1 ))
done
MIX=""; for i in $(seq 0 $(( N - 1 ))); do MIX+="[m$i]"; done
$FF -v error -y "${EIN[@]}" -filter_complex "${GRAPH}${MIX}amix=inputs=$N:normalize=0,$HALL,atrim=duration=40,loudnorm=I=-30:TP=-6" -ar 44100 -ac 1 "$WORK/gewirr.wav"

# Durchsage: Gong, danach eine rückwärts gespielte, stark verhallte Stimme
ERSTE="${MURMEL[0]}"
$FF -v error -y -i "$WORK/gong.wav" -i "$ERSTE" -filter_complex \
  "[1:a]aresample=44100,pan=mono|c0=c0,atrim=start=2:duration=5.5,areverse,highpass=f=450,lowpass=f=2400,volume=1.4,adelay=2600[s];[0:a]volume=0.8[g];[g][s]amix=inputs=2:normalize=0,aecho=0.8:0.85:120|260|410|640|900:0.6|0.5|0.42|0.33|0.25,lowpass=f=2600" \
  -ar 44100 -ac 1 "$WORK/durchsage.wav"

$FF -v error -y -i "$WORK/halle.wav" -i "$WORK/gewirr.wav" -i "$WORK/durchsage.wav" -i "$WORK/durchsage.wav" -filter_complex \
  "[0:a]volume=-9dB[h];[1:a]volume=0dB[g];[2:a]volume=-14dB,adelay=5200[d1];[3:a]asetrate=44100*0.94,aresample=44100,volume=-17dB,adelay=17800[d2];[h][g][d1][d2]amix=inputs=4:normalize=0,atrim=duration=40" \
  -ar 44100 -ac 1 "$WORK/flughafen.wav"

# --- Telefonstrecke: Stimme und Flughafen gemeinsam durch die Leitung -------
VOR=0.75      # Leitung offen, bevor Henrik spricht
NACH=0.55     # Nachlauf bis zum Auflegen
LEITUNG=$(python3 -c "print(round($VOR + $DAUER + $NACH, 3))")
TEL="highpass=f=330,lowpass=f=3300,acompressor=threshold=-18dB:ratio=2.5:attack=5:release=80:makeup=2"
$FF -v error -y -i "$WORK/stimme-metall.wav" -i "$WORK/flughafen.wav" -filter_complex \
  "[0:a]adelay=$(python3 -c "print(int($VOR*1000))"),volume=0dB[v];[1:a]atrim=duration=$LEITUNG,volume=${FLUGHAFEN_DB:--14}dB,afade=t=in:d=0.4[f];[v][f]amix=inputs=2:normalize=0,atrim=duration=$LEITUNG,$TEL,afade=t=out:st=$(python3 -c "print($LEITUNG-0.03)"):d=0.03" \
  -ar 44100 -ac 1 "$WORK/leitung.wav"

# --- Zusammensetzen: zwei Doppelrufe, Abheben, Gespräch, Auflegen ----------
RUFEN=5.05
T_AB=$RUFEN
T_LTG=$(python3 -c "print(round($RUFEN + 0.42, 3))")
T_AUF=$(python3 -c "print(round($RUFEN + 0.42 + $LEITUNG, 3))")
ms() { python3 -c "print(int(round($1*1000)))"; }
$FF -v error -y -i "$WORK/klingeln.wav" -i "$WORK/abheben.wav" -i "$WORK/leitung.wav" -i "$WORK/auflegen.wav" -i "$WORK/raumton.wav" -filter_complex \
  "[0:a]atrim=duration=$RUFEN,afade=t=out:st=$(python3 -c "print($RUFEN-0.05)"):d=0.05,pan=mono|c0=c0[r];
   [1:a]$RAUM,volume=-8dB,adelay=$(ms $T_AB)[a];
   [2:a]adelay=$(ms $T_LTG)[l];
   [3:a]highpass=f=300,lowpass=f=3500,volume=-9dB,adelay=$(ms $T_AUF)[e];
   [4:a]atrim=duration=$(python3 -c "print(round($T_AUF + 2.75, 2))")[t];
   [r][a][l][e][t]amix=inputs=5:normalize=0,pan=stereo|c0=c0|c1=c0" \
  -ar 44100 "$WORK/anruf-roh.wav"
"$HIER/pegel.sh" "$WORK/anruf-roh.wav" "$WORK/anruf-master.wav" -16
$FF -v error -y -i "$WORK/anruf-master.wav" -c:a libmp3lame -b:a 192k "$ZIEL/r4-anruf-cfo.mp3"

echo "Stimme ${DAUER}s, Leitung ${LEITUNG}s, Gespräch ab ${T_LTG}s, Auflegen bei ${T_AUF}s"
