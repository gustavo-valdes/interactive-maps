"""Descarga los recortes que usa build_sites.py. Fuentes y condiciones en CREDITS.md.

Uso, dentro de la carpeta de trabajo: python -I <ruta>/fetch_sites.py <recorte>
Recortes: gale_dem gale_far gale_ortho mola moon_far moon_ortho merc_alb s2 terr atac_far2
baker_near baker_dem baker_far top_dem top_near top_far jez_dem jez_ctx jez_ortho pluto_dem pluto_img io titan
Se obtienen aparte: a11dtm.tif (NAC_DTM_APOLLO11, LROC), lm.glb (NASA 3D Resources, Apollo Lunar Module)
y mercdem.tif (modelo global de Mercurio, 665 m, USGS), que se guarda en ../raw/.
"""
import sys,numpy as np,rasterio,time
from rasterio.windows import Window
M='/vsicurl/https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/'
def grab(name,out,x0,x1,y0,y1,step=1,bands=1):
    t=time.time();d=rasterio.open(name if name.startswith('/') else M+name);T=d.transform
    c0,c1=int((x0-T.c)/T.a),int((x1-T.c)/T.a);r0,r1=int((y1-T.f)/T.e),int((y0-T.f)/T.e)
    c0=max(c0,0);r0=max(r0,0);c1=min(c1,d.width);r1=min(r1,d.height)
    if step==1: a=d.read(bands,window=Window(c0,r0,c1-c0,r1-r0))
    else: a=np.stack([d.read(1,window=Window(c0,r,c1-c0,1))[0,::step] for r in range(r0,r1,step)])
    np.savez_compressed(out,a=a,x=T.c+(c0+.5)*T.a,y=T.f+(r0+.5)*T.e,dx=T.a*step,dy=T.e*step)
    print(out,a.shape,a.dtype,a.min(),a.max(),round(time.time()-t),'s',flush=True)
R=3396190*np.pi/180; mx,my=137.3532*R,-4.6945*R
RM=1737400*np.pi/180; RH=2439400*np.pi/180
j={'gale_dem':lambda:grab('MSL_Gale_DEM_Mosaic_1m_v3.tif','gale_dem',mx-1100,mx+1100,my-1100,my+1100),
'gale_far':lambda:grab('MSL_Gale_DEM_Mosaic_1m_v3.tif','gale_far',0,1e9,-1e9,1e9,48),
'gale_ortho':lambda:grab('MSL_Gale_Orthophoto_Mosaic_25cm_v3.tif','gale_ortho',mx-800,mx+800,my-800,my+800),
'moon_far':lambda:grab('Lunar_LRO_LOLA_Global_LDEM_118m_Mar2014.tif','moon_far',(23.4731)*RM-60000,(23.4731)*RM+60000,.6742*RM-60000,.6742*RM+60000),
'merc_alb':lambda:grab('Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m.tif','merc_alb',163.2*RH-160000,163.2*RH+160000,30.5*RH-140000,30.5*RH+140000)}
A='/vsicurl/https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/NAC_DTM/APOLLO11/NAC_DTM_APOLLO11_M150361817_50CM.TIF'
j['mola']=lambda:grab('Mars_MGS_MOLA_DEM_mosaic_global_463m.tif','mola',mx-70000,mx+70000,my-70000,my+70000)
def mo():
    d=rasterio.open(A);print(d.shape,d.dtypes,d.res,d.bounds,d.crs.to_proj4()[:80]);k=1737400*np.pi/180;x=(23.4731-180)*k;y=.6742*k
    grab(A,'moon_ortho',x-800,x+800,y-800,y+800)
j['moon_ortho']=mo
def s2():
    from pyproj import Transformer
    from rasterio.warp import reproject,Resampling
    from rasterio.transform import from_origin
    import json,urllib.request
    lat0,lon0=-22.92,-68.29; R=6378137*np.pi/180
    res={}
    for tile in('EQ','FQ'):
        q=json.dumps({"collections":["sentinel-2-l2a"],"query":{"eo:cloud_cover":{"lt":1.5},"grid:code":{"eq":"MGRS-19K"+tile}},"datetime":"2026-03-01T00:00:00Z/2026-05-30T00:00:00Z","limit":3,"sortby":[{"field":"properties.eo:cloud_cover","direction":"asc"}]}).encode()
        f=json.load(urllib.request.urlopen(urllib.request.Request('https://earth-search.aws.element84.com/v1/search',q,{'content-type':'application/json'})))['features'][0];res[tile]=f['assets']['visual']['href'];print(f['id'])
    for name,L,N in(('atac_near',5000,1024),('atac_far',50000,1024)):
        out=np.zeros((3,N,N),np.uint8); crs=f'+proj=aeqd +lat_0={lat0} +lon_0={lon0} +datum=WGS84 +units=m'
        for tile,u in res.items():
            with rasterio.open('/vsicurl/'+u,overview_level=None if L<9000 else 2) as d:
                tmp=np.zeros_like(out); reproject(rasterio.band(d,[1,2,3]),tmp,dst_transform=from_origin(-L,L,2*L/N,2*L/N),dst_crs=crs,resampling=Resampling.cubic); out=np.where(out.max(0)>0,out,tmp)
        np.savez_compressed(name,a=out);import cv2;cv2.imwrite(name+'.jpg',out[::-1].transpose(1,2,0))
