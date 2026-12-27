"""Guarda como imágenes el volumen de luz indirecta que calcula bake_topkapi.c. Uso: python -I tools/pack_topkapi.py <dir con vol.f32>"""
import os,sys,numpy as np
from PIL import Image
S=sys.argv[1];NT,NS,NY=192,545,44;d=np.fromfile(S+'/vol.f32',np.float32).reshape(2,NS,NT,NY,4);V,B=d
q=lambda a:np.clip(np.round(a),0,255).astype(np.uint8)
def atlas(a):  # 11 × 4 láminas horizontales; fila = adelante, columna = derecha
    return np.vstack([np.hstack([a[:,:,j*11+i] for i in range(11)]) for j in range(4)])
a=atlas(np.stack([q(V[...,1]*240+128),q(V[...,2]*240+128),q(V[...,3]*240+128)],-1));b=atlas(np.stack([q(V[...,0]*250),q(B[...,0]*320),q(B[...,2]*320+128)],-1))
O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public','sites','');Image.fromarray(a).save(O+'topkapi_gi.webp',quality=88,method=6);Image.fromarray(b).save(O+'topkapi_gi2.webp',quality=90,method=6)
print(a.shape,os.path.getsize(O+'topkapi_gi.webp'),os.path.getsize(O+'topkapi_gi2.webp'),V[...,0].max(),B[...,0].max(),np.abs(V[...,1:]).max(),np.abs(B[...,2]).max())
