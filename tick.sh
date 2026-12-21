#!/usr/bin/env bash
# tick.sh "ne yapılıyor" → durum.js'teki "simdi" satırını güncelle + masaüstü bildirimi
cd "$(dirname "$0")"
MSG="$(date +%H:%M) · $1"
python3 - "$MSG" <<'PY'
import sys,re
s=open('durum.js').read()
msg=sys.argv[1].replace('"','\\"')
if '"simdi":' in s: s=re.sub(r'"simdi": "[^"]*"', '"simdi": "%s"'%msg, s, 1)
else: s=s.replace('"faz":', '"simdi": "%s",\n  "faz":'%msg, 1)
open('durum.js','w').write(s)
PY
notify-send -a "Sınır Bölgesi" "Claude" "$1" 2>/dev/null || true
