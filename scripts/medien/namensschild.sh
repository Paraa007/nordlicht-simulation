#!/bin/bash
# Rendert ein Namensschild als durchsichtiges PNG (1920x1080) mit dem lokalen Chrome.
# Aufruf:  namensschild.sh <ausgabe.png> "<Name>" "<Funktion>" <arbeitsordner>
set -euo pipefail
AUS="$1"; NAME="$2"; ROLLE="$3"; WORK="$4"
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
mkdir -p "$WORK/chrome-profil"
HTML="$WORK/schild.html"
cat > "$HTML" <<HTML
<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1920px;height:1080px;background:transparent;overflow:hidden}
.schild{position:absolute;left:56px;top:50px;height:104px;display:flex;align-items:center;
  padding:0 34px 0 118px;border-radius:20px;background:rgba(9,17,30,.74);
  border:1.5px solid rgba(255,255,255,.16);box-shadow:0 10px 34px rgba(0,0,0,.35);
  font-family:"Avenir Next","Helvetica Neue",Helvetica,Arial,sans-serif;color:#fff}
.fach{position:absolute;left:18px;top:18px;width:84px;height:68px;border-radius:13px;
  background:rgba(125,240,181,.10);border:1.5px solid rgba(125,240,181,.38)}
.name{font-size:40px;font-weight:600;letter-spacing:.2px;line-height:46px;white-space:nowrap}
.rolle{font-size:27px;font-weight:500;color:rgba(255,255,255,.80);line-height:34px;white-space:nowrap}
</style></head><body><div class="schild"><div class="fach"></div><div><div class="name">$NAME</div><div class="rolle">$ROLLE</div></div></div></body></html>
HTML
"$CH" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$WORK/chrome-profil" \
  --window-size=1920,1080 --default-background-color=00000000 --screenshot="$AUS" "file://$HTML" >/dev/null 2>&1
echo "$AUS"
