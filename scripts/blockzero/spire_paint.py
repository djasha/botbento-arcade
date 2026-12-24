"""Bake the pavers, facade sheets and sunset, passing WEB WORK SUNSET.hdr."""
import sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

web, work, sky = map(Path,sys.argv[1:])
out=Path(__file__).resolve().parents[2]/"public/blockzero/maps/spiredistrict"
out.mkdir(exist_ok=True)
im = cv2.imread(str(sky),cv2.IMREAD_UNCHANGED)
cv2.imwrite(str(out/"probe.hdr"),cv2.resize(im,(512,256),interpolation=cv2.INTER_AREA))
# Keep only the sky above the panorama's buildings.
crop = im[:int(len(im)*.46)]
clouds = cv2.resize(crop,(1536,512),interpolation=cv2.INTER_AREA)
Image.fromarray(np.uint8((1-np.exp(-clouds[:,:,::-1]*1.55))**.47*255)).save(out/"sky.webp",quality=91)
brick = "red_brick_plaster_patch_02"
for key in ["color","normal","rough"]:
    tex=Image.open(web/"tex"/f"{brick}_{key}.webp").convert("RGB")
    if key=="rough":
        tex=Image.merge("RGB",(Image.new("L",tex.size,255),tex.getchannel(0),Image.new("L",tex.size,0)))
    tex.resize((1024,1024)).save(work/f"brick_{key}.webp",quality=85)
for i in range(1,6):
    tex=Image.open(web/"tex"/f"facade02{i}a_color.webp")
    tex.resize((512,512)).save(work/f"spire{i}.webp",quality=87)
rng=np.random.default_rng(26)
y,x=np.indices((1024,1024),np.float32)
a=np.array(Image.open(web/"tex/asphalt_02_color.webp").convert("RGB").resize((1024,1024))).mean(2)
x=(x+64*((y//64)%2))%1024
d=np.minimum(64-abs(x%128-64),32-abs(y%64-32))+a*.011
lip=np.clip((d-1.8)/6,0,1)
r=rng.uniform(.77,1.22,(16,8))[np.int32(y//64),np.int32(x//128)]
lum=np.clip((a*.54+54)*(.44+.56*lip)*r,0,245)
dy,dx=np.gradient(cv2.GaussianBlur(4*lip+a*.012,(3,3),.72))
for key,channels in (("color",[lum*1.08,lum,lum*.95]),("normal",[128-dx*95,128+dy*95,np.full_like(dx,245)]),
                     ("rough",[lum+100,182-lip*61+dy*25,dx*0])):
    Image.fromarray(np.uint8(np.clip(np.stack(channels,2),0,255))).save(work/f"paver_{key}.webp",quality=87)
