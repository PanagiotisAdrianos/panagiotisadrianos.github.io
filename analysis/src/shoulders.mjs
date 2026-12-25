// body pose on an even time grid, with the shoulder positions the arms start from
import fs from 'fs';import {Bone,Group} from 'three';import {Player,mix} from './src.js';import {PHASE_T} from './motion.js';
const d=fs.readFileSync('build/player.glb'),J=JSON.parse(d.subarray(20,20+d.readUInt32LE(12)).toString());
const bn=J.nodes.map(n=>{const b=n.mesh===undefined?new Bone():new Group();b.name=n.name;if(n.translation)b.position.set(...n.translation);return b});J.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>bn[i].add(bn[c])));
const root=new Group();J.scenes[0].nodes.forEach(i=>root.add(bn[i]));const P=new Player({scene:root,parser:{json:J}});
const T={ready:{knee:135},back:{knee:135},contact:{knee:135},follow:{knee:135},recover:{knee:135}};const S=PHASE_T.power,o=[];
for(let n=0;n<60;n++){let t=2.4+n*.1;const tt=Math.min(t,8.04);let i=0;while(i<4&&tt>=S[i+1])i++;const p=mix(i,(tt-S[i])/(S[i+1]-S[i]),T,'power');P.pose(p);o.push({t,p,R:P.pos('uarmR').toArray(),L:P.pos('uarmL').toArray()})}
fs.writeFileSync('grid.json',JSON.stringify({grid:o,L:[P.len('uarmR','farmR'),P.len('farmR','handR')]}));