j['s2']=s2
def tiles(lat0,lon0,maps,fy):
    import urllib.request,cv2
    from concurrent.futures import ThreadPoolExecutor
    for name,L,z,N in maps:
        n=2**z*256; px=lambda lon:(lon+180)/360*n; py=lambda lat:(1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*n
        k=6378137*np.pi/180; g=(np.arange(N)+.5)/N*2*L-L
        lon=lon0+g/(k*np.cos(np.radians(lat0))); lat=lat0-g/(k*fy)
        X=px(lon)-.5;Y=py(lat)-.5;x0,x1=int(X.min()//256),int(X.max()//256+1);y0,y1=int(Y.min()//256),int(Y.max()//256+1)
        W=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),np.float32)
        def t(q):
            b=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{q[0]}/{q[1]}.png',timeout=30).read();i=cv2.imdecode(np.frombuffer(b,np.uint8),1).astype(np.float32);W[(q[1]-y0)*256:][:256,(q[0]-x0)*256:][:,:256]=i[...,2]*256+i[...,1]+i[...,0]/256-32768
        with ThreadPoolExecutor(16) as e: list(e.map(t,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]))
        mxg,myg=np.meshgrid(X-x0*256,Y-y0*256); a=cv2.remap(W,mxg.astype(np.float32),myg.astype(np.float32),cv2.INTER_CUBIC)
        np.savez_compressed(name,a=a);print(name,a.min(),a.max())
j['terr']=lambda:tiles(-22.92,-68.29,(('atac_dnear',5000,14,1024),('atac_dfar',60000,11,1024)),.9945)
def mosaic(out_name,lat0,lon0,bbox,dates,cloud,limit,each,months=range(1,13)):
    # mosaico amplio con varias escenas Sentinel-2
    import json,urllib.request,cv2,rasterio
    from concurrent.futures import ThreadPoolExecutor
    from rasterio.warp import reproject,Resampling
    from rasterio.transform import from_origin
    L,N=52000,1024; crs=f'+proj=aeqd +lat_0={lat0} +lon_0={lon0} +datum=WGS84 +units=m'
    q=json.dumps({"collections":["sentinel-2-l2a"],"query":{"eo:cloud_cover":{"lt":cloud}},"bbox":bbox,"datetime":dates,"limit":limit,"sortby":[{"field":"properties.eo:cloud_cover","direction":"asc"}]}).encode()
    F=json.load(urllib.request.urlopen(urllib.request.Request('https://earth-search.aws.element84.com/v1/search',q,{'content-type':'application/json'}),timeout=40))['features']
    n={};use=[]
    for f in F:
        if int(f['properties']['datetime'][5:7]) not in months: continue
        t=f['properties']['grid:code']; n[t]=n.get(t,0)+1
        if n[t]<=each: use.append(f)
    print([f['id'] for f in use])
    def g(f):
        o=np.zeros((3,N,N),np.uint8)
        try:
            with rasterio.open('/vsicurl/'+f['assets']['visual']['href'],overview_level=2) as d: reproject(rasterio.band(d,[1,2,3]),o,dst_transform=from_origin(-L,L,2*L/N,2*L/N),dst_crs=crs,resampling=Resampling.cubic)
        except Exception as e: print(f['id'],e)
        return o
    with ThreadPoolExecutor(6) as e: I=list(e.map(g,use))
    I.sort(key=lambda o:-(o.max(0)>0).mean())
    # mosaico: se iguala el tono de cada escena con lo ya cubierto
    out=np.zeros((3,N,N),np.float32);cov=np.zeros((N,N),bool)
    while I:
        k=max(range(len(I)),key=lambda i:((I[i].max(0)>0)&~cov).sum()); o=I.pop(k).astype(np.float32); m=cv2.erode((o.max(0)>0).astype(np.uint8),np.ones((5,5)))>0
        if (m&~cov).sum()<200: continue
        ov=m&cov
        if ov.sum()>500:
            for c in range(3): p=o[c][ov];r=out[c][ov];o[c]=(o[c]-p.mean())*np.clip(r.std()/p.std(),.7,1.4)+r.mean()
            d=cv2.distanceTransform(m.astype(np.uint8),cv2.DIST_L2,3); d2=cv2.distanceTransform(cov.astype(np.uint8),cv2.DIST_L2,3); w=np.where(cov,np.clip(1-d2/25,0,1)*np.clip(d/25,0,1),1)*m
        else: w=m.astype(np.float32)
        out=out*(1-w)+np.clip(o,1,255)*w;cov|=m;print('cubierto',cov.mean())
    np.savez_compressed(out_name,a=out.clip(0,255).astype(np.uint8),L=L);cv2.imwrite(out_name+'.jpg',out[::-1].transpose(1,2,0))
