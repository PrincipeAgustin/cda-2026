"""Pone entre comillas los decimales con coma dentro de $…$ para que Typst no agregue un espacio.

    python comas.py secciones/*.typ
"""
import re,sys
def fix(s):
    out=[];i=0
    parts=re.split(r'(\$[^$]*\$)',s)
    for k,p in enumerate(parts):
        if k%2==1:
            p=re.sub(r'(?<!")(\d+),(\d+)(?!")', r'"\1,\2"', p)
        out.append(p)
    return ''.join(out)
for f in sys.argv[1:]:
    s=open(f).read(); t=fix(s)
    if s!=t: open(f,'w').write(t); print('ajustado',f)
