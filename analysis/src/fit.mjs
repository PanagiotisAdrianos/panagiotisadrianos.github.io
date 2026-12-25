// Fits the 3D body to the joints measured in the reference video (front view)
import fs from 'fs';import {Bone,Group,Vector3} from 'three';import {Player} from './src.js';
const d=fs.readFileSync('build/player.glb'),J=JSON.parse(d.subarray(20,20+d.readUInt32LE(12)).toString());
const bn=J.nodes.map(n=>{const b=n.mesh===undefined?new Bone():new Group();b.name=n.name;if(n.translation)b.position.set(...n.translation);return b});J.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>bn[i].add(bn[c])));
const root=new Group();J.scenes[0].nodes.forEach(i=>root.add(bn[i]));const P=new Player({scene:root,parser:{json:J}});
const mp=JSON.parse(fs.readFileSync('../ref/p.json'));
// tile pixels (half size). Camera across the table, a little above it.
const S=324,D=3.4,X0=205,Y0=336,CAM=1.12,EDGE=.95;const proj=(p,o)=>{const dz=D+EDGE-(p.z+o[2]);const k=S*D/dz;return[X0-0-(-(p.x+o[0]))*k*1, Y0-(p.y+o[1]-CAM)*k-(CAM-.76)*S]};
// model x = player's left = image right
const T=[2.5,3.17,3.83,4.17,4.5,4.83,5.17,5.5,5.83,6.17,6.83,7.17,7.5];
const arm={power:{2.5:[196,272,168,318],3.17:[210,270,193,305],3.83:[211,275,195,312],4.17:[202,263,175,305],4.5:[180,268,132,305],4.83:[168,253,108,275],5.17:[165,233,100,227],5.5:[177,216,172,170],5.83:[197,210,240,160],6.17:[215,214,272,166],6.83:[222,242,262,192],7.17:[212,254,232,225],7.5:[197,252,202,262]},
control:{2.5:[194,273,163,318],3.17:[208,270,183,305],3.83:[209,268,180,305],4.17:[202,267,150,303],4.5:[186,266,130,280],4.83:[180,254,128,248],5.17:[176,243,143,205],5.5:[182,228,200,170],5.83:[202,218,245,165],6.17:[213,226,270,175],6.83:[222,245,265,195],7.17:[210,253,235,222],7.5:[201,254,207,254]}};
const ang={power:{2.5:158,3.17:153,3.83:150,4.17:149,4.5:145,4.83:132,5.17:121,5.5:88,5.83:52,6.17:45,6.83:45,7.17:50,7.5:75},control:{2.5:117,3.17:123,3.83:125,4.17:116,4.5:105,4.83:92,5.17:76,5.5:52,5.83:42,6.17:42,6.83:42,7.17:48,7.5:62}};
const left={5.83:[322,235,350,250],6.17:[335,232,357,250]};
// how far in front of the shoulders the wrist is (rough, the elbow angle settles the rest)
const fz={2.5:.10,3.17:-.12,3.83:-.20,4.17:-.12,4.5:.08,4.83:.25,5.17:.34,5.5:.34,5.83:.30,6.17:.30,6.83:.34,7.17:.36,7.5:.36};
const yaw0={2.5:38,3.17:58,3.83:68,4.17:60,4.5:42,4.83:18,5.17:2,5.5:-6,5.83:-16,6.17:-20,6.83:-10,7.17:-2,7.5:4};
const lean0={2.5:29,3.17:32,3.83:33,4.17:32,4.5:30,4.83:26,5.17:21,5.5:17,5.83:15,6.17:15,6.83:18,7.17:22,7.5:24};
const look={2.5:14,3.17:28,3.83:36,4.17:34,4.5:30,4.83:28,5.17:26,5.5:18,5.83:9,6.17:3,6.83:0,7.17:0,7.5:2};
const heel={5.17:6,5.5:12,5.83:16,6.17:14,6.83:6},w={2.5:.50,3.17:.45,3.83:.43,4.17:.45,4.5:.50,4.83:.58,5.17:.62,5.5:.64,5.83:.65,6.17:.64,6.83:.60,7.17:.57,7.5:.55};
const R=Math.PI/180,mk=(x,t)=>({w:w[t],heel:heel[t]||0,look:look[t],knee:135,shYaw:x[0],lean:x[1],side:x[2],hipYaw:x[3],hand:[x[4],x[5],x[6]],elbow:[x[7],x[8],x[9]],free:[x[10],x[11],x[12]],freeEl:[x[13],x[14],x[15]],palm:[-.5,-.5,.6],tip:[.5,.5,.5]});
function res(x,t,kind,body){const p=mk(x,t);P.pose(p);const o=[x[16],x[17],x[18]],g=n=>P.pos(n),r=[];const f=mp[Math.round(t*30)],q=i=>[f[i][0]/2,f[i][1]/2];
 const put=(a,b,w)=>{r.push((a[0]-b[0])*w/6,(a[1]-b[1])*w/6)};
 let rs=q(12),ls=q(11),m=[(rs[0]+ls[0])/2,(rs[1]+ls[1])/2],ex=1.22;rs=rs.map((v,i)=>m[i]+(v-m[i])*ex);ls=ls.map((v,i)=>m[i]+(v-m[i])*ex);
 const RS=g('uarmR'),LS=g('uarmL'),A=arm[kind][t],Lk=left[t]||[...q(13),...q(15)];
 put(proj(RS,o),rs,1.2);put(proj(LS,o),ls,1.2);put(proj(g('farmR'),o),A.slice(0,2),1.3);put(proj(g('handR'),o),A.slice(2),1.5);put(proj(g('farmL'),o),Lk.slice(0,2),1);put(proj(g('handL'),o),Lk.slice(2),1);
 const hd=g('head');hd.y+=.07;const e=q(7),e2=q(8);put(proj(hd,o),[(e[0]+e2[0])/2,(e[1]+e2[1])/2],.7);
 const hp=g('thighR').add(g('thighL')).multiplyScalar(.5),hx=268+12*Math.min(1,Math.max(0,yaw0[t]/68));put(proj(hp,o),[hx,322],.9);
 const E=g('farmR'),a=RS.clone().sub(E).angleTo(g('handR').sub(E))/R;r.push((a-ang[kind][t])/5);
 r.push((x[0]-yaw0[t])/9,(x[1]-lean0[t])/2.5,x[2]/14,(x[3]-x[0]*.55)/6,(x[6]-fz[t])/.09,(x[12]-.28)/.12,(x[16]-.2)/.08,x[17]/.1,x[18]/.12);
 [[.45,-.75,-.45]].forEach(v=>v.forEach((c,i)=>r.push((x[7+i]-c)/1.0)));[-.75,-.6,-.2].forEach((c,i)=>r.push((x[13+i]-c)/.8));
 if(body)for(const i of[0,1,2,3,10,11,12,13,14,15,16,17,18])r.push((x[i]-body[i])*(i<4?2:30));
 return r}