j['atac_far2']=lambda:mosaic('atac_far2',-22.92,-68.29,[-68.85,-23.45,-67.75,-22.4],"2026-03-01T00:00:00Z/2026-05-30T00:00:00Z",1.5,60,3)
# Río Baker, Jezero, Plutón, Ío y Titán
BK=(-47.1216,-72.7759)
def baker_near():
    # imagen, infrarrojo y clasificación del 6 de enero de 2026: con ellos se traza el cauce
    import json,urllib.request
    from rasterio.warp import reproject,Resampling
    from rasterio.transform import from_origin
    q=json.dumps({"collections":["sentinel-2-l2a"],"query":{"grid:code":{"eq":"MGRS-18GXN"}},"datetime":"2026-01-06T00:00:00Z/2026-01-06T23:59:59Z","limit":10}).encode()
    F=json.load(urllib.request.urlopen(urllib.request.Request('https://earth-search.aws.element84.com/v1/search',q,{'content-type':'application/json'}),timeout=40))['features']
    f=[x for x in F if x['id'].startswith('S2C_18GXN_20260106')][0];L,N=2560,1024;o={};crs=f'+proj=aeqd +lat_0={BK[0]} +lon_0={BK[1]} +datum=WGS84 +units=m'
    for k in('visual','nir','scl'):
        with rasterio.open('/vsicurl/'+f['assets'][k]['href']) as d:
            n=d.count;t=np.zeros((n,N,N),np.uint16 if k=='nir' else np.uint8);reproject(rasterio.band(d,list(range(1,n+1))),t,dst_transform=from_origin(-L,L,2*L/N,2*L/N),dst_crs=crs,resampling=Resampling.nearest if k=='scl' else Resampling.cubic);o[k]=t
    np.savez_compressed('bk_near',**o,L=L);print('bk_near')
