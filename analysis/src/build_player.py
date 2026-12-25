# Builds the player: MakeHuman CC0 body + clothes -> one compact skinned GLB
import gzip,json,struct,io,numpy as np
from PIL import Image,ImageFilter
MH='/home/claude/human/mh/makehuman/data/';AS='/home/claude/human/n/ara3d-data/package/assets/'
def pack(f):
    d=gzip.open(AS+f).read();n=struct.unpack('<I',d[4:8])[0];h=json.loads(d[8:8+n]);b=(8+n+3)//4*4
    T=dict(Uint32Array='<u4',Float32Array='<f4',Uint8Array='u1')
    end=max(a['offset']+a['length']*np.dtype(T[a['type']]).itemsize for a in h['arrays']);b=len(d)-end if b+end!=len(d) else b
    return h['meta'],{a['name']:np.frombuffer(d,T[a['type']],a['length'],b+a['offset']) for a in h['arrays']}
# --- base mesh
V=[];VT=[];F=[];g=''
for l in open(MH+'3dobjs/base.obj'):
    p=l.split()
    if not p:continue
    if p[0]=='v':V.append([float(x) for x in p[1:4]])
    elif p[0]=='vt':VT.append([float(x) for x in p[1:3]])
    elif p[0]=='g':g=p[1]
    elif p[0]=='f' and g=='body':F.append([tuple(int(x)-1 for x in q.split('/')[:2]) for q in p[1:]])
V=np.array(V);VT=np.array(VT)
def tgt(f,w):
    for l in open(MH+'targets/'+f+'.target'):
        p=l.split()
        if len(p)==4 and p[0]!='#':V[int(p[0])]+=w*np.array([float(x) for x in p[1:]])
M=0.62
tgt('macrodetails/caucasian-male-young',1)
tgt('macrodetails/universal-male-young-averagemuscle-averageweight',1-M);tgt('macrodetails/universal-male-young-maxmuscle-averageweight',M*.8);tgt('macrodetails/universal-male-young-maxmuscle-minweight',M*.2)
tgt('macrodetails/height/male-young-averagemuscle-averageweight-maxheight',.25)
tgt('macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions',.8)
# --- weights -> small skeleton
sk=json.load(open(MH+'rigs/default.mhskel'));jt=lambda n:V[sk['joints'][n]].mean(0)
par={k:b['parent'] for k,b in sk['bones'].items()}
BONES=['hips','spine','chest','neck','head']+[b+s for s in('L','R') for b in('clav','uarm','utw','farm','ftw','hand','thigh','shin','foot','toe')]
PAR={'hips':None,'spine':'hips','chest':'spine','neck':'chest','head':'neck'}
for s in'LR':PAR.update({'clav'+s:'chest','uarm'+s:'clav'+s,'utw'+s:'uarm'+s,'farm'+s:'uarm'+s,'ftw'+s:'farm'+s,'hand'+s:'farm'+s,'thigh'+s:'hips','shin'+s:'thigh'+s,'foot'+s:'shin'+s,'toe'+s:'foot'+s})
def mp(b):
    s=b[-1] if b[-2:] in('.L','.R') else '';n=b[:-2] if s else b
    if n in('root','pelvis','spine05'):return 'hips'
    if n in('spine04','spine03'):return 'spine'
    if n in('spine02','spine01','breast'):return 'chest'
    if n.startswith('neck'):return 'neck'
    if n in('clavicle','shoulder01'):return 'clav'+s
    if n=='upperarm01':return 'uarm'+s
    if n=='upperarm02':return 'utw'+s
    if n=='lowerarm01':return 'farm'+s
    if n=='lowerarm02':return 'ftw'+s
    if n.startswith(('wrist','metacarpal','finger')):return 'hand'+s
    if n.startswith('upperleg'):return 'thigh'+s
    if n.startswith('lowerleg'):return 'shin'+s
    if n=='foot':return 'foot'+s
    if n.startswith('toe'):return 'toe'+s
    return 'head'
