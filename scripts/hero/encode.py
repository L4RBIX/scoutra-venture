from PIL import Image
import numpy as np
from scipy import ndimage as ndi
cls=np.load('cls.npy'); m=np.load('mask.npy')
ys,xs=np.where(m); x0,x1,y0,y1=xs.min(),xs.max(),ys.min(),ys.max()
# ball circle fit from mask region lower right
bm=m.copy(); bm[:1068,:]=False; bm[:,:752]=False
by,bx=np.where(bm)
# take convex-ish: rows' extents -> circle via least squares on boundary
edge=bm&~ndi.binary_erosion(bm)
ey,ex=np.where(edge)
A=np.c_[2*ex,2*ey,np.ones(len(ex))]; bb=ex**2+ey**2
cx,cy,c=np.linalg.lstsq(A,bb,rcond=None)[0]; rad=np.sqrt(c+cx**2+cy**2)
print('ball',cx,cy,rad)
# hair fix: top of head region
head=np.zeros_like(m); head[y0:y0+90,:]=True
hsv_dark = np.asarray(Image.open('src.jpg').convert('RGB')).astype(float)
v=hsv_dark.max(-1)
cls[(head)&m&(v<120)&(cls==2)]=3
# remove ball area classes, set to special 5
yy,xx=np.mgrid[:m.shape[0],:m.shape[1]]
ball=(xx-cx)**2+(yy-cy)**2<=rad**2
m2=m|ball
cls[ball]=5
# clean small white specks
lab,n=ndi.label(cls==4)
for i in range(1,n+1):
    if (lab==i).sum()<250: cls[lab==i]=1 if True else 0
# boundaries between classes inside the mask
def bnd(a,b,w):
    A=ndi.binary_dilation(cls==a,iterations=w)&(cls==b)
    B=ndi.binary_dilation(cls==b,iterations=w)&(cls==a)
    return A|B
W=3
line=bnd(1,2,W)|bnd(4,1,W)|bnd(4,2,W)|bnd(3,2,2)
# smooth the contour lines: close small gaps, drop specks
line=ndi.binary_closing(line,iterations=2)
lab,nl=ndi.label(line)
for i in range(1,nl+1):
    if (lab==i).sum()<120: line[lab==i]=False
# the ink spreads past the samples: shrink the silhouette so the printed edge lands on the photo's edge, and keep the
# negative spaces (between the legs, fist and chest) open
ERODE=4
m2=ndi.binary_erosion(m2,iterations=ERODE)
line&=ndi.binary_erosion(m2,iterations=4)   # never on the silhouette
# ball pentagons (orthographic sphere, slight rotation)
phi=(1+5**.5)/2
ico=np.array([[-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],[0,-1,phi],[0,1,phi],[0,-1,-phi],[0,1,-phi],[phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1]],float)
ico/=np.linalg.norm(ico,axis=1)[:,None]
a=0.5; R1=np.array([[np.cos(a),0,np.sin(a)],[0,1,0],[-np.sin(a),0,np.cos(a)]]); b2=0.35
R2=np.array([[1,0,0],[0,np.cos(b2),-np.sin(b2)],[0,np.sin(b2),np.cos(b2)]]); ico=ico@R1.T@R2.T
nx=(xx-cx)/rad; ny=-(yy-cy)/rad; nz=np.sqrt(np.clip(1-nx**2-ny**2,0,1))
dots=np.stack([nx,ny,nz],-1)@ico.T
pent=ball&(dots.max(-1)>0.90)&(nx**2+ny**2<0.86)
out=np.zeros(m.shape,np.uint8); out[m2]=1; out[(line|pent)&m2]=2
crop=out[y0-2:y1+3,x0-2:int(max(x1,cx+rad))+3]
# downsample x0.5: mark wins if >=1 of 4, fill if >=2 of 4
H,Wd=crop.shape; H2,W2=H//2,Wd//2; c4=crop[:H2*2,:W2*2].reshape(H2,2,W2,2)
fill=(c4>0).sum((1,3)); mk=(c4==2).sum((1,3))
g=np.zeros((H2,W2),np.uint8); g[fill>=2]=1; g[(mk>=1)&(fill>=2)]=2
print('grid',W2,H2,'fill',(g>0).sum(),'mark',(g==2).sum())
pal=np.array([[255,255,255],[31,60,255],[255,255,255]],np.uint8)
Image.fromarray(pal[g]).resize((W2*2,H2*2),Image.NEAREST).save('grid.png')
# RLE
flat=g.ravel(); runs=[]; i=0
while i<len(flat):
    j=i
    while j<len(flat) and flat[j]==flat[i]: j+=1
    runs.append(f"{flat[i]}{np.base_repr(j-i,36).lower()}"); i=j
rle=",".join(runs); print('rle len',len(rle))
ox,oy=x0-2,y0-2
def g2(px,py): return ((px-ox)/2,(py-oy)/2)
hx,hy=g2(592,668); bx2,by2=g2(cx,cy)
open('player.json','w').write(__import__('json').dumps(dict(w=W2,h=H2,rle=rle,head=[hx,hy],ball=[bx2,by2,rad/2])))
