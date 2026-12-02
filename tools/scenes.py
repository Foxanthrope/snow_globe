# The front scenes of Snow Globe, drawn pixel by pixel. Run it to write src/scenes.ts.
import random
W,H=72,16
PAL={'a':'#020818','b':'#05103A','c':'#0A1C50','y':'#7F8FC8','m':'#F2EAC4',
 'g':'#8F9DC2','G':'#6F7DA4','h':'#7A4422','H':'#4E2A14','r':'#9A2E24','R':'#6E1E18',
 'Y':'#FFC94A','t':'#1F7040','T':'#124A2A','k':'#4A2E14','C':'#5C5E6E','S':'#80869A',
 'W':'#C2B9A2','1':'#FF4A3A','2':'#4AB8FF','3':'#FFD23A','X':'#FFE680','n':'#EEF4FF','o':'#FF8A2A',
 'p':'#C0303A','q':'#2E6ED0','s':'#FFFFFF','w':'#FFFFFF','v':'#B4C4E6'}
def sky(seed):
  random.seed(seed)
  g=[[('a' if y<5 else 'b' if y<10 else 'c') for x in range(W)] for y in range(H)]
  for _ in range(14):
    x,y=random.randrange(W),random.randrange(9); g[y][x]='y'
  return g
def put(g,x,y,c):
  if 0<=x<W and 0<=y<H: g[y][x]=c
def ground(g,top=13):
  for y in range(top,H):
    for x in range(W): g[y][x]='g'
  random.seed(3)
  for _ in range(18): put(g,random.randrange(W),random.randrange(top+1,H),'G')
def pine(g,cx,base,h,dark=False):
  # tiers of three rows, each a little wider than the one above
  ws=[]
  k=0
  while len(ws)<h:
    ws+= [k,k+1,k+2]; k+=1
  ws=ws[:h]
  for i,half in enumerate(ws):
    y=base-h+i
    for x in range(cx-half,cx+half+1):
      put(g,x,y,'T' if (dark or x>cx) else 't')
  put(g,cx,base,'k')
def moon(g,x0,y0):
  for dy,row in enumerate([".##.","##..","##..",".##."]):
    for dx,c in enumerate(row):
      if c=='#': put(g,x0+dx,y0+dy,'m')
def chalet():
  g=sky(1); ground(g)
  # moon
  for dx,dy in [(0,0),(1,0),(-1,1),(0,1),(1,1),(2,1),(0,2),(1,2)]:
    pass
  moon(g,58,1)
  # chalet body x 28..44, walls y 8..12
  for y in range(8,13):
    for x in range(29,44): put(g,x,y,'h' if (y%2==0) else 'H')
  # roof: big triangle apex at (36,2)
  for i,y in enumerate(range(2,9)):
    for x in range(36-i*2-1,36+i*2+2):
      put(g,x,y,'r' if x<=36 else 'R')
  # chimney
  for y in range(2,5):
    put(g,41,y,'C'); put(g,42,y,'C')
  # windows lit
  for x0 in (31,40):
    for y in (9,10):
      put(g,x0,y,'Y'); put(g,x0+1,y,'Y')
  # door
  for y in (10,11,12): put(g,36,y,'k'); put(g,37,y,'k')
  put(g,36,8,'Y'); put(g,37,8,'Y')  # attic window
  # pines
  pine(g,8,12,9); pine(g,15,12,6,True); pine(g,53,12,7,True); pine(g,66,12,10)
  return g
def tree():
  g=sky(2); ground(g)
  cx=36
  # star
  for (x,y) in [(cx,0),(cx-1,1),(cx,1),(cx+1,1),(cx,2)]: put(g,x,y,'X')
  for i in range(10):
    y=3+i
    half=1+i//2*2//2+ (i//2) if True else 0
    half=[1,2,2,3,4,4,5,6,6,7][i]
    for x in range(cx-half,cx+half+1): put(g,x,y,'t' if x<=cx else 'T')
  # lights: diagonal garlands
  lights=[(cx-1,4),(cx+1,5),(cx-2,6),(cx+2,7),(cx-3,7),(cx+3,9),(cx-1,9),(cx-4,10),(cx+5,11),(cx+1,11),(cx-6,12),(cx+4,12),(cx-2,12),(cx,7)]
  for k,(x,y) in enumerate(lights): put(g,x,y,'123'[k%3])
  put(g,cx,13,'k')
  # presents
  for x in range(cx-6,cx-3):
    for y in (12,):pass
  for (x,y,c) in [(cx-5,12,'p'),(cx-4,12,'p'),(cx-5,11,'p'),(cx-4,11,'X'),
                  (cx+6,12,'q'),(cx+7,12,'q'),(cx+6,11,'q'),(cx+7,11,'q'),(cx+7,10,'X')]: put(g,x,y,c)
  # snowman right
  sx=60
  for dy,row in enumerate(["..kkk..","..kkk..",".kkkkk.","..nnn..","..nkn..","..nnno.","..nnn..",".nnnnn.","nnnnnnn","nnnnnnn",".nnnnn."]):
    for dx,c in enumerate(row):
      if c!='.': put(g,sx-3+dx,2+dy,c)
  put(g,sx,10,'k'); put(g,sx,8,'k')
  pine(g,10,12,8); pine(g,17,12,5,True)
  return g