raw=json.load(open(MH+'rigs/default_weights.mhw'))['weights']
W=np.zeros((len(V),len(BONES)))
for b,l in raw.items():
    if l:a=np.array(l);np.add.at(W,(a[:,0].astype(int),BONES.index(mp(b))),a[:,1])
W[W.sum(1)==0,0]=1;W/=W.sum(1,keepdims=True)
HEAD={'hips':'spine05____head','spine':'spine04____head','chest':'spine02____head','neck':'neck01____head','head':'head____head'}
for s in'LR':HEAD.update({'clav'+s:f'clavicle.{s}____head','uarm'+s:f'upperarm01.{s}____head','utw'+s:f'upperarm02.{s}____head','farm'+s:f'lowerarm01.{s}____head','ftw'+s:f'lowerarm02.{s}____head','hand'+s:f'wrist.{s}____head','thigh'+s:f'upperleg01.{s}____head','shin'+s:f'lowerleg01.{s}____head','foot'+s:f'foot.{s}____head','toe'+s:f'toe1-1.{s}____head'})
J={b:jt(HEAD[b]) for b in BONES}
# --- close the fingers: racket grip on the right, relaxed on the left
def rot(ax,a):
    ax=ax/np.linalg.norm(ax);K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]);return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
info={}
V0=V.copy()
for s,curl in(('R',{1:(25,30,25),2:(18,22,12),3:(62,70,40),4:(68,72,42),5:(70,72,42)}),('L',{1:(8,10,8),2:(12,22,14),3:(18,26,18),4:(22,28,20),5:(26,30,20)})):
    k=lambda n,e='head':V0[sk['joints'][f'{n}.{s}____{e}']].mean(0)
    d=k('finger3-1')-k('wrist');d/=np.linalg.norm(d);lat=k('finger2-1')-k('finger5-1')
    n=np.cross(d,lat);n/=np.linalg.norm(n)
    if s=='R':n=-n
    # palm side: the thumb tip sits in front of the palm
    if np.dot(k('finger1-3','tail')-k('finger3-1'),n)<0:n=-n
    info[s]=dict(dir=d.tolist(),palm=n.tolist(),thumb=(lat/np.linalg.norm(lat)).tolist())
    for f,c in curl.items():
        X=[(np.eye(3),np.zeros(3))];A=np.eye(3);T=np.zeros(3)
        tot=np.zeros((len(V),3));wt=np.zeros(len(V))
        for i in(1,2,3):
            if f==1 and i==1: name='finger1-1'
            name=f'finger{f}-{i}';h=k(name);fd=k(name,'tail')-h;fd/=np.linalg.norm(fd)
            ax=np.cross(fd,n) if f>1 else np.cross(fd,n*.45-lat/np.linalg.norm(lat)*.9)
            R=rot(ax,np.radians(c[i-1]));T=A@(h-R@h)+T;A=A@R
            l=np.array(raw[f'{name}.{s}']);ix=l[:,0].astype(int)
            tot[ix]+=l[:,1:2]*((V0[ix]@A.T+T)-V0[ix])
        V+=tot
print({b:np.round(J[b],2).tolist() for b in('hips','head','uarmR','farmR','handR','thighR','shinR','footR','toeR')},info)
# --- helpers
def fit(f):
    m,a=pack(f);r=a['refs'].reshape(-1,3);w=a['weights'].reshape(-1,3).astype(float);o=a['offsets'].reshape(-1,3)
    s=np.array([abs(V0[p[0]][i]-V0[p[1]][i])/p[2] for i,p in enumerate(m['scale'])])
    P=(V[r]*w[...,None]).sum(1)+o*s;ww=np.clip(w,0,None);ww/=ww.sum(1,keepdims=True);SW=(W[r]*ww[...,None]).sum(1)
    FV=a['faceVerts'].reshape(-1,4).astype(int);FU=a['faceUVs'].reshape(-1,4).astype(int);t=[];u=[]
    for q,(fv,fu) in enumerate(zip(FV,FU)):
        t.append(fv[:3]);u.append(fu[:3])
        if a['faceSizes'][q]==4:t.append(fv[[0,2,3]]);u.append(fu[[0,2,3]])
    return P,SW,np.array(t),np.array(u),a['uvs'].reshape(-1,2),a['deleteVerts']
