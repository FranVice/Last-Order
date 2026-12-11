"""0.14 · Recorte de Rex desde la lámina de concepto del paquete LastOrder_Upgrade.

Entrada: crops/rex_cut.png (fila de poses de la lámina, fondo quitado con rembg isnet-general-use
+ clave de saturación). Salida: public/assets/comun/rex/rex-sheet.webp + .json (7 filas × 6).
Arte PROVISIONAL: poses rellenadas con duplicados y escala de respiración; RETURN es la carrera
volteada. Ver design/v0.14/INVENTARIO_ARTE.md.
"""
from PIL import Image
import numpy as np, cv2, json, sys
S=3; OUT=2
A=np.array(Image.open('crops/rex_cut.png'))
boxes={
 'idle':[(27,22,113,122)],
 'alert':[(405,18,508,122),(495,18,577,122),(565,18,652,122),(642,18,724,122)],
 'run':[(18,140,114,210),(110,140,199,210),(198,140,295,210),(305,135,412,210)],
 'jump':[(430,135,524,212),(518,135,605,212),(600,130,685,212),(680,135,780,212)],
 'attack':[(5,238,92,322),(85,238,174,322),(158,238,247,322)],
 'return':[(333,250,405,316),(388,250,465,316),(443,250,522,316),(505,250,582,316)],
 'recovery':[(595,265,700,310),(698,265,790,310)],
}
LABELS=[(7,10,152,35),(385,10,462,35),(7,128,86,156),(425,128,497,156),(7,218,86,246),(332,218,416,246),(592,218,686,246)]
for (a,b,c,d) in LABELS: A[b*S:d*S,a*S:c*S,3]=0; A[b*S:d*S,a*S:c*S,:3]=0
hsv=cv2.cvtColor(A[:,:,:3],cv2.COLOR_RGB2HSV)
satm=((hsv[:,:,1]>70)&(hsv[:,:,2]>45)).astype(np.uint8)
def fill(m):
  h,w=m.shape; ff=np.zeros((h+2,w+2),np.uint8); ff[1:-1,1:-1]=m*255
  mask=np.zeros((h+4,w+4),np.uint8)
  inv=ff.copy(); cv2.floodFill(inv,mask,(0,0),255); holes=cv2.bitwise_not(inv)
  # only small holes
  n,lab,st,_=cv2.connectedComponentsWithStats((holes>0).astype(np.uint8),8)
  out=(ff>0).astype(np.uint8)
  for i in range(1,n):
    if st[i,4] < 0.06*out.sum(): out[lab==i]=1
  return out[1:-1,1:-1]
def cutpose(x0,y0,x1,y1):
  sub=A[y0*S:y1*S,x0*S:x1*S].copy()
  m=((sub[:,:,3]>40)|(satm[y0*S:y1*S,x0*S:x1*S]>0)).astype(np.uint8)
  m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
  m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
  al=m
  n,lab,st,cen=cv2.connectedComponentsWithStats(al,8)
  big=1+np.argmax(st[1:,4]); bx,by,bw,bh=st[big,:4]
  keep=(lab==big)
  near=cv2.dilate(keep.astype(np.uint8),np.ones((13,13),np.uint8))>0
  H,Wd=lab.shape
  for i in range(1,n):
    if i==big or st[i,4]<40: continue
    x,y,w,h=st[i,:4]
    edge = x<=2 or x+w>=Wd-2
    if (near & (lab==i)).any() and not edge: keep|=(lab==i)
  keep=fill(keep.astype(np.uint8))
  soft=cv2.GaussianBlur((keep*255).astype(np.uint8),(5,5),0)
  sub[:,:,3]=np.maximum(np.minimum(sub[:,:,3],soft),(keep*soft)).astype(np.uint8)
  im=Image.fromarray(sub); im=im.crop(im.getbbox())
  return im.resize((round(im.width*OUT/S),round(im.height*OUT/S)),Image.LANCZOS)
poses={st:[cutpose(*b) for b in bl] for st,bl in boxes.items()}
def breathe(im,k):
  w,h=im.size; return im.resize((w,round(h*(1+k))),Image.LANCZOS)
F=Image.FLIP_LEFT_RIGHT
seq={
 'idle':[poses['idle'][0]]+[breathe(poses['idle'][0],k) for k in (0.008,0.016,0.02,0.016,0.008)],
 'alert':[poses['alert'][i] for i in (0,1,2,3)]+[breathe(poses['alert'][3],k) for k in (0.01,0.0)],
 'run':[poses['run'][i] for i in (0,1,2,3,2,1)],
 'jump':[poses['jump'][i] for i in (0,1,2,2,3,3)],
 'attack':[poses['attack'][i] for i in (0,1,2,2,2,1)],
 'return':[poses['return'][i].transpose(F) for i in (0,1,2,3,2,1)],
 'recovery':[poses['recovery'][i] for i in (0,0,1,1)]+[breathe(poses['recovery'][1],k) for k in (0.015,0.0)],
}
CW=max(f.width for v in seq.values() for f in v)+8; CH=max(f.height for v in seq.values() for f in v)+6
order=['idle','alert','run','jump','attack','return','recovery']
cols=6; sheet=Image.new('RGBA',(CW*cols,CH*len(order)),(0,0,0,0))
for r,st in enumerate(order):
  for c,f in enumerate(seq[st]):
    sheet.paste(f,(c*CW+(CW-f.width)//2, r*CH+CH-f.height-3),f)
sheet.save('rexframes/rex-sheet.webp',quality=90,method=6,exact=False)
m={'frameWidth':CW,'frameHeight':CH,'cols':cols,'states':{st:{'start':r*cols,'frames':6} for r,st in enumerate(order)},'facing':'right (return: left)','impact':{'state':'attack','frame':2},'status':'provisional','source':'design/v0.14/upgrade/LastOrder_Upgrade/arte/a_detailed_game_asset_concept_art_collage_for_las.png'}
json.dump(m,open('rexframes/rex-sheet.json','w'),indent=1)
prev=Image.new('RGBA',sheet.size,(70,80,90,255)); prev.alpha_composite(sheet); prev.convert('RGB').save('rexframes/preview.jpg')
print(CW,CH)