def house(g,x0,w,top,wall='W',roof='r'):
  h=12-top
  for y in range(top+2,13):
    for x in range(x0,x0+w): put(g,x,y,wall)
  for i in range(3):
    for x in range(x0-1+i,x0+w+1-i): put(g,x,top+2-i,roof if x<x0+w//2 else 'R')
  # windows
  for x in range(x0+1,x0+w-1,3):
    for y in range(top+3,12,3): put(g,x,y,'Y')
def village():
  g=sky(4); ground(g)
  house(g,2,7,6,'S'); house(g,11,6,8,'W'); house(g,46,7,7,'S'); house(g,56,6,5,'W'); house(g,64,7,8,'S')
  # church at 26..38
  for y in range(6,13):
    for x in range(24,36): put(g,x,y,'W')
  for i in range(3):
    for x in range(23+i,37-i): put(g,x,6-i,'r' if x<30 else 'R')
  # steeple
  for y in range(3,13):
    for x in range(37,41): put(g,x,y,'S')
  for x in range(37,41): put(g,x,2,'R')
  put(g,38,1,'R'); put(g,39,1,'R'); put(g,38,0,'X')
  for (x,y) in [(38,5),(39,5),(38,6),(39,6)]: put(g,x,y,'Y')
  for (x,y) in [(26,8),(26,9),(29,8),(29,9),(32,8),(32,9)]: put(g,x,y,'Y')
  for y in (10,11,12): put(g,30,y,'k'); put(g,31,y,'k')
  pine(g,20,12,6,True); pine(g,43,12,5)
  # lamp post
  for y in range(8,13): put(g,54,y,'C')
  put(g,54,7,'Y')
  return g
def forest():
  g=sky(5); ground(g)
  random.seed(9)
  spots=[(3,7,1),(9,11,0),(16,8,1),(22,13,0),(29,9,1),(36,12,0),(44,10,1),(50,14,0),(57,9,1),(63,11,0),(69,8,1)]
  for cx,h,d in spots: pine(g,cx,12,h,bool(d))
  # cabin with a warm window in the trees
  for y in range(9,13):
    for x in range(31,38): put(g,x,y,'h' if y%2 else 'H')
  for i in range(3):
    for x in range(30+i,39-i): put(g,x,8-i,'r' if x<34 else 'R')
  put(g,33,10,'Y'); put(g,34,10,'Y')
  # deer? fox tracks: skip. moon
  moon(g,24,1)
  return g
S={'chalet':chalet(),'tree':tree(),'village':village(),'forest':forest()}


def export(path):
  """Writes src/scenes.ts from the scenes above."""
  out = ["// The four front scenes, 72 x 16 pixels, one character per pixel (generated from tools/scenes.py: edit there).",
         "// Sky characters (a, b, c, y, m) let the snow through; every other character is solid: snow lands on it.", "",
         "export const SCENE_IDS = [\"chalet\", \"tree\", \"village\", \"forest\"] as const;",
         "export type SceneId = (typeof SCENE_IDS)[number];", "",
         "/** Colours of the front's characters (s: settled snow, w and v: falling flakes, near and far). */",
         "export const FRONT_COLORS: Record<string, string> = {"]
  for k, v in PAL.items():
    out.append(f'  "{k}": "{v}",')
  out += ["};", 'export const SKY = "abcym";', "", "export const SCENES: Record<SceneId, string[]> = {"]
  for n, g in S.items():
    out.append(f"  {n}: [")
    for row in g:
      out.append(f'    "{"".join(row)}",')
    out.append("  ],")
  out.append("};")
  open(path, "w").write("\n".join(out) + "\n")


if __name__ == "__main__":
  # python3 tools/scenes.py: writes src/scenes.ts (tools/preview.py draws the scenes in preview.png)
  import os
  export(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "scenes.ts"))
  print("wrote src/scenes.ts")