def normals(P,T):
    n=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);N=np.zeros_like(P)
    for i in range(3):np.add.at(N,T[:,i],n)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
def corner(P,N,SW,T,U,UV):   # split vertices along UV seams
    key,inv=np.unique(np.stack([T.ravel(),U.ravel()],1),axis=0,return_inverse=True);inv=inv.reshape(-1,3)
    return dict(P=P[key[:,0]],N=N[key[:,0]],W=SW[key[:,0]],UV=UV[key[:,1]],T=inv)
def clip(m,f,keep_above=True):   # cut with f(P)>=0
    d=f(m['P']);P,N,Wt,UV=[list(m[k]) for k in('P','N','W','UV')];T=[];cache={}
    def cut(a,b):
        k=(min(a,b),max(a,b))
        if k not in cache:
            a,b=k;t=d[a]/(d[a]-d[b]);cache[k]=len(P)
            for L in(P,N,Wt,UV):L.append(L[a]*(1-t)+L[b]*t)
        return cache[k]
    for t in m['T']:
        s=[d[i]>=0 for i in t];n=sum(s)
        if n==3:T.append(t)
        elif n:
            poly=[]
            for i in range(3):
                a,b=t[i],t[(i+1)%3]
                if d[a]>=0:poly.append(a)
                if (d[a]>=0)!=(d[b]>=0):poly.append(cut(a,b))
            for i in range(1,len(poly)-1):T.append([poly[0],poly[i],poly[i+1]])
    return tidy(dict(P=np.array(P),N=np.array(N),W=np.array(Wt),UV=np.array(UV),T=np.array(T)))
def tidy(m):
    u,inv=np.unique(m['T'],return_inverse=True);return dict(P=m['P'][u],N=m['N'][u],W=m['W'][u],UV=m['UV'][u],T=inv.reshape(-1,3))
def sel(m,mask):return tidy({**m,'T':m['T'][mask]})
bt=[];bu=[]
for f in F:
    for i in range(1,len(f)-1):
        bt.append([f[0][0],f[i][0],f[i+1][0]]);bu.append([f[0][1],f[i][1],f[i+1][1]])
bt=np.array(bt);bu=np.array(bu);BN=normals(V,bt)
knee=J['shinR'][1];ank=J['footR'][1];hip=J['thighR'][1]
hem=knee+(hip-knee)*.24;sock=ank+(knee-ank)*.34
P,SW,T,U,UV,dele=fit('proxies/outfit_male_casualsuit02.pack')
# shirt and trousers are separate pieces: split by connectivity
from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
n=len(P);E=np.concatenate([T[:,[0,1]],T[:,[1,2]]]);_,lab=connected_components(coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(n,n)),False)
comp=[(c,P[lab==c][:,1].min(),P[lab==c][:,1].max(),(lab==c).sum()) for c in np.unique(lab)];print('pieces',[(c,round(a,1),round(b,1),k) for c,a,b,k in comp]);low={c for c,a,b,k in comp if a<knee}
isleg=np.isin(lab,list(low))
# shorts: looser towards the hem
for s in'LR':
    m=isleg&(np.sign(P[:,0])==(1 if s=='L' else -1))&(P[:,1]<hip+.3);t=np.clip((J['thigh'+s][1]-P[m][:,1])/(J['thigh'+s][1]-J['shin'+s][1]),0,1)[:,None]
    ax=J['thigh'+s]*(1-t)+J['shin'+s]*t;r=P[m]-ax;r[:,1]=0;L=np.linalg.norm(r,axis=1,keepdims=True);P[m]+=r/np.maximum(L,1e-6)*(.10+.27*t)
