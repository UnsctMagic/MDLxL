# python draw.py out.png "title" rowlabel=a.json rowlabel=b.json ...   front+side view per row
import sys,json
from PIL import Image,ImageDraw
out,title,*rows=sys.argv[1:];S=190
data=[(r.split('=',1)[0],json.load(open(r.split('=',1)[1]))) for r in rows]
pts=[p for _,d in data for f in d for t in f['tris'] for p in t[1:]]
lo=[min(p[k] for p in pts) for k in range(3)];hi=[max(p[k] for p in pts) for k in range(3)]
size=max(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])*1.04;n=max(len(d) for _,d in data)
views=[('side',0,1,-1),('front',1,0,1)]
im=Image.new('RGB',(n*S+90,len(data)*2*S+24),'white');dr=ImageDraw.Draw(im);dr.text((4,6),title,fill='black');y=24
import math
for lab,d in data:
  for vn,h,dep,sg in views:
    ch=(lo[h]+hi[h])/2;P=lambda p,x0,y0:(x0+S/2+(p[h]-ch)/size*S,y0+S-6-(p[2]-lo[2])/size*(S-10))
    dr.text((4,y+6),lab+'\n'+vn,fill='black')
    for k,f in enumerate(d):
      x0=90+k*S;tile=Image.new('RGB',(S,S),(238,238,238));td=ImageDraw.Draw(tile)
      for t in sorted(f['tris'],key=lambda t:sg*(t[1][dep]+t[2][dep]+t[3][dep])):
        a,b,c=t[1:];u=[b[i]-a[i] for i in range(3)];v=[c[i]-a[i] for i in range(3)];nn=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];L=math.sqrt(sum(x*x for x in nn)) or 1
        s=.55+.45*abs(nn[dep]*.7+nn[2]*.5)/L;col=[(150,150,150),(40,90,230),(225,50,40)][t[0]]
        td.polygon([P(p,0,0) for p in t[1:]],fill=tuple(min(255,int(c*s*1.15)) for c in col))
      tr=[P(g['ball'],0,0) for g in d[:k+1]]
      if len(tr)>1: td.line(tr,fill=(255,140,0),width=1)
      td.text((3,2),str(f['t']),fill='black');im.paste(tile,(x0,y))
    y+=S
im.save(out)
