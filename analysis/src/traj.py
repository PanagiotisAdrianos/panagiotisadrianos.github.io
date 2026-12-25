import json,numpy as np
from scipy.optimize import least_squares
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
B=json.load(open('body.json'));G=json.load(open('grid.json'));g=G['grid'];L1,L2=G['L'];N=60;t=np.array([x['t'] for x in g]);T=np.array(B['T'])
S,D,X0,Y0,CAM,EDGE=324,3.4,205,336,1.12,.95
off=np.array(B['off']);offi=np.stack([np.interp(t,T,off[:,k],) for k in range(3)],1);offi=gaussian_filter1d(offi,2,axis=0,mode='wrap')
def proj(p):q=p+offi;k=S*D/(D+EDGE-q[:,2]);return np.stack([X0+q[:,0]*k,Y0-(q[:,1]-CAM)*k-(CAM-.76)*S],1)
obs=(t<=7.62)
val=lambda d:np.array([d[str(x) if x%1 else str(int(x))] if (str(x) in d) else d[repr(x)] for x in T],float)
pch=lambda y:CubicSpline(T,y)(np.clip(t,T[0],T[-1]))
fzk=dict(zip(B['T'],[.12,-.10,-.22,-.16,.04,.24,.33,.34,.30,.29,.33,.36,.36]));fz=pch(np.array([fzk[x] for x in B['T']]))
nrm=lambda a:a/np.linalg.norm(a,axis=1,keepdims=True)
def solve(side,E2,W2,ang,fz,shoulder,ini):
    s=shoulder
    def unpack(x):x=x.reshape(N,6);return nrm(x[:,:3]),nrm(x[:,3:])
    d2=lambda a:a-0.5*(np.roll(a,1,0)+np.roll(a,-1,0))
    def f(x):
        u,v=unpack(x);E=s+u*L1;H=E+v*L2;r=[]
        r+=[((proj(E)-E2)[obs]/7).ravel(),((proj(H)-W2)[obs]/7).ravel()]
        if ang is not None:a=180-np.degrees(np.arccos(np.clip((u*v).sum(1),-1,1)));r.append((a-ang)[obs]/6)
        r.append((H[:,2]-g_mid[:,2]-fz)[obs]/.12)
        for w,k in((u,26),(v,22)):r.append((d2(w)*k).ravel());d=d2(w);r.append(((d-0.5*(np.roll(d,1,0)+np.roll(d,-1,0)))*k*1.5).ravel())
        h=H-g_mid;r.append((d2(h)*40).ravel())
        X=x.reshape(N,6);r+=[(np.linalg.norm(X[:,:3],axis=1)-1)*2,(np.linalg.norm(X[:,3:],axis=1)-1)*2]
        return np.concatenate(r)
    from scipy.sparse import lil_matrix
    b=least_squares(f,ini.ravel(),method='trf',max_nfev=60);u,v=unpack(b.x)
    a=180-np.degrees(np.arccos(np.clip((u*v).sum(1),-1,1)));pe=np.linalg.norm(proj(s+u*L1+v*L2)-W2,axis=1)[obs];print(side,'cost',round(b.cost,1),'wrist err px max/med',pe.max().round(1),np.median(pe).round(1));return u,v,a
R=np.array([x['R'] for x in g]);Lh=np.array([x['L'] for x in g]);g_mid=(R+Lh)/2
key=lambda d:np.array([d[k] for k in sorted(d,key=float)],float)
out={}
lk=key(B['left2']);li=np.stack([pch(lk[:,i]) for i in range(4)],1)
ini=np.tile([.35,-.8,.2,-.4,-.2,.8],(N,1)).astype(float)
Lu,Lv,_=solve('left',li[:,:2],li[:,2:],None,np.full(N,.28),Lh,ini)
for kind in('power','control'):
    A=key(B['arm'][kind]);a=pch(key(B['ang'][kind]));Ai=np.stack([pch(A[:,i]) for i in range(4)],1)
    ini=np.zeros((N,6))
    for i in range(N):   # start: down and back in the backswing, out to the side at contact, folded in front at the end
        q=np.interp(t[i],[2.4,3.8,4.9,5.8,7.5,8.4],[0,1,2,3,4,5]);K=np.array([[-.3,-.9,0,-.4,-.7,.4],[-.2,-.8,-.5,-.3,-.8,-.4],[-.8,-.4,.3,-.7,-.1,.6],[-.6,0,.7,.7,.7,0],[-.3,-.8,.4,0,.1,.9],[-.3,-.9,0,-.4,-.7,.4]]);j=min(int(q),4);ini[i]=K[j]*(1-q+j)+K[j+1]*(q-j)
    u,v,an=solve(kind,Ai[:,:2],Ai[:,2:],a,fz,R,ini)
    print(' angle fit err',np.abs(an-a)[obs].max().round(1),'deg/sample max',np.degrees(np.arccos(np.clip((u*np.roll(u,1,0)).sum(1),-1,1))).max().round(1),np.degrees(np.arccos(np.clip((v*np.roll(v,1,0)).sum(1),-1,1))).max().round(1));out[kind]=(u,v,an)
# --- keys, every 0.15 s of video
flip=lambda a:np.stack([-a[:,0],a[:,1],a[:,2]],1)
def smooth(a,s=1.2):return gaussian_filter1d(np.asarray(a,float),s,axis=0,mode='wrap')
def rack(kind,name):
    K=[k[name] for k in B['keys'][kind]];Tt=list(T)+[T[0]+6];K=np.array(K+[K[0]]);c=CubicSpline(Tt,K,bc_type='periodic');return nrm(smooth(c(np.where(t<T[0],t+6,t)),1.5))
def body(name):
    K=np.array([k[name] for k in B['keys']['power']],float);c=CubicSpline(list(T)+[T[0]+6],np.append(K,K[0]),bc_type='periodic');return smooth(c(np.where(t<T[0],t+6,t)),1)
KE={}
for kind in out:
    u,v,_=out[kind];cols=dict(w=body('w'),heel=np.maximum(0,body('heel')),look=body('look'),shYaw=body('shYaw'),lean=body('lean'),side=body('side'),hipYaw=body('hipYaw'),ua=flip(u),fa=flip(v),ul=flip(Lu),fl=flip(Lv),palm=rack(kind,'palm'),tip=rack(kind,'tip'))
    KE[kind]=[{'t':round(float(t[i]),2),**{k:(np.round(c[i],3).tolist() if c.ndim>1 else round(float(c[i]),2)) for k,c in cols.items()}} for i in range(0,N,2)]
PH={'power':[2.4,3.8,4.95,5.95,7.35,8.4],'control':[2.4,3.8,4.83,5.95,7.35,8.4]}
open('motion.js','w').write("// Measured from the coach's reference stroke (t in seconds of the video), solved as one continuous movement.\n// Angles in degrees, + to the player's right. Directions are [right, up, towards the table]:\n// ua/fa upper arm and forearm of the racket hand, ul/fl of the free hand, palm and tip for the racket.\nexport const PHASE_T = "+json.dumps(PH)+";\nexport const KEYS = {\n"+",\n".join(f"  {k}: [\n"+",\n".join('    '+json.dumps(o) for o in v)+",\n  ]" for k,v in KE.items())+",\n};\n")