top=~isleg
BNo=normals(P,T)
# shirt: a little loose at the waist, and never under the shorts
tw=np.clip((J['chest'][1]-P[top][:,1])/(J['chest'][1]-hip),0,1)[:,None];P[top]+=BNo[top]*(.07+.16*tw)
# short sleeves: t runs along the upper arm
armw=lambda Wt:Wt[:,[BONES.index(b+s) for b in('uarm','utw','farm','ftw','hand') for s in'LR']].sum(1)
def along(P):
    t=np.zeros(len(P))
    for s,sg in(('L',1),('R',-1)):
        a=J['farm'+s]-J['uarm'+s];m=np.sign(P[:,0])==sg;t[m]=(P[m]-J['uarm'+s])@a/(a@a)
    return t
CUT=.66;isarm=top&(armw(SW)>.35)
for s,sg in(('L',1),('R',-1)):
    m=isarm&(np.sign(P[:,0])==sg);a=J['farm'+s]-J['uarm'+s];t=along(P)[m][:,None];ax=J['uarm'+s]+a*t;rr=P[m]-ax;L=np.linalg.norm(rr,axis=1,keepdims=True);P[m]+=rr/np.maximum(L,1e-6)*.24*np.clip(t/CUT,0,1)**1.5
N=normals(P,T);cl=corner(P,N,SW,T,U,UV)
legtri=isleg[T[:,0]]
sh0=sel(cl,~legtri);aw=armw(sh0['W']);shirt=clip(sh0,lambda p:np.where(aw>.35,CUT-along(p),1.));shorts=clip(sel(cl,legtri),lambda p:p[:,1]-hem)
Ps,Ws,Ts,Us,UVs,dels=fit('proxies/shoes_shoes05.pack');shoes=corner(Ps,normals(Ps,Ts),Ws,Ts,Us,UVs)
gone=np.zeros(len(V),bool);gone[dele]=True;gone[V[:,1]<hem+.5]=False
legs=(W[:,[BONES.index(b+s) for b in('thigh','shin') for s in'LR']].sum(1)>.4);gone&=~(legs&(V[:,1]<hem+.5));shoe=np.zeros(len(V),bool);shoe[dels]=True;gone|=shoe&(V[:,1]<Ps[:,1].max()-.6)
gone&=~((armw(W)>.6)&(along(V)>CUT-.16))
body=corner(V,BN,W,bt,bu,VT);body=sel(body,~gone[bt].any(1))
sk_=corner(V+BN*.045,BN,W,bt,bu,VT);sg=np.zeros(len(V),bool);sg[dels]=True
socks=clip(sel(sk_,(~sg[bt].all(1))&(V[bt][:,:,1].max(1)<knee-.3)),lambda p:sock-p[:,1])
def simple(f):P,SW,T,U,UV,_=fit(f);return corner(P,normals(P,T),SW,T,U,UV)
hair=simple('proxies/hair_short02.pack');eyes=simple('proxies/eyes_low-poly.pack');brow=simple('proxies/eyebrows_eyebrow001.pack');lash=simple('proxies/eyelashes_eyelashes01.pack')
# --- textures
def webp(im,q=82):b=io.BytesIO();im.save(b,'WEBP',quality=q,method=6);return b.getvalue()
tx=lambda n:Image.open(AS+'textures/'+n)
c=np.asarray(tx('outfit_male_casualsuit02.jpg').convert('RGB').resize((1024,1024))).astype(int)
orange=(c[...,0]>c[...,2]+30);yy,xx=np.mgrid[0:1024,0:1024]
logo=(xx>490)&(xx<700)&(yy>40)&(yy<240)
acc=np.asarray(Image.fromarray(((orange&~logo&(yy<900))*255).astype('u1')).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.2)))[...,None]/255.
kit=np.ones((1024,1024,3))*np.array([226,230,238]);kit=kit*(1-acc)+np.array([255,138,31])*acc
sh=np.asarray(tx('outfit_shoes05.jpg').convert('RGB').resize((512,512))).astype(float);lum=sh.mean(-1,keepdims=True);sat=(sh.max(-1)-sh.min(-1))[...,None]>45;sh=np.where(sat,np.array([255,138,31])*np.clip(lum/110,.3,1),lum+(sh-lum)*.15)
# the shoe mesh carries its own sock: paint that part white
from PIL import ImageDraw
im=Image.fromarray(sh.clip(0,255).astype('u1'));dr=ImageDraw.Draw(im)
for tr in shoes['T']:
    if shoes['P'][tr][:,1].min()>ank+.25:
        q=[(float(u*512),float((1-v)*512)) for u,v in shoes['UV'][tr]];dr.polygon(q,fill=(236,238,242),outline=(236,238,242))