j['baker_near']=baker_near
j['baker_dem']=lambda:tiles(*BK,(('bk_dnear',2560,14,1024),('bk_dfar',60000,11,1024)),.9985)
j['baker_far']=lambda:mosaic('bk_far',*BK,[-73.5,-47.62,-72.05,-46.62],"2024-12-01T00:00:00Z/2026-04-15T00:00:00Z",6,100,2,(12,1,2,3))
TK=(41.0128,28.9838)
def top_dem():
    # Copernicus DEM GLO-30: incluye edificios y árboles, que build_topkapi.py descuenta
    from rasterio.warp import reproject,Resampling
    from rasterio.transform import from_origin
    crs=f'+proj=aeqd +lat_0={TK[0]} +lon_0={TK[1]} +datum=WGS84 +units=m'
    for out,L,rs in(('tk_dnear',4000,Resampling.cubic),('tk_dfar',60000,Resampling.average)):
        o=np.zeros((1024,1024),np.float32)
        for la,lo in((41,28),(40,28),(41,29),(40,29)):
            n=f'Copernicus_DSM_COG_10_N{la:02d}_00_E{lo:03d}_00_DEM'
            with rasterio.open(f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif') as d:
                t=np.zeros_like(o);reproject(rasterio.band(d,1),t,dst_transform=from_origin(-L,L,2*L/1024,2*L/1024),dst_crs=crs,resampling=rs);o=np.where(o!=0,o,t)
        np.savez_compressed(out,a=o);print(out,o.min(),o.max())
j['top_dem']=top_dem
def top_near():
    import json,urllib.request
    from rasterio.warp import reproject,Resampling
    from rasterio.transform import from_origin
    q=json.dumps({"collections":["sentinel-2-l2a"],"ids":["S2A_35TPF_20260727_1_L2A"]}).encode()
    f=json.load(urllib.request.urlopen(urllib.request.Request('https://earth-search.aws.element84.com/v1/search',q,{'content-type':'application/json'}),timeout=40))['features'][0];L,N=4000,1024;o=np.zeros((3,N,N),np.uint8)
    with rasterio.open('/vsicurl/'+f['assets']['visual']['href']) as d: reproject(rasterio.band(d,[1,2,3]),o,dst_transform=from_origin(-L,L,2*L/N,2*L/N),dst_crs=f'+proj=aeqd +lat_0={TK[0]} +lon_0={TK[1]} +datum=WGS84 +units=m',resampling=Resampling.cubic)
    np.savez_compressed('tk_near',a=o);print('tk_near',o.mean())
j['top_near']=top_near
def top_far():
    # la escena con menos nubes de cada cuadrícula, y mejor si es completa
    import json,urllib.request
    from concurrent.futures import ThreadPoolExecutor
    from rasterio.warp import reproject,Resampling
    from rasterio.transform import from_origin
    L,N=52000,1024
    def g(t):
        q=json.dumps({"collections":["sentinel-2-l2a"],"query":{"eo:cloud_cover":{"lt":4},"grid:code":{"eq":"MGRS-"+t}},"datetime":"2025-06-01T00:00:00Z/2026-09-15T00:00:00Z","limit":60}).encode()
        F=[f for f in json.load(urllib.request.urlopen(urllib.request.Request('https://earth-search.aws.element84.com/v1/search',q,{'content-type':'application/json'}),timeout=40))['features'] if f['properties']['datetime'][5:7] in('06','07','08','09')]
        if not F: return None
        f=min(F,key=lambda f:f['properties']['eo:cloud_cover']*3+f['properties'].get('s2:nodata_pixel_percentage',0));o=np.zeros((3,N,N),np.uint8);print(t,f['id'])
        with rasterio.open('/vsicurl/'+f['assets']['visual']['href'],overview_level=2) as d: reproject(rasterio.band(d,[1,2,3]),o,dst_transform=from_origin(-L,L,2*L/N,2*L/N),dst_crs=f'+proj=aeqd +lat_0={TK[0]} +lon_0={TK[1]} +datum=WGS84 +units=m',resampling=Resampling.cubic)
        return o
    out=np.zeros((3,N,N),np.uint8)
    with ThreadPoolExecutor(6) as e:
        for o in e.map(g,('35TPF','35TPE','35TNF','35TNE','35TQF','35TQE')):
            if o is not None: out=np.where(out.max(0)>0,out,o)
    np.savez_compressed('tk_far',a=out,L=L);print('tk_far',(out.max(0)>0).mean())
j['top_far']=top_far
JZ=(18.4425-260/R,77.4125+60/(R*np.cos(np.radians(18.44))))                     # 18,43811; 77,41357
def jez(n,out,half,step=1):
    x,y=JZ[1]*R,JZ[0]*R;grab('mars2020_trn/'+n,out,x-half,x+half,y-half,y+half,step)
j['jez_dem']=lambda:jez('HiRISE/DTM_MOLAtopography_DeltaGeoid_Jezero_DL_Edited_affine_1m_Eqc_latTs0_lon0.tif','jez_dem',1500)
def jez_ctx():
    d=rasterio.open(M+'mars2020_trn/CTX/ScienceInvestigationMaps_JPL/M20_JezeroCrater_CTXDEM_20m.tif');T=d.transform
    np.savez_compressed('jez_ctx',a=d.read(1)[::3,::3],x=T.c+.5*T.a,y=T.f+.5*T.e,dx=T.a*3,dy=T.e*3)
j['jez_ctx']=jez_ctx
def jez_ortho():
    f=np.radians;la0,lo0=18.4663,77.4298;d=rasterio.open(M+'mars2020_trn/HiRISE/JEZ_hirise_soc_007_orthoMosaic_25cm_Ortho_blend120.tif');T=d.transform;Q=3396190
    X=Q*np.cos(f(JZ[0]))*np.sin(f(JZ[1]-lo0));Y=Q*(np.cos(f(la0))*np.sin(f(JZ[0]))-np.sin(f(la0))*np.cos(f(JZ[0]))*np.cos(f(JZ[1]-lo0)));c,r=int((X-T.c)/T.a),int((Y-T.f)/T.e)
    np.savez_compressed('jez_o1',a=d.read(1,window=Window(c-1024,r-1024,2048,2048)))
    np.savez_compressed('jez_o2',a=d.read(1,window=Window(c-5120,r-5120,10240,10240),out_shape=(1024,1024),resampling=rasterio.enums.Resampling.average))
j['jez_ortho']=jez_ortho
RP=1188300*np.pi/180;RI=1821460*np.pi/180
j['pluto_dem']=lambda:grab('Pluto_NewHorizons_Global_DEM_300m_Jul2017_16bit.tif','pluto_dem',-30*RP,5*RP,-25*RP,45*RP)
j['pluto_img']=lambda:grab('Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif','pluto_img',-30*RP,5*RP,-25*RP,45*RP)
j['io']=lambda:grab('Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif','io',-66*RI,-46*RI,-56*RI,-42*RI,bands=[1,2,3])
j['titan']=lambda:grab('Titan_SAR_HiSAR_MosaicThru_T104p_Jan2015_clon180_128ppd.tif','titan',108,128,70,76)   # solo para ubicar el río
j[sys.argv[1]]()
