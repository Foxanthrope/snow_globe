import sys; import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenes import S,PAL
from PIL import Image
names=list(S); sc=8
im=Image.new('RGB',(72*sc,(16*sc+8)*len(names)),(40,40,40))
for k,n in enumerate(names):
  g=S[n]
  for y,row in enumerate(g):
    for x,c in enumerate(row):
      col=tuple(int(PAL[c][i:i+2],16) for i in (1,3,5))
      for dy in range(sc-1):
        for dx in range(sc-1): im.putpixel((x*sc+dx,k*(16*sc+8)+y*sc+dy),col)
im.save('preview.png')