sh=np.asarray(im).astype(float)
IM={'skin':webp(tx('skin_young_caucasian_male.jpg').convert('RGB').resize((1024,1024)),80),'kit':webp(Image.fromarray(kit.astype('u1')).resize((512,512)),85),'kitn':webp(tx('outfit_male_casualsuit02_normal.jpg').convert('RGB').resize((1024,1024)),78),'shoe':webp(Image.fromarray(sh.clip(0,255).astype('u1'))),'hair':webp(tx('hair_short02.png').convert('RGBA').resize((1024,1024)),80),'eye':webp(tx('eyes_brown.png').convert('RGBA').resize((256,256))),'brow':webp(tx('eyebrows_eyebrow001.png').convert('RGBA').resize((256,256))),'lash':webp(tx('eyelashes_eyelashes01.png').convert('RGBA').resize((256,256)))}
print({k:len(v) for k,v in IM.items()})
parts=[('body',body,'skin',None,'OPAQUE',.6,None),('shirt',shirt,'kit','kitn','OPAQUE',.85,None),('shorts',shorts,None,'kitn','OPAQUE',.9,[.018,.030,.058,1]),('shoes',shoes,'shoe',None,'OPAQUE',.6,None),('hair',hair,'hair',None,'MASK',.7,None),('eyes',eyes,'eye',None,'MASK',.15,None),('brows',brow,'brow',None,'MASK',.8,None),('lashes',lash,'lash',None,'MASK',.8,None)]
# --- the plain figure with the grid: low-poly body, one Catmull-Clark step
import sys
MAN=len(sys.argv)>1 and sys.argv[1]=='man'
if MAN:
    m_,a_=pack('proxies/body_male1591.pack');r=a_['refs'].reshape(-1,3);w_=a_['weights'].reshape(-1,3).astype(float);sc=np.array([abs(V0[p[0]][i]-V0[p[1]][i])/p[2] for i,p in enumerate(m_['scale'])]) if 'scale' in m_ else 1
    Pm=(V[r]*w_[...,None]).sum(1)+a_['offsets'].reshape(-1,3)*sc;ww=np.clip(w_,0,None);ww/=ww.sum(1,keepdims=True);Wm=(W[r]*ww[...,None]).sum(1)
    Q=a_['faceVerts'].reshape(-1,4).astype(int);Q=[list(q[:n]) for q,n in zip(Q,a_['faceSizes'])]
    from scipy.sparse.csgraph import connected_components as cc_
    E=np.array([(f[i],f[(i+1)%len(f)]) for f in Q for i in range(len(f))]);_,lb=cc_(coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(len(Pm),len(Pm))),False);print('man pieces',np.bincount(lb))
    for it in range(1):
        X=np.c_[Pm,Wm];n=len(X);fp=np.array([X[f].mean(0) for f in Q]);ed={}
        for fi,f in enumerate(Q):
            for i in range(len(f)):ed.setdefault(tuple(sorted((f[i],f[(i+1)%len(f)]))),[]).append(fi)
        ek=list(ed);ei={e:i for i,e in enumerate(ek)};ep=np.array([(X[a]+X[b]+fp[ed[(a,b)][0]]+fp[ed[(a,b)][1]])/4 if len(ed[(a,b)])==2 else (X[a]+X[b])/2 for a,b in ek])
        Fs=np.zeros_like(X);nf=np.zeros(n);Rs=np.zeros_like(X);ne=np.zeros(n);bd=[[] for _ in range(n)]
        for fi,f in enumerate(Q):
            for v in f:Fs[v]+=fp[fi];nf[v]+=1
        for a,b in ek:
            md=(X[a]+X[b])/2
            for v in(a,b):Rs[v]+=md;ne[v]+=1
            if len(ed[(a,b)])==1:bd[a].append(md);bd[b].append(md)
        nf=np.maximum(nf,1)[:,None];Y=(Fs/nf+2*Rs/np.maximum(ne,1)[:,None]+(nf-3)*X)/nf
        for v in range(n):
            if bd[v]:Y[v]=(X[v]*6+sum(bd[v][:2]))/8 if len(bd[v])>=2 else X[v]
        E0=n;F0=n+len(ep);NQ=[]
        for fi,f in enumerate(Q):
            k=len(f)
            for i in range(k):NQ.append([f[i],E0+ei[tuple(sorted((f[i],f[(i+1)%k])))],F0+fi,E0+ei[tuple(sorted((f[i-1],f[i])))]])
        X=np.r_[Y,ep,fp];Pm=X[:,:3];Wm=np.clip(X[:,3:],0,None);Wm/=Wm.sum(1,keepdims=True);Q=NQ
    Q=np.array(Q);Tm=np.r_[Q[:,:3],Q[:,[0,2,3]]];Nm=normals(Pm,Tm);k=len(Q);ix=np.arange(k*4).reshape(-1,4)
    man=dict(P=Pm[Q].reshape(-1,3),N=Nm[Q].reshape(-1,3),W=Wm[Q].reshape(-1,Wm.shape[1]),UV=np.tile([[0,1],[1,1],[1,0],[0,0]],(k,1)).astype(float),T=np.r_[ix[:,:3],ix[:,[0,2,3]]])
    cy=Pm[Q].mean(1)[:,1];cw=Wm[Q].mean(1);armq=armw(cw)
    kit_=((cy>hem)&(cy<hip+1.0)&(armq<.2))|(cy<ank+.35)
    man['C']=np.repeat(np.where(kit_[:,None],[38,40,58,255],[255,255,255,255]),4,0).astype('u1')
    ground0=shoes['P'][:,1].min();man['P'][:,1]-=man['P'][:,1].min()-ground0
    parts=[('man',man,None,None,'OPAQUE',.6,None)];IM={}
