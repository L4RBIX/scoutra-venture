from PIL import Image
import numpy as np
from scipy import ndimage as ndi
src=np.asarray(Image.open('src.jpg').convert('RGB')).astype(float)
fg=np.asarray(Image.open('fg_1.png').convert('L')).astype(float)/255
m=fg>0.5
m=ndi.binary_opening(m,iterations=1); m=ndi.binary_fill_holes(m)
lab,n=ndi.label(m); sizes=ndi.sum(m,lab,range(1,n+1)); m=lab==(1+np.argmax(sizes))
ys,xs=np.where(m); x0,x1,y0,y1=xs.min(),xs.max(),ys.min(),ys.max(); print('bbox',x0,x1,y0,y1)
r,g,b=src[...,0],src[...,1],src[...,2]
mx=src.max(-1); mn=src.min(-1); s=(mx-mn)/(mx+1e-6)
cls=np.zeros(m.shape,np.uint8)  # 1 kit,2 skin,3 hair/dark,4 white
blue=(b>r+25)&(b>g+5)
dark=(mx<75)&~blue
white=(mn>175)&(s<0.22)
skin=~blue&~dark&~white
cls[m&blue]=1; cls[m&skin]=2; cls[m&dark]=3; cls[m&white]=4
# ball: find circle in lower right part of mask
cls_s=cls.copy()
for k in [1,2,3,4]:
    pass
# mode filter
from scipy.stats import mode
def modefilt(c,sz=7):
    out=np.zeros_like(c); best=np.zeros(c.shape)
    for k in [1,2,3,4]:
        f=ndi.uniform_filter((c==k).astype(float),sz)
        sel=f>best; out[sel]=k; best[sel]=f[sel]
    out[c==0]=0; return out
cls=modefilt(cls,9)
np.save('cls.npy',cls); np.save('mask.npy',m)
pal=np.array([[255,255,255],[31,60,255],[240,170,120],[30,30,30],[200,200,200]],np.uint8)
Image.fromarray(pal[cls]).crop((x0-10,y0-10,x1+10,y1+10)).save('cls.png')