function lm(f,x){let l=.1,r=f(x),c=r.reduce((a,b)=>a+b*b,0);for(let it=0;it<60;it++){const n=x.length,Jc=[];for(let i=0;i<n;i++){const h=i<4?.05:.002,y=x.slice();y[i]+=h;const q=f(y);Jc.push(q.map((v,k)=>(v-r[k])/h))}
 const A=Jc.map((a,i)=>Jc.map((b,j)=>a.reduce((s,v,k)=>s+v*b[k],0))),g=Jc.map(a=>a.reduce((s,v,k)=>s+v*r[k],0));let ok=0;for(let t=0;t<8;t++){const M=A.map((a,i)=>[...a.map((v,j)=>i==j?v*(1+l)+1e-9:v),-g[i]]);for(let i=0;i<n;i++){let p=i;for(let k=i;k<n;k++)if(Math.abs(M[k][i])>Math.abs(M[p][i]))p=k;[M[i],M[p]]=[M[p],M[i]];for(let k=0;k<n;k++)if(k!=i){const q=M[k][i]/M[i][i];for(let j=i;j<=n;j++)M[k][j]-=q*M[i][j]}}
 const y=x.map((v,i)=>v+M[i][n]/M[i][i]),q=f(y),e=q.reduce((a,b)=>a+b*b,0);if(e<c){const dc=c-e;x=y;r=q;c=e;l*=.4;ok=dc>1e-5;break}l*=4}if(!ok)break}return[x,c,r]}