# --- GLB
S=.0924;ground=min(shoes['P'][:,1].min(),1e9);off=np.array([0,-ground,-J['hips'][2]])
buf=bytearray();bv=[];ac=[]
def view(b,t=None):
    while len(buf)%4:buf.append(0)
    bv.append(dict(buffer=0,byteOffset=len(buf),byteLength=len(b),**({'target':t} if t else {})));buf.extend(b);return len(bv)-1
def acc_(a,ct,ty,norm=False,t=34962,mm=False):
    d=dict(bufferView=view(a.tobytes(),t),componentType=ct,count=len(a),type=ty)
    if norm:d['normalized']=True
    if mm:d['min']=a.min(0).tolist();d['max']=a.max(0).tolist()
    ac.append(d);return len(ac)-1
names=list(IM);images=[dict(name=k,mimeType='image/webp',bufferView=view(IM[k])) for k in names]
tex=[dict(sampler=0,extensions={'EXT_texture_webp':{'source':i}}) for i in range(len(names))]
meshes=[];mats=[];nodes=[]
for nm,m,t,nt,al,ro,co in parts:
    n=len(m['P']);o=np.argsort(-m['W'],1)[:,:4];w=np.take_along_axis(m['W'],o,1);w/=w.sum(1,keepdims=True)
    q=np.floor(w*255).astype(int);q[:,0]+=255-q.sum(1)
    at=dict(POSITION=acc_(((m['P']+off)*S).astype('<f4'),5126,'VEC3',mm=True),
      NORMAL=acc_(np.c_[np.round(m['N']/np.maximum(np.linalg.norm(m['N'],axis=1,keepdims=True),1e-9)*127),np.zeros(n)].astype('i1'),5120,'VEC3',True),
      TEXCOORD_0=acc_((np.c_[m['UV'][:,0],1-m['UV'][:,1]]).astype('<f4'),5126,'VEC2'),
      JOINTS_0=acc_(np.where(q>0,o,0).astype('u1'),5121,'VEC4'),WEIGHTS_0=acc_(q.astype('u1'),5121,'VEC4',True))
    if 'C' in m:at['COLOR_0']=acc_(m['C'],5121,'VEC4',True)
    bv[ac[at['NORMAL']]['bufferView']]['byteStride']=4
    pbr=dict(metallicFactor=0,roughnessFactor=ro)
    if t:pbr['baseColorTexture']={'index':names.index(t)}
    if co:pbr['baseColorFactor']=co
    mt=dict(name=nm,pbrMetallicRoughness=pbr,alphaMode=al,doubleSided=nm in('shorts','shirt','hair','brows','lashes','socks'))
    if al=='MASK':mt['alphaCutoff']=.35 if nm!='eyes' else .1
    if nt:mt['normalTexture']={'index':names.index(nt),'scale':1.0 if nm=='shirt' else .7}
    mats.append(mt);meshes.append(dict(name=nm,primitives=[dict(attributes=at,indices=acc_(m['T'].astype('<u2').ravel(),5123,'SCALAR',t=34963),material=len(mats)-1)]))
    print(nm,n,len(m['T']))
    assert n<65536
