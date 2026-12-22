#!/bin/sh
# Assemble tout dans un seul fichier, à ouvrir par double-clic ou à intégrer sur un site.
cd "$(dirname "$0")" && python3 - <<'PY'
import re
h=open('index.html',encoding='utf-8').read()
h=h.replace('<link rel="stylesheet" href="style.css">','<style>'+open('style.css',encoding='utf-8').read()+'</style>')
h=re.sub(r'<script src="(\w+\.js)"></script>',lambda m:'<script>\n'+open(m[1],encoding='utf-8').read()+'</script>',h)
open('simulateur-alr.html','w',encoding='utf-8').write(h)
PY