// racket attitude, read off the frames: palm normal and blade direction as [right, up, towards table]
const rk={power:{2.5:[[.3,-.8,.5],[.85,-.35,.1]],3.17:[[.4,-.8,.4],[.7,-.5,-.4]],3.83:[[.35,-.85,.4],[.75,-.35,-.5]],4.17:[[.1,-.88,.45],[.95,-.15,-.2]],4.5:[[0,-.86,.5],[1,0,.1]],4.83:[[-.02,-.72,.69],[1,.08,.15]],5.17:[[-.1,-.35,.93],[.72,.66,.2]],5.5:[[-.55,-.2,.8],[-.2,.96,.12]],5.83:[[-.86,-.48,.2],[-.45,.86,.2]],6.17:[[-.88,-.42,-.1],[-.38,.9,.2]],6.83:[[-.93,-.3,.05],[-.32,.9,.28]],7.17:[[-.93,-.3,.15],[-.3,.85,.42]],7.5:[[-.9,-.3,.3],[-.2,.7,.68]]},
control:{}};
rk.control={...rk.power,4.17:[[.05,-.86,.5],[.98,0,-.1]],4.5:[[0,-.72,.69],[1,.1,.1]],4.83:[[-.05,-.42,.9],[.9,.42,.12]],5.17:[[-.2,-.2,.96],[.08,.98,.15]],5.5:[[-.75,-.35,.55],[-.32,.92,.2]]};
const out={},full={};
const nm=a=>{const l=Math.hypot(...a);return a.map(v=>+(v/l).toFixed(3))};
for(const kind of['power','control']){full[kind]=[];out[kind]=[];let i=0;for(const t of T){const x0=[yaw0[t],lean0[t],5,yaw0[t]*.55,.3,-.3,fz[t],.45,-.75,-.45,-.15,-.35,.28,-.75,-.6,-.2,0,0,0];const body=kind=='control'?full.power[i][0]:null;
 const s=lm(x=>res(x,t,kind,body),x0);full[kind].push(s);i++;const x=s[0],p=mk(x,t);delete p.knee;
 out[kind].push({t,w:p.w,heel:p.heel,look:p.look,shYaw:+x[0].toFixed(1),lean:+x[1].toFixed(1),side:+x[2].toFixed(1),hipYaw:+x[3].toFixed(1),hand:p.hand.map(v=>+v.toFixed(3)),elbow:nm(p.elbow),palm:nm(rk[kind][t][0]),tip:nm(rk[kind][t][1]),free:p.free.map(v=>+v.toFixed(3)),freeEl:nm(p.freeEl)});
 const px=s[2].slice(0,16).map((v,k)=>Math.abs(v)*6);console.log(kind,t,'cost',s[1].toFixed(1),'maxpx',Math.max(...px).toFixed(0),'yaw',x[0].toFixed(0),'hip',x[3].toFixed(0),'lean',x[1].toFixed(0),'side',x[2].toFixed(0),'hand',x.slice(4,7).map(v=>v.toFixed(2)).join(),'off',x.slice(16).map(v=>v.toFixed(2)).join())}}
// 5 phases: ready, back, contact, follow, recover, and the end of the loop
fs.writeFileSync('motion.js',`// Measured from the coach's reference stroke, one entry per moment of the video (t in its seconds).\n// Angles in degrees, + to the player's right; positions from the middle of the shoulders as [right, up, towards table].\nexport const PHASE_T = ${JSON.stringify({power:[2.3,3.83,4.95,5.95,7.35,8.05],control:[2.3,3.83,4.83,5.95,7.35,8.05]})};\nexport const KEYS = {\n${Object.entries(out).map(([k,v])=>`  ${k}: [\n${v.map(o=>'    '+JSON.stringify(o)).join(',\n')},\n  ]`).join(',\n')},\n};\n`);

fs.writeFileSync('body.json',JSON.stringify({arm,left,ang,T,off:full.power.map(f=>f[0].slice(16)),keys:out,left2:Object.fromEntries(T.map(t=>{const f=mp[Math.round(t*30)];return[t,left[t]||[...[13,15].flatMap(i=>[f[i][0]/2,f[i][1]/2])]]}))}));