B0=len(parts);nodes=[dict(name=p[0],mesh=i,skin=0) for i,p in enumerate(parts)]
w=lambda b:(J[b]+off)*S
for b in BONES:nodes.append(dict(name=b,translation=(w(b)-(w(PAR[b]) if PAR[b] else 0)).tolist(),**({'children':[B0+BONES.index(c) for c in BONES if PAR[c]==b]} if any(PAR[c]==b for c in BONES) else {})))
ibm=np.array([np.array([[1,0,0,-w(b)[0]],[0,1,0,-w(b)[1]],[0,0,1,-w(b)[2]],[0,0,0,1]]).T.ravel() for b in BONES]).astype('<f4')
js=dict(asset=dict(version='2.0',generator='technique app',copyright='MakeHuman assets, CC0'),**({} if MAN else dict(extensionsUsed=['EXT_texture_webp'],extensionsRequired=['EXT_texture_webp'])),scene=0,scenes=[dict(nodes=list(range(B0))+[B0])],nodes=nodes,meshes=meshes,materials=mats,images=images,textures=tex,samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=10497)],skins=[dict(joints=[B0+i for i in range(len(BONES))],inverseBindMatrices=acc_(ibm,5126,'MAT4',t=None),skeleton=B0)],accessors=ac,bufferViews=bv,extras=dict(hands=info,toe=((J['toeR']-J['footR'])*S).tolist(),height=float((V[:13380,1].max()-ground)*S)))
while len(buf)%4:buf.append(0)
for k_ in('images','textures','samplers'):
    if not js[k_] or MAN:js.pop(k_,None)
js['buffers']=[dict(byteLength=len(buf))];h=json.dumps(js,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
open('man.glb' if MAN else 'player.glb','wb').write(struct.pack('<4sIIII',b'glTF',2,20+len(h)+8+len(buf),len(h),0x4E4F534A)+h+struct.pack('<II',len(buf),0x004E4942)+buf)
print('glb',20+len(h)+8+len(buf),js['extras']['height'])
