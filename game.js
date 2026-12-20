"use strict";
const $=id=>document.getElementById(id),AODL=window.AOD;
const FIREBASE_CONFIG={apiKey:"AIzaSyBrU_Lt25vXnw2q8wvHJX1IThhwiKIwXxk",authDomain:"anime-pixel-dungeon-b5a49.firebaseapp.com",projectId:"anime-pixel-dungeon-b5a49"};
let save=AODL.normalizeSave(JSON.parse(localStorage.getItem("aod_smash_save")||"null"));
let user=JSON.parse(localStorage.getItem("aod_smash_user")||"null");
let mode="loading",screen="home",diff=localStorage.getItem("aod_diff")||"medium",flip=localStorage.getItem("aod_flip")==="1";
let battle=null,keys={},touch={move:0,jump:false,attack:false,ability:false,shield:false,dodge:false,ult:false},joyVec={x:0,y:0};
let projectiles=[],particles=[],floaters=[],shake=0,last=performance.now(),menuT=0,online=null,pollTimer=0;
const canvas=$("game"),ctx=canvas.getContext("2d");
function persist(){localStorage.setItem("aod_smash_save",JSON.stringify(save));if(user)localStorage.setItem("aod_smash_user",JSON.stringify(user));syncProfileCard();cloudSave();}
function toast(m){const t=$("toast");t.textContent=m;t.style.display="block";clearTimeout(t._h);t._h=setTimeout(()=>t.style.display="none",2600);}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function resize(){canvas.width=innerWidth*devicePixelRatio;canvas.height=innerHeight*devicePixelRatio;}addEventListener("resize",resize);resize();
function view(){const s=Math.min(canvas.width/1280,canvas.height/720);return{s,ox:(canvas.width-1280*s)/2,oy:(canvas.height-720*s)/2};}
/* ---------- Rigged vector model (bones, no pictures) ---------- */
function seg(c,x1,y1,x2,y2,w,col){c.strokeStyle=col;c.lineWidth=w;c.lineCap="round";c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
/* limb with a thin dark underlay = clean cel outline, no extra detail */
function limb(c,a,b,w,col){seg(c,a.x,a.y,b.x,b.y,w+3,"rgba(15,18,32,.85)");seg(c,a.x,a.y,b.x,b.y,w,col);}
function joint(x,y,ang,len){return{x:x+Math.cos(ang)*len,y:y+Math.sin(ang)*len};}
function poseFor(p,t){
 const run=p.state==="run",air=!p.onGround&&p.state!=="spawn";
 let bob=p.state==="idle"?Math.sin(t*2.6)*1.6:run?Math.abs(Math.sin(t*11))*4:0;
 let lean=run?.16:air?.07:p.state==="hurt"?-.3:.04;
 let armF=.55,armB=2.35,legF=1.32,legB=1.82,elbowF=.5,elbowB=.4,kneeF=.18,kneeB=-.15;
 if(run){const s=Math.sin(t*11);armF=.55+s*.8;armB=2.35+s*.8;legF=1.57+s*.85;legB=1.57-s*.85;elbowF=.9;elbowB=.9;kneeF=.35+Math.max(0,-s)*.7;kneeB=.35+Math.max(0,s)*.7;}
 if(air){legF=.85;legB=2.05;armF=-.45;armB=2.7;kneeF=.55;kneeB=.25;}
 if(p.state==="attack"){const k=Math.sin(Math.min(1,(p.stateT?1-p.stateT/.32:1))*Math.PI);armF=.55-k*1.15;elbowF=.5-k*.55;armB=2.8;lean=.34;}
 if(p.state==="ability"){armF=-.75;armB=-.15;elbowF=.1;lean=.22;}
 if(p.state==="ult"){armF=-1.5;armB=-1.05;legF=.85;legB=2.05;lean=.12;}
 if(p.state==="victory"){armF=-1.55;armB=-1.95;bob=Math.abs(Math.sin(t*6))*8;}
 if(p.state==="shield"){armF=.1;armB=.5;legF=1.2;legB=1.95;}
 if(p.state==="dodge"){lean=.65;armF=1.15;armB=2.15;}
 if(p.state==="hurt"){armF=1.5;armB=2.9;}
 return{bob,lean,armF,armB,legF,legB,elbowF,elbowB,kneeF,kneeB};
}
/* eased pose blending so state changes flow instead of snapping */
const poseCache=new WeakMap();
function smoothPose(p,t){
 const target=poseFor(p,t),now=performance.now();
 if(!p||typeof p!=="object")return target;
 const prev=poseCache.get(p);
 if(!prev){poseCache.set(p,{pose:target,at:now});return target;}
 const dt=Math.min(.05,(now-prev.at)/1000),pose=AODL.poseBlend(prev.pose,target,1-Math.exp(-dt*16));
 poseCache.set(p,{pose,at:now});return pose;
}
function drawRigFallback(c,p,x,y,scale,t){
 const f=AODL.fighterById(p.id||p),face=p.face||1,pose=smoothPose(p,t),M=AODL.MODEL;
 c.save();c.translate(x,y-pose.bob*scale);c.scale(face*scale,scale);c.rotate(pose.lean*.2);
 if(p.transform>0){c.save();c.globalAlpha=.28+.14*Math.sin(t*16);c.fillStyle=f.accent;c.beginPath();c.ellipse(0,-112,46,112,0,0,7);c.fill();c.restore();}
 const hip={x:0,y:M.hipY},neck={x:6,y:M.neckY},head={x:10,y:M.headY};
 /* one clean coat tail behind (Sun God / Death only) */
 if(f.id==="sungod"||f.id==="death"){c.fillStyle=f.top;c.strokeStyle="rgba(15,18,32,.8)";c.lineWidth=2.5;c.beginPath();c.moveTo(-14,-150);c.quadraticCurveTo(-52,-110+Math.sin(t*5)*5,-58,-38);c.quadraticCurveTo(-34,-62,-16,-70);c.closePath();c.fill();c.stroke();}
 /* legs: long, baggy pants, simple feet */
 const kneeB=joint(hip.x-3,hip.y,pose.legB,M.thigh),footB=joint(kneeB.x,kneeB.y,pose.legB+pose.kneeB,M.shin);
 const kneeF=joint(hip.x+4,hip.y,pose.legF,M.thigh),footF=joint(kneeF.x,kneeF.y,pose.legF+pose.kneeF,M.shin);
 limb(c,{x:hip.x-3,y:hip.y},kneeB,16,f.pants);limb(c,kneeB,footB,13,f.pants);
 limb(c,{x:hip.x+4,y:hip.y},kneeF,17,f.pants);limb(c,kneeF,footF,14,f.pants);
 seg(c,footB.x,footB.y,footB.x+13,footB.y+2,7,f.skin);seg(c,footF.x,footF.y,footF.x+14,footF.y+2,7,f.skin);
 /* back arm */
 const sh={x:neck.x,y:neck.y+8};
 const elbB=joint(sh.x-4,sh.y,pose.armB,M.upperArm),handB=joint(elbB.x,elbB.y,pose.armB+pose.elbowB,M.foreArm);
 limb(c,{x:sh.x-4,y:sh.y},elbB,15,f.skin);limb(c,elbB,handB,13,f.skin);
 c.fillStyle=f.skin;c.beginPath();c.arc(handB.x,handB.y,9,0,7);c.fill();
 /* torso: broad shoulders, tapered waist, open coat over chest, one sash */
 c.fillStyle=f.skin;c.beginPath();c.moveTo(-16,-104);c.lineTo(20,-104);c.lineTo(26,-164);c.lineTo(-18,-166);c.closePath();c.fill();
 c.fillStyle=f.top;c.strokeStyle="rgba(15,18,32,.85)";c.lineWidth=2.5;
 c.beginPath();c.moveTo(-24,-100);c.lineTo(-6,-104);c.lineTo(2,-166);c.lineTo(-22,-168);c.closePath();c.fill();c.stroke();
 c.beginPath();c.moveTo(24,-100);c.lineTo(12,-104);c.lineTo(16,-166);c.lineTo(32,-164);c.closePath();c.fill();c.stroke();
 c.fillStyle=f.accent;c.fillRect(-20,-112,44,10);
 /* head: smaller vs body (tall read), simple face */
 c.fillStyle=f.skin;c.strokeStyle="rgba(15,18,32,.85)";c.lineWidth=2.5;
 c.beginPath();c.ellipse(head.x,head.y,M.headR,M.headR+3,0,0,7);c.fill();c.stroke();
 c.strokeStyle="#17213d";c.lineWidth=2.6;c.beginPath();c.moveTo(head.x+4,head.y-6);c.lineTo(head.x+13,head.y-4);c.stroke();
 c.fillStyle="#17213d";c.beginPath();c.ellipse(head.x+9,head.y+1,2.6,4.4,0,0,7);c.fill();
 c.strokeStyle="#7c3f2c";c.lineWidth=2.4;c.beginPath();c.arc(head.x+7,head.y+8,6,.2,2.4);c.stroke();
 if(f.id==="foxsage"){c.strokeStyle="rgba(122,72,44,.8)";c.lineWidth=1.8;for(let i=0;i<2;i++){c.beginPath();c.moveTo(head.x+1,head.y+6+i*4);c.lineTo(head.x+14,head.y+5+i*4);c.stroke();}}
 /* hair / headgear: few large clean shapes */
 c.fillStyle=f.hair;
 if(f.hairStyle==="hood"){c.beginPath();c.arc(head.x-3,head.y-3,22,Math.PI*.7,Math.PI*2.05);c.quadraticCurveTo(head.x+20,head.y+20,head.x+4,head.y+15);c.quadraticCurveTo(head.x-18,head.y+18,head.x-20,head.y-4);c.fill();}
 else if(f.hairStyle==="horns"){c.beginPath();c.moveTo(head.x-13,head.y-12);c.quadraticCurveTo(head.x-30,head.y-38,head.x-10,head.y-28);c.quadraticCurveTo(head.x-4,head.y-20,head.x-4,head.y-10);c.fill();c.beginPath();c.moveTo(head.x+13,head.y-14);c.quadraticCurveTo(head.x+28,head.y-40,head.x+21,head.y-17);c.fill();c.beginPath();c.arc(head.x,head.y-10,17,Math.PI,0);c.fill();}
 else{const spikes=f.hairStyle==="short"?4:6;for(let i=0;i<spikes;i++){const a=Math.PI+(i/(spikes-1))*Math.PI;c.beginPath();c.moveTo(head.x+Math.cos(a)*15,head.y-6+Math.sin(a)*11);c.lineTo(head.x+Math.cos(a)*30-8,head.y-24+Math.sin(a)*24);c.lineTo(head.x+Math.cos(a+.5)*15,head.y-7+Math.sin(a+.5)*11);c.fill();}
  if(f.hairStyle==="wild"){c.beginPath();c.moveTo(head.x-13,head.y-8);c.quadraticCurveTo(head.x-30,head.y+26,head.x-18,head.y+52);c.quadraticCurveTo(head.x-8,head.y+24,head.x-6,head.y-2);c.fill();}}
 if(f.hat){c.fillStyle="#e8c46a";c.strokeStyle="rgba(15,18,32,.8)";c.lineWidth=2;c.beginPath();c.ellipse(head.x-1,head.y-19,34,8,-.06,0,7);c.fill();c.stroke();c.fillStyle="#d9a441";c.beginPath();c.arc(head.x-1,head.y-21,17,Math.PI,0);c.fill();c.fillStyle="#c9332e";c.fillRect(head.x-18,head.y-24,34,5);}
 if(f.headband){c.fillStyle="#26365f";c.fillRect(head.x-17,head.y-16,35,8);c.fillStyle="#cbd5e1";c.fillRect(head.x+3,head.y-15,13,6);}
 /* front arm: muscular, fist */
 const elbF=joint(sh.x+6,sh.y,pose.armF,M.upperArm),handF=joint(elbF.x,elbF.y,pose.armF-pose.elbowF,M.foreArm);
 limb(c,{x:sh.x+6,y:sh.y},elbF,16,f.skin);limb(c,elbF,handF,14,f.skin);
 c.fillStyle=f.skin;c.strokeStyle="rgba(15,18,32,.85)";c.lineWidth=2;c.beginPath();c.arc(handF.x,handF.y,10,0,7);c.fill();c.stroke();
 if(f.sword){seg(c,handF.x,handF.y,handF.x+62,handF.y-24,6,"#e8fbff");seg(c,handF.x,handF.y,handF.x-11,handF.y+5,7,"#26365f");}
 if(f.scythe){seg(c,handF.x,handF.y,handF.x+20,handF.y-98,6,"#4b3226");c.strokeStyle="#e8fbff";c.lineWidth=7;c.beginPath();c.arc(handF.x+42,handF.y-98,40,Math.PI*.9,Math.PI*1.75);c.stroke();}
 if(p.shielding){c.strokeStyle="#7dd3fc";c.lineWidth=5;c.globalAlpha=.8;c.beginPath();c.arc(4,-112,82,0,7);c.stroke();c.globalAlpha=1;}
 c.restore();
}

/* ---------- Style 1 generated sprite sheets (Rizz pick #1) ---------- */
const ASSET_V="13",assetUrl=u=>u.includes("v="+ASSET_V)?u:u+(u.includes("?")?"&":"?")+"v="+ASSET_V;
const spriteImg=new Image();let spriteReady=false;spriteImg.onload=()=>{spriteReady=true;drawLoadLineup();syncProfileCard();};spriteImg.onerror=()=>{const el=$("loadText");if(el)el.textContent="Sprite failed to load — check connection and refresh.";};spriteImg.src=assetUrl(AODL.SPRITE.src);
const mapImgs={};for(const m of AODL.MAPS){const im=new Image();im.src=assetUrl(m.img);mapImgs[m.id]=im;}
function drawLoadLineup(){const cv=$("loadModels");if(!cv)return;const c=cv.getContext("2d");c.clearRect(0,0,cv.width,cv.height);AODL.FIGHTERS.forEach((f,i)=>drawFighter(c,{id:f.id,face:1,state:i%2?"victory":"idle",onGround:true},75+i*122,205,.72,1+i));}
const frameCache=new WeakMap();
function drawFighter(c,p,x,y,scale,t){
 const f=AODL.fighterById(p.id||p);
 if(!spriteReady||f.spriteRow<0){drawRigFallback(c,p,x,y,scale,t);if(f.artPending){c.save();c.font="900 11px system-ui";c.textAlign="center";c.fillStyle="#ffd166";c.strokeStyle="#0b1020";c.lineWidth=3;const yy=y-238*scale;c.strokeText("HD ART PENDING",x,yy);c.fillText("HD ART PENDING",x,yy);c.restore();}return;}
 const face=p.face||1,frame=AODL.spriteFrame(p.state,t),now=performance.now();
 let rec=(p&&typeof p==="object")?frameCache.get(p):null;
 if(rec&&rec.frame!==frame){rec.prev=rec.frame;rec.at=now;rec.frame=frame;}
 if(!rec){rec={frame,prev:frame,at:0};if(p&&typeof p==="object")frameCache.set(p,rec);}
 const fade=Math.min(1,(now-rec.at)/140);
 const bob=p.state==="idle"?Math.sin(t*2.6)*3:p.state==="run"?Math.abs(Math.sin(t*11))*6:p.state==="victory"?Math.abs(Math.sin(t*6))*8:0;
 const lean=p.state==="run"?.06:p.state==="hurt"?-.12:p.state==="attack"?.08:0;
 const squash=p.state==="land"?.94:1;
 const H=238*scale,W=H*AODL.SPRITE.cellW/AODL.SPRITE.cellH;
 c.save();c.translate(x,y-bob*scale);c.scale(face,1);c.rotate(lean*face);
 if(p.transform>0){c.save();c.globalAlpha=.3+.15*Math.sin(t*16);c.fillStyle=f.accent;c.beginPath();c.ellipse(0,-H*.48,W*.42,H*.52,0,0,7);c.fill();c.restore();}
 const drawFrame=(fr,alpha)=>{c.save();c.globalAlpha=alpha;c.imageSmoothingEnabled=true;c.drawImage(spriteImg,fr*AODL.SPRITE.cellW,f.spriteRow*AODL.SPRITE.cellH,AODL.SPRITE.cellW,AODL.SPRITE.cellH,-W/2,-H*squash,W,H*squash);c.restore();};
 if(rec.prev!==frame&&fade<1)drawFrame(rec.prev,1-fade);
 drawFrame(frame,fade<1?fade:1);
 if(p.shielding){c.strokeStyle="#7dd3fc";c.lineWidth=5;c.globalAlpha=.85;c.beginPath();c.arc(0,-H*.48,W*.48,0,7);c.stroke();}
 c.restore();
}
function drawMap(c,mapId,t){
 const m=AODL.MAPS.find(x=>x.id===mapId)||AODL.MAPS[0];
 const g=c.createLinearGradient(0,0,0,720);g.addColorStop(0,m.sky[0]);g.addColorStop(1,m.sky[1]);c.fillStyle=g;c.fillRect(0,0,1280,720);
 const bg=mapImgs[m.id];
 if(bg&&bg.complete&&bg.naturalWidth){const sc=Math.max(1280/bg.naturalWidth,720/bg.naturalHeight),bw=bg.naturalWidth*sc,bh=bg.naturalHeight*sc;c.drawImage(bg,(1280-bw)/2,(720-bh)/2,bw,bh);c.fillStyle="rgba(5,8,20,.18)";c.fillRect(0,0,1280,720);}
 c.fillStyle="rgba(255,255,255,.85)";c.beginPath();c.arc(1120,105,48,0,7);c.fill();
 c.fillStyle=m.far;for(let i=0;i<7;i++){const x=i*205-60,h=150+((i*67)%110);c.beginPath();c.moveTo(x,620);c.lineTo(x+120,620-h);c.lineTo(x+250,620);c.fill();}
 c.fillStyle="rgba(255,255,255,.28)";for(let i=0;i<8;i++){const x=((i*230+t*18)%1450)-80;c.beginPath();c.ellipse(x,90+(i%3)*55,72,22,0,0,7);c.fill();}
 for(const pl of AODL.WORLD.platforms){c.fillStyle="rgba(0,0,0,.35)";roundRect(c,pl.x+4,pl.y+8,pl.w,pl.h+16,12);c.fill();const pg=c.createLinearGradient(0,pl.y,0,pl.y+42);pg.addColorStop(0,"#3a4666");pg.addColorStop(1,"#141b30");c.fillStyle=pg;roundRect(c,pl.x,pl.y,pl.w,pl.h+16,12);c.fill();c.strokeStyle="rgba(255,255,255,.35)";c.lineWidth=2;c.stroke();c.fillStyle=m.trim;roundRect(c,pl.x,pl.y,pl.w,8,4);c.fill();}
}
function roundRect(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
function label(c,text,x,y,size,col){c.font=`900 ${size}px system-ui`;c.textAlign="center";c.lineWidth=5;c.strokeStyle="#0b1020";c.strokeText(text,x,y);c.fillStyle=col||"#fff";c.fillText(text,x,y);}

/* ---------- Battle ---------- */
function startBattle(opts={}){
 mode="battle";showOnly(null);$("hud").classList.remove("hidden");$("menu").classList.remove("show");$("screen").classList.remove("show");
 const foeId=opts.foe||AODL.FIGHTERS[Math.floor(Math.random()*AODL.FIGHTERS.length)].id;
 battle={p:AODL.makeFighter(save.fighter,470,1),e:AODL.makeFighter(foeId,810,-1),time:180,t:0,over:false,online:!!opts.online,host:opts.host!==false,room:opts.room||null,foeName:opts.foeName||"CPU "+AODL.DIFF[diff].label,foeRating:opts.foeRating||1200,ultCine:null,loading:1.6,announced:false,damageDealt:0};
 projectiles=[];particles=[];floaters=[];updateHud();announce("READY...");
 if(isStaff())showStaff(true);
}
function announce(s){$("announce").textContent=s;setTimeout(()=>{if($("announce").textContent===s)$("announce").textContent="";},1300);}
function inputForPlayer(){
 const inp={move:(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0)+Math.round(joyVec.x),jump:!!(keys.w||keys.arrowup||keys[" "]||touch.jump),attack:!!(keys.j||touch.attack),ability:!!(keys.k||touch.ability),shield:!!(keys.s||keys.arrowdown||touch.shield||joyVec.y>.65),dodge:!!(keys.l||keys.shift||touch.dodge),ult:!!(keys.u||touch.ult)};
 inp.move=AODL.clamp(inp.move,-1,1);return inp;
}
function clearTouch(){touch={move:0,jump:false,attack:false,ability:false,shield:false,dodge:false,ult:false};}
function tryAttack(att,def,isPlayer){
 if(att.atkCd>0||att.state==="hurt"||att.spawnT>0||att.respawn>0)return;
 att.atkCd=.34;att.state="attack";att.stateT=.24;
 const dx=def.x-att.x,dy=(def.y-90)-(att.y-90);
 if(Math.sign(dx)===att.face&&Math.abs(dx)<132&&Math.abs(dy)<105){
   const r=AODL.applyHit(att,def,7,att.face>0?-.28:Math.PI+.28,7.5);
   if(r.hit&&!r.shielded){hitFx(def,r.dmg);if(isPlayer){battle.damageDealt+=r.dmg;save.damage+=r.dmg;att.combo++;}else def.combo=0;}
 }
}
function tryAbility(att,def){
 if(att.atkCd>0||att.spawnT>0||att.respawn>0)return;att.atkCd=.75;att.state="ability";att.stateT=.32;
 projectiles.push({x:att.x+att.face*55,y:att.y-112,vx:att.face*760,vy:-40,owner:att,life:1.1,col:AODL.fighterById(att.id).accent,r:17});
}
function tryUlt(att,def,isPlayer){
 if(att.ult<100||battle.ultCine||att.spawnT>0)return;att.ult=0;att.state="ult";att.stateT=1.5;att.transform=8;
 battle.ultCine={att,def,t:0,hit:false,isPlayer,sx:att.x,sy:att.y};
 announce(AODL.fighterById(att.id).ult.toUpperCase());
 if(isPlayer)save.ults++;
}
function hitFx(p,dmg){shake=Math.min(14,4+dmg*.25);floaters.push({x:p.x,y:p.y-205,text:Math.round(dmg)+"%",t:1,col:"#ffd166"});for(let i=0;i<14;i++)particles.push({x:p.x,y:p.y-100,vx:(Math.random()-.5)*520,vy:(Math.random()-.7)*520,t:.55,col:"#fff"});}
function stepBattle(dt){
 if(!battle||battle.over)return;
 if(battle.loading>0){battle.loading-=dt;if(battle.loading<=0)announce("GO!");return;}
 battle.t+=dt;battle.time-=dt;if(battle.time<=0)return endBattle(battle.p.stocks>battle.e.stocks||(battle.p.stocks===battle.e.stocks&&battle.p.pct<battle.e.pct));
 const pin=inputForPlayer();
 let ein;
 if(battle.online&&!battle.host){sendGuestInput(pin);applySnapshot();return;}
 if(battle.online&&battle.host){ein=online?.guestInput||{move:0};}
 else ein=AODL.botInput(battle.e,battle.p,diff,battle.t);
 if(battle.ultCine){
   const u=battle.ultCine;u.t+=dt;const k=Math.min(1,u.t/1.45);
   if(k<.38){u.att.x=u.sx+(u.def.x-u.sx)*k*.25;u.att.y=u.sy-330*Math.sin(k/.38*Math.PI/2);}
   else if(k<.72){const q=(k-.38)/.34;u.att.x=u.sx+(u.def.x-u.sx)*(.25+.75*q);u.att.y=(u.sy-330)+(u.def.y-(u.sy-330))*q*q;}
   if(!u.hit&&k>=.72){u.hit=true;const r=AODL.applyHit(u.att,u.def,24,u.att.face>0?-.45:Math.PI+.45,13);if(r.hit){hitFx(u.def,r.dmg||24);if(u.isPlayer){battle.damageDealt+=r.dmg||0;save.damage+=r.dmg||0;}}shake=18;}
   if(k>=1){u.att.y=AODL.WORLD.floorY;u.att.vy=0;battle.ultCine=null;}
 }else{
   AODL.stepFighter(battle.p,pin,dt);AODL.stepFighter(battle.e,ein,dt);
   if(pin.attack)tryAttack(battle.p,battle.e,true);if(pin.ability)tryAbility(battle.p,battle.e);if(pin.ult)tryUlt(battle.p,battle.e,true);
   if(ein.attack)tryAttack(battle.e,battle.p,false);if(ein.ability)tryAbility(battle.e,battle.p);if(ein.ult)tryUlt(battle.e,battle.p,false);
 }
 for(const pr of projectiles){pr.x+=pr.vx*dt;pr.y+=pr.vy*dt;pr.vy+=260*dt;pr.life-=dt;const def=pr.owner===battle.p?battle.e:battle.p;
   if(Math.abs(pr.x-def.x)<48&&pr.y>def.y-190&&pr.y<def.y){const r=AODL.applyHit(pr.owner,def,9,pr.vx>0?-.2:Math.PI+.2,8.5);if(r.hit&&!r.shielded){hitFx(def,r.dmg);if(pr.owner===battle.p){battle.damageDealt+=r.dmg;save.damage+=r.dmg;}}pr.life=0;}}
 projectiles=projectiles.filter(p=>p.life>0);
 for(const p of[battle.p,battle.e])if(AODL.isBlast(p)&&p.respawn<=0){announce("KO!");shake=16;const dead=AODL.loseStock(p);if(p===battle.e)save.kills++;if(dead)return endBattle(p===battle.e);}
 clearTouch();updateHud();
 if(battle.online&&battle.host&&battle.t%0.12<dt)sendSnapshot();
}
function updateHud(){
 if(!battle)return;
 const card=(el,p,name)=>{el.innerHTML=`<div>${esc(name)} · ${esc(AODL.fighterById(p.id).name)}</div><b>${Math.floor(p.pct)}%</b> <span class="stocks">${"●".repeat(Math.max(0,p.stocks))}</span><div class="small">ULT ${Math.floor(p.ult)}% ${p.ult>=100?"READY":""}</div>`;};
 card($("p1Card"),battle.p,user?.username||"You");card($("p2Card"),battle.e,battle.foeName);
 const m=Math.max(0,Math.ceil(battle.time));$("timer").textContent=Math.floor(m/60)+":"+String(m%60).padStart(2,"0");
 $("combo").textContent=battle.p.combo>=3?battle.p.combo+" HIT COMBO":"";
}
function endBattle(won){
 if(!battle||battle.over)return;battle.over=true;
 const gems=won?150:45,xp=won?90:35;save.gems+=gems;const ups=AODL.gainXp(save,xp);
 let ratingMsg="";if(battle.online){const d=AODL.ratingDelta(save.rating,battle.foeRating,won);save.rating+=d;ratingMsg=`DOOM RATING ${d>=0?"+":""}${d} → ${save.rating} (${AODL.ratingTier(save.rating)})`;}
 if(won)save.wins++;else save.losses++;
 // quest unlock check
 let unlockMsg="";for(const f of AODL.FIGHTERS)if(f.quest&&!save.unlocked.includes(f.id)&&AODL.questDone(save,f)){save.unlocked.push(f.id);unlockMsg+=f.name+" quest unlocked! ";}
 persist();$("hud").classList.add("hidden");
 $("resultTitle").textContent=won?"VICTORY":"DEFEAT";
 $("resultBody").innerHTML=`<p>+${gems} gems · +${xp} XP${ups?" · LEVEL UP to "+save.level:""}</p><p>${esc(ratingMsg)}</p><p>${esc(unlockMsg)}</p>`;
 showOnly("result");drawResult(won);
}
function drawResult(won){const c=$("resultCanvas").getContext("2d");c.clearRect(0,0,520,300);drawMap(c,save.map,menuT);c.save();c.translate(-380,-360);c.scale(1.15,1.15);const p={id:save.fighter,face:1,state:won?"victory":"hurt",onGround:true,transform:save.victoryAnim==="victory-aura"?9:0};drawFighter(c,p,560,610,1.15,menuT);c.restore();if(won&&save.victoryAnim==="victory-aura")label(c,"AURA CROWN",260,52,30,"#ffd166");}
function drawBattle(){
 drawMap(ctx,save.map,menuT);
 if(!battle)return;
 ctx.save();if(shake>0){ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);shake*=.88;}
 if(battle.ultCine){ctx.fillStyle="rgba(5,8,20,.35)";ctx.fillRect(0,0,1280,720);}
 for(const pr of projectiles){ctx.fillStyle=pr.col;ctx.beginPath();ctx.arc(pr.x,pr.y,pr.r,0,7);ctx.fill();ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(pr.x,pr.y,7,0,7);ctx.fill();}
 for(const [p,name,isP] of [[battle.e,battle.foeName,false],[battle.p,user?.username||"You",true]]){
   if(p.respawn>0)continue;
   ctx.fillStyle="rgba(0,0,0,.28)";ctx.beginPath();ctx.ellipse(p.x,AODL.WORLD.floorY+8,52,12,0,0,7);ctx.fill();
   if(p.spawnT>0)drawSpawnFx(p);
   drawFighter(ctx,p,p.x,p.y,1,menuT);
   label(ctx,`${name}  Lv${isP?save.level:"?"}`,p.x,p.y-252,19,isP?"#a7f3d0":"#fecaca");
   label(ctx,isP?save.title:AODL.fighterById(p.id).title,p.x,p.y-228,14,"#ffd166");
 }
 for(const pt of particles){ctx.fillStyle=pt.col;ctx.fillRect(pt.x,pt.y,6,6);}
 for(const fl of floaters)label(ctx,fl.text,fl.x,fl.y,26,fl.col);
 if(battle.loading>0){ctx.fillStyle="rgba(5,8,20,.55)";ctx.fillRect(0,0,1280,720);label(ctx,"LOADING FIGHT",640,300,58,"#fff");label(ctx,AODL.fighterById(battle.p.id).name+"  VS  "+AODL.fighterById(battle.e.id).name,640,365,30,"#ffd166");}
 ctx.restore();
}
function drawSpawnFx(p){const kind=save.spawnAnim;ctx.save();ctx.translate(p.x,p.y-90);if(kind==="spawn-lightning"){ctx.strokeStyle="#fef08a";ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(0,-260);ctx.lineTo(-28,-90);ctx.lineTo(18,-90);ctx.lineTo(-12,30);ctx.stroke();}else if(kind==="spawn-petals"){ctx.fillStyle="#f9a8d4";for(let i=0;i<18;i++){const a=menuT*4+i;ctx.beginPath();ctx.ellipse(Math.cos(a)*70,Math.sin(a)*55,13,7,a,0,7);ctx.fill();}}else{ctx.strokeStyle="#a78bfa";ctx.lineWidth=10;for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(0,0,58+i*18,menuT*5+i,menuT*5+i+4);ctx.stroke();}}ctx.restore();}

/* ---------- Animated model showcase (FIGHTERS screen) ---------- */
let showcaseRaf=0;
function stopShowcase(){if(showcaseRaf)cancelAnimationFrame(showcaseRaf);showcaseRaf=0;}
function startShowcase(){
 stopShowcase();
 const big=$("showcaseCanvas"),labelEl=$("showcaseLabel");if(!big)return;
 const cards=[...document.querySelectorAll("[data-rig]")].map(cv=>({cv,id:cv.dataset.rig,p:{id:cv.dataset.rig,face:1,state:"idle",onGround:true}}));
 const hero={id:save.fighter,face:1,state:"idle",onGround:true,transform:0};
 const t0=performance.now();
 const tick=now=>{
  if(!$("showcaseCanvas")){showcaseRaf=0;return;}
  const t=(now-t0)/1000,step=AODL.showcaseAt(t);
  hero.id=save.fighter;hero.state=step.state;hero.onGround=step.state!=="ult";hero.transform=step.state==="ult"?1:0;
  const c=big.getContext("2d");c.clearRect(0,0,big.width,big.height);
  const g=c.createLinearGradient(0,0,0,big.height);g.addColorStop(0,"#1b2a52");g.addColorStop(1,"#0b1020");c.fillStyle=g;c.fillRect(0,0,big.width,big.height);
  c.fillStyle="rgba(0,0,0,.35)";c.beginPath();c.ellipse(big.width/2,big.height-24,86,13,0,0,7);c.fill();
  drawFighter(c,hero,big.width/2,big.height-18,1.28,t);
  if(labelEl)labelEl.textContent=AODL.fighterById(save.fighter).name+" · "+step.label;
  cards.forEach((card,i)=>{const cc=card.cv.getContext("2d");cc.clearRect(0,0,card.cv.width,card.cv.height);card.p.state=AODL.showcaseAt(t+i*.9).state;card.p.onGround=card.p.state!=="ult";drawFighter(cc,card.p,110,232,.98,t+i);});
  showcaseRaf=requestAnimationFrame(tick);
 };
 showcaseRaf=requestAnimationFrame(tick);
}
/* ---------- UI / sections ---------- */
function showOnly(id){for(const x of["loading","loginScreen","menu","screen","pause","result","profilePop"])$(x).classList.toggle("show",x===id);}
function syncProfileCard(){$("profileName").textContent=(user?.username||"Guest")+(save.role==="owner"?" · OWNER":save.role==="admin"?" · ADMIN":"");$("profileMeta").textContent=`Lv ${save.level} · ${save.title} · DOOM RATING ${save.rating}`;$("profileGems").textContent=save.gems+" gems";
 if(save.banner)$("bannerBox").style.backgroundImage=`url(${save.banner})`;
 if(save.pfp){$("pfpImg").src=save.pfp;$("pfpImg").style.display="block";$("pfpCanvas").style.display="none";}else{$("pfpImg").style.display="none";$("pfpCanvas").style.display="block";const c=$("pfpCanvas").getContext("2d");c.clearRect(0,0,72,72);drawFighter(c,{id:save.fighter,face:1,state:"idle",onGround:true},36,88,.4,menuT);}
 const f=AODL.fighterById(save.fighter);$("heroInfo").innerHTML=`<b>${esc(f.name)}</b> · ${esc(f.title)}<div class="small">${esc(f.desc)} Ult: ${esc(f.ult)}</div>`;}
function goHome(){stopShowcase();mode="menu";battle=null;$("hud").classList.add("hidden");showOnly("menu");syncProfileCard();if(isStaff())showStaff(false);}
function openScreen(name){stopShowcase();screen=name;showOnly("screen");$("screenTitle").textContent=name.toUpperCase();const b=$("screenBody");
 if(name==="play"){b.innerHTML=`<div class="diffRow">${Object.keys(AODL.DIFF).map(d=>`<button data-diff="${d}" class="${diff===d?"on":""}">${AODL.DIFF[d].label.toUpperCase()} BOT</button>`).join("")}</div><div class="playGrid"><button id="playBot" class="primary">FIGHT BOT</button><button id="playMatch">MATCHMAKE</button><button id="playCreate">CREATE ROOM</button><button id="playJoin">JOIN ROOM</button></div><input id="roomCode" placeholder="Room code (for join)"><div id="playMsg" class="msg"></div><p class="small">Smash rules: raise enemy %, launch them past blast zones, take 3 stocks. Earn gems every battle.</p>`;
  b.querySelectorAll("[data-diff]").forEach(x=>x.onclick=()=>{diff=x.dataset.diff;localStorage.setItem("aod_diff",diff);openScreen("play");});
  $("playBot").onclick=()=>startBattle();$("playMatch").onclick=matchmake;$("playCreate").onclick=createRoom;$("playJoin").onclick=()=>joinRoom($("roomCode").value.trim().toUpperCase());}
 if(name==="fighters"){b.innerHTML=`<div class="showcase"><canvas id="showcaseCanvas" width="420" height="320"></canvas><div id="showcaseLabel" class="showcaseLabel"></div><p class="small">Style 1 sprite models, smooth animation: idle / run / attack / power / ultimate / victory. Gem unlocks + quest-line OP fighters.</p></div><div class="grid">${AODL.FIGHTERS.map(f=>{const un=save.unlocked.includes(f.id);return`<div class="card ${save.fighter===f.id?"selected":""}"><canvas width="220" height="240" data-rig="${f.id}"></canvas><h3>${esc(f.name)}</h3><div class="small">${esc(f.title)}<br>${esc(f.desc)}<br>Ult: ${esc(f.ult)}<br>${f.artPending?"HD art pending<br>":""}${f.quest?"Quest: "+esc(f.quest.label):f.cost?f.cost+" gems":"Free"}</div><button data-fighter="${f.id}">${un?(save.fighter===f.id?"SELECTED":"SELECT"):f.quest?"CHECK QUEST":"UNLOCK "+f.cost}</button></div>`;}).join("")}</div>`;
  startShowcase();
  b.querySelectorAll("[data-fighter]").forEach(x=>x.onclick=()=>{const r=AODL.unlockFighter(save,x.dataset.fighter);if(r.ok&&save.unlocked.includes(x.dataset.fighter))save.fighter=x.dataset.fighter;toast(r.msg);persist();openScreen("fighters");});}
 if(name==="maps"){b.innerHTML=`<div class="grid">${AODL.MAPS.map(m=>`<div class="card ${save.map===m.id?"selected":""}"><img class="mapSwatch" src="${assetUrl(m.img)}" alt="${esc(m.name)}"><h3>${esc(m.name)}</h3><button data-map="${m.id}">${save.map===m.id?"SELECTED":"SELECT MAP"}</button></div>`).join("")}</div>`;
  b.querySelectorAll("[data-map]").forEach(x=>x.onclick=()=>{save.map=x.dataset.map;persist();openScreen("maps");});}
 if(name==="shop"){b.innerHTML=`<p><b>${save.gems} gems</b> · Buy spawn + victory animations.</p><div class="grid">${AODL.SHOP.map(it=>`<div class="card"><canvas width="220" height="180" data-shoprig="${it.id}"></canvas><h3>${esc(it.name)}</h3><div class="small">${it.kind.toUpperCase()} · ${esc(it.desc)}</div><button data-shop="${it.id}">${save.owned.includes(it.id)?((save.spawnAnim===it.id||save.victoryAnim===it.id)?"EQUIPPED":"EQUIP"):"BUY "+it.cost+" GEMS"}</button></div>`).join("")}</div>`;
  b.querySelectorAll("[data-shoprig]").forEach(cv=>{const c=cv.getContext("2d");drawFighter(c,{id:save.fighter,face:1,state:cv.dataset.shoprig.startsWith("victory")?"victory":"idle",onGround:true},110,174,.72,1);});
  b.querySelectorAll("[data-shop]").forEach(x=>x.onclick=()=>{const r=AODL.buyShop(save,x.dataset.shop);toast(r.msg);persist();openScreen("shop");});}
 if(name==="social"){b.innerHTML=`<div class="grid"><div class="card"><h3>Global Chat</h3><div id="chatBox" class="chatBox">Loading...</div><input id="chatInput" placeholder="Message"><button id="chatSend">SEND</button></div><div class="card"><h3>Leaderboard</h3><div id="leaderBox" class="small">Loading...</div></div><div class="card"><h3>Your Profile</h3><p>${esc(user?.username||"Guest")}<br>Lv ${save.level} · ${esc(save.title)}<br>DOOM RATING ${save.rating} (${AODL.ratingTier(save.rating)})<br>${save.wins}W / ${save.losses}L · ${save.kills} KOs</p><button id="socialProfile">EDIT PROFILE</button></div></div>`;
  $("chatSend").onclick=sendChat;$("socialProfile").onclick=()=>openScreen("profile");loadChat();loadLeaders();}
 if(name==="more"){b.innerHTML=`<div class="grid"><div class="card"><h3>Profile</h3><p class="small">Banner, picture, title</p><button data-go="profile">OPEN</button></div><div class="card"><h3>Quests</h3><p class="small">Death: ${save.wins}/10 wins, ${save.ults}/5 ults<br>Krampus: ${save.wins}/15 wins, ${Math.floor(save.damage)}/3000 damage</p></div><div class="card"><h3>Controls</h3><p class="small">Joystick / WASD move · J attack · K power · U ult<br>Shield + dodge techs, double jump recovery.</p><button id="moreRotate">ROTATE SCREEN</button><button id="moreFlip">FLIP CONTROLS: ${flip?"ON":"OFF"}</button></div><div class="card"><h3>Staff</h3><p class="small">${isStaff()?"Draggable panel available in menu + battles.":"Owner can give admin."}</p>${isStaff()?'<button id="moreStaff">OPEN PANEL</button>':""}</div><div class="card"><h3>Account</h3><button id="btnLogout">LOG OUT</button></div></div>`;
  b.querySelectorAll("[data-go]").forEach(x=>x.onclick=()=>openScreen(x.dataset.go));$("moreRotate").onclick=rotateScreen;$("moreFlip").onclick=()=>{flip=!flip;localStorage.setItem("aod_flip",flip?"1":"0");applyFlip();openScreen("more");};if($("moreStaff"))$("moreStaff").onclick=()=>showStaff(true);$("btnLogout").onclick=()=>{user=null;localStorage.removeItem("aod_smash_user");showOnly("loginScreen");};}
 if(name==="profile"){b.innerHTML=`<div class="grid"><div class="card"><h3>${esc(user?.username||"Guest")}</h3><p>Lv ${save.level} · DOOM RATING ${save.rating}<br>${save.wins}W/${save.losses}L · ${save.gems} gems</p><label class="small">Title</label><input id="titleInput" value="${esc(save.title)}"><button id="saveTitle">SAVE TITLE</button></div><div class="card"><h3>Profile Picture</h3><input type="file" id="pfpFile" accept="image/*"><h3>Banner</h3><input type="file" id="bannerFile" accept="image/*"></div></div>`;
  $("saveTitle").onclick=()=>{save.title=$("titleInput").value.slice(0,24)||"Rookie";persist();toast("Title saved");};
  const read=(input,key)=>{input.onchange=()=>{const file=input.files[0];if(!file)return;if(file.size>750000)return toast("Image too big (max 750KB)");const r=new FileReader();r.onload=()=>{save[key]=r.result;persist();toast("Saved");};r.readAsDataURL(file);};};
  read($("pfpFile"),"pfp");read($("bannerFile"),"banner");}
}
function applyFlip(){$("touch").style.flexDirection=flip?"row-reverse":"row";}
async function rotateScreen(){try{await document.documentElement.requestFullscreen();await screen.orientation.lock("landscape");}catch(e){toast("Turn your phone sideways for landscape");}}
function isStaff(){return save.role==="owner"||save.role==="admin";}
function showStaff(show){const p=$("staffPanel");p.classList.toggle("hidden",!show);if(!show)return;$("staffTitle").textContent=save.role==="owner"?"OWNER PANEL":"ADMIN PANEL";
 $("staffBody").innerHTML=`<p class="small">Drag header. Works in battles too.</p><button data-grant="1000">+1000 GEMS (self)</button><button data-grant="10000">+10000 GEMS</button><button id="staffUnlock">UNLOCK ALL FIGHTERS</button><button id="staffUlt">FILL ULT</button><hr><input id="staffTarget" placeholder="Target username"><div class="row"><button id="staffAdmin">GIVE ADMIN</button><button id="staffBan">BAN</button><button id="staffUnban">UNBAN</button></div><div id="staffMsg" class="msg"></div><div id="staffPlayers" class="small">Loading players...</div>`;
 $("staffBody").querySelectorAll("[data-grant]").forEach(x=>x.onclick=()=>{save.gems+=+x.dataset.grant;persist();toast("Gems granted");});
 $("staffUnlock").onclick=()=>{save.unlocked=AODL.FIGHTERS.map(f=>f.id);persist();toast("All fighters unlocked");};
 $("staffUlt").onclick=()=>{if(battle)battle.p.ult=100;};
 const act=async(kind)=>{const name=AODL.sanitizeName($("staffTarget").value);if(!name)return toast("Enter username");const ok=await staffAction(name,kind);$("staffMsg").textContent=ok?"Done: "+kind+" "+name:"Could not do that (target may not exist / no permission)";};
 $("staffAdmin").onclick=()=>act("admin");$("staffBan").onclick=()=>act("ban");$("staffUnban").onclick=()=>act("unban");loadStaffPlayers();}

/* ---------- Firebase REST (accounts, rooms, chat, staff) ---------- */
const FS=`https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents`;
function fsVal(v){if(v===null)return{nullValue:null};if(typeof v==="boolean")return{booleanValue:v};if(typeof v==="number")return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(fsVal)}};if(typeof v==="object")return{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,fsVal(x)]))}};return{stringValue:String(v)};}
function unVal(v){if(!v)return null;if("stringValue"in v)return v.stringValue;if("integerValue"in v)return +v.integerValue;if("doubleValue"in v)return +v.doubleValue;if("booleanValue"in v)return v.booleanValue;if("arrayValue"in v)return(v.arrayValue.values||[]).map(unVal);if("mapValue"in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,unVal(x)]));return null;}
function unDoc(d){return d?Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,unVal(v)])):null;}
async function fsGet(path){const r=await fetch(`${FS}/${path}`,{headers:user?.token?{Authorization:"Bearer "+user.token}:{}});if(!r.ok)return null;return unDoc(await r.json());}
async function fsSet(path,data){const r=await fetch(`${FS}/${path}`,{method:"PATCH",headers:{"Content-Type":"application/json",...(user?.token?{Authorization:"Bearer "+user.token}:{})},body:JSON.stringify({fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,fsVal(v)]))})});return r.ok;}
async function fsList(col){const r=await fetch(`${FS}/${col}?pageSize=50`,{headers:user?.token?{Authorization:"Bearer "+user.token}:{}});if(!r.ok)return[];const j=await r.json();return(j.documents||[]).map(d=>({id:d.name.split("/").pop(),...unDoc(d)}));}
let cloudT=0;function cloudSave(){if(!user||Date.now()-cloudT<4000)return;cloudT=Date.now();fsSet("doomSmashPlayers/"+user.uid,{username:user.username,...save,pfp:save.pfp?.slice(0,400000)||"",banner:save.banner?.slice(0,400000)||"",updated:Date.now()});}
async function auth(kind){
 const name=AODL.sanitizeName($("loginName").value),pass=$("loginPass").value;
 if(name.length<3||pass.length<6){$("loginMsg").textContent="Username 3+ chars, password 6+ chars.";return;}
 const ep=kind==="create"?"signUp":"signInWithPassword";
 const r=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${ep}?key=${FIREBASE_CONFIG.apiKey}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:name+"@areasofdoom.game",password:pass,returnSecureToken:true})});
 const j=await r.json();if(!r.ok){$("loginMsg").textContent="Login failed: "+(j.error?.message||"try again");return;}
 user={username:name,uid:j.localId,token:j.idToken};
 const prof=await fsGet("doomSmashPlayers/"+user.uid);
 if(prof?.banned){$("loginMsg").textContent="This account is banned.";user=null;return;}
 if(prof)save=AODL.normalizeSave({...save,...prof});
 if(name==="rizz")save.role="owner";
 persist();goHome();toast("Welcome, "+name);
}
async function staffAction(name,kind){
 if(save.role!=="owner"&&kind==="admin")return false;
 const players=await fsList("doomSmashPlayers");const t=players.find(p=>p.username===name);if(!t)return false;
 if(!AODL.canModerate({uid:user?.uid,role:save.role},{uid:t.id,role:t.role||"player"}))return false;
 if(kind==="admin")t.role="admin";if(kind==="ban")t.banned=true;if(kind==="unban")t.banned=false;
 return fsSet("doomSmashPlayers/"+t.id,t);
}
async function loadStaffPlayers(){const el=$("staffPlayers");if(!el)return;const ps=await fsList("doomSmashPlayers");el.innerHTML=ps.length?ps.map(p=>`${esc(p.username)} · Lv${p.level||1} · ${p.rating||1200} · ${esc(p.role||"player")}${p.banned?" · BANNED":""}`).join("<br>"):"No cloud players yet.";}
async function loadLeaders(){const el=$("leaderBox");if(!el)return;const ps=(await fsList("doomSmashPlayers")).sort((a,b)=>(b.rating||1200)-(a.rating||1200)).slice(0,20);el.innerHTML=ps.length?ps.map((p,i)=>`${i+1}. ${esc(p.username)} — ${p.rating||1200}`).join("<br>"):"No ranked players yet.";}
async function loadChat(){const el=$("chatBox");if(!el)return;const msgs=(await fsList("doomSmashChat")).sort((a,b)=>(a.at||0)-(b.at||0)).slice(-60);el.innerHTML=msgs.length?msgs.map(m=>`<div><span class="role">${esc(m.role==="owner"?"OWNER ":m.role==="admin"?"ADMIN ":"")}${esc(m.name)}:</span> ${esc(m.text)}</div>`).join(""):"No messages yet.";el.scrollTop=el.scrollHeight;}
async function sendChat(){const text=$("chatInput").value.trim().slice(0,240);if(!text)return;if(!user)return toast("Log in to chat");await fsSet("doomSmashChat/"+Date.now()+"_"+user.uid,{name:user.username,role:save.role,text,at:Date.now()});$("chatInput").value="";loadChat();}
function roomCode(){return Array.from({length:5},()=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random()*32)]).join("");}
async function createRoom(){if(!user)return toast("Log in for online rooms");const code=roomCode();online={code,host:true};await fsSet("doomSmashRooms/"+code,{host:user.username,hostUid:user.uid,hostFighter:save.fighter,hostRating:save.rating,map:save.map,status:"waiting",at:Date.now()});
 $("playMsg").innerHTML=`Room code <b style="font-size:28px">${code}</b> — share it. Waiting for opponent... <button onclick="navigator.clipboard&&navigator.clipboard.writeText('${code}')">COPY</button>`;
 const iv=setInterval(async()=>{const r=await fsGet("doomSmashRooms/"+code);if(r?.status==="playing"){clearInterval(iv);online.guestInput={move:0};startBattle({online:true,host:true,room:code,foe:r.guestFighter,foeName:r.guest,foeRating:r.guestRating});pollRoom();}},1500);}
async function joinRoom(code){if(!user)return toast("Log in for online rooms");if(!code)return toast("Enter room code");const r=await fsGet("doomSmashRooms/"+code);if(!r||r.status!=="waiting")return toast("Room not found / already started");
 online={code,host:false};await fsSet("doomSmashRooms/"+code,{...r,guest:user.username,guestUid:user.uid,guestFighter:save.fighter,guestRating:save.rating,status:"playing"});
 startBattle({online:true,host:false,room:code,foe:r.hostFighter,foeName:r.host,foeRating:r.hostRating});pollRoom();}
async function matchmake(){if(!user)return toast("Log in to matchmake");$("playMsg").textContent="Searching near DOOM RATING "+save.rating+"...";
 const q=await fsList("doomSmashQueue");const foe=q.find(x=>x.uid!==user.uid&&Math.abs((x.rating||1200)-save.rating)<250&&Date.now()-(x.at||0)<60000);
 if(foe){await joinRoom(foe.code);}else{await createRoom();await fsSet("doomSmashQueue/"+user.uid,{uid:user.uid,username:user.username,rating:save.rating,code:online.code,at:Date.now()});}}
function snapshot(){const pack=p=>({id:p.id,x:p.x,y:p.y,vx:p.vx,vy:p.vy,face:p.face,pct:p.pct,stocks:p.stocks,state:p.state,ult:p.ult,onGround:p.onGround,transform:p.transform,respawn:p.respawn,spawnT:p.spawnT});return{p:pack(battle.p),e:pack(battle.e),time:battle.time};}
async function sendSnapshot(){if(online?.code)fsSet("doomSmashRooms/"+online.code+"/state/host",{snap:JSON.stringify(snapshot()),at:Date.now()});}
async function sendGuestInput(inp){if(online?.code&&battle.t%0.12<0.02)fsSet("doomSmashRooms/"+online.code+"/state/guest",{input:JSON.stringify(inp),at:Date.now()});}
function applySnapshot(){if(!online?.snap)return;try{const s=JSON.parse(online.snap);Object.assign(battle.e,s.p);Object.assign(battle.p,s.e);battle.time=s.time;updateHud();}catch(e){}}
function pollRoom(){clearInterval(pollTimer);pollTimer=setInterval(async()=>{if(!online?.code||!battle)return clearInterval(pollTimer);
 if(online.host){const g=await fsGet(`doomSmashRooms/${online.code}/state/guest`);if(g?.input)try{online.guestInput=JSON.parse(g.input);}catch(e){}}
 else{const h=await fsGet(`doomSmashRooms/${online.code}/state/host`);if(h?.snap)online.snap=h.snap;}},350);}
/* ---------- Events / loop ---------- */
document.querySelectorAll("#homeNav button").forEach(b=>b.onclick=()=>openScreen(b.dataset.screen));
$("btnBack").onclick=goHome;$("btnProfile").onclick=()=>openScreen("profile");
$("btnLogin").onclick=()=>auth("login");$("btnCreate").onclick=()=>auth("create");$("btnGuest").onclick=()=>{user=null;goHome();};
$("tapEnter").onclick=()=>{if(user)goHome();else showOnly("loginScreen");};
$("btnPause").onclick=()=>{showOnly("pause");};$("btnResume").onclick=()=>showOnly(null);$("btnQuit").onclick=goHome;
$("btnRotate").onclick=rotateScreen;$("btnRotate2").onclick=rotateScreen;
$("btnFlip").onclick=()=>{flip=!flip;localStorage.setItem("aod_flip",flip?"1":"0");applyFlip();};
$("btnRematch").onclick=()=>startBattle({foe:battle?.e.id});$("btnResultMenu").onclick=goHome;
$("btnCloseProfile").onclick=()=>showOnly(mode==="battle"?null:"menu");
$("staffMin").onclick=()=>showStaff(false);
addEventListener("keydown",e=>{if(/INPUT|TEXTAREA/.test(document.activeElement?.tagName||""))return;keys[e.key.toLowerCase()]=true;if([" ","arrowup","arrowdown"].includes(e.key.toLowerCase()))e.preventDefault();});
addEventListener("keyup",e=>keys[e.key.toLowerCase()]=false);
document.querySelectorAll("#buttons button").forEach(b=>{const k=b.dataset.btn;const on=e=>{e.preventDefault();touch[k]=true;};b.addEventListener("pointerdown",on);b.addEventListener("pointerup",()=>touch[k]=false);b.addEventListener("pointerleave",()=>touch[k]=false);});
const joy=$("joy");let joyId=null;
joy.addEventListener("pointerdown",e=>{joyId=e.pointerId;joy.setPointerCapture(joyId);moveJoy(e);});
joy.addEventListener("pointermove",e=>{if(e.pointerId===joyId)moveJoy(e);});
joy.addEventListener("pointerup",()=>{joyId=null;joyVec={x:0,y:0};$("joyKnob").style.left="30px";$("joyKnob").style.top="30px";});
function moveJoy(e){const r=joy.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=(e.clientX-cx)/(r.width/2),dy=(e.clientY-cy)/(r.height/2);const m=Math.hypot(dx,dy);if(m>1){dx/=m;dy/=m;}joyVec={x:Math.abs(dx)<.18?0:dx,y:dy};if(dy<-.62)touch.jump=true;$("joyKnob").style.left=(30+dx*32)+"px";$("joyKnob").style.top=(30+dy*32)+"px";}
canvas.addEventListener("pointerdown",e=>{if(mode!=="battle"||!battle)return;const v=view(),x=(e.clientX*devicePixelRatio-v.ox)/v.s,y=(e.clientY*devicePixelRatio-v.oy)/v.s;
 if(Math.hypot(x-battle.e.x,y-(battle.e.y-90))<110){$("profilePopBody").innerHTML=`<h2>${esc(battle.foeName)}</h2><p>${esc(AODL.fighterById(battle.e.id).name)} · ${esc(AODL.fighterById(battle.e.id).title)}<br>DOOM RATING ${battle.foeRating}</p>`;showOnly("profilePop");}});
/* staff drag */
(()=>{const p=$("staffPanel"),h=$("staffHead");let drag=null;h.addEventListener("pointerdown",e=>{drag={x:e.clientX-p.offsetLeft,y:e.clientY-p.offsetTop};h.setPointerCapture(e.pointerId);});h.addEventListener("pointermove",e=>{if(drag){p.style.left=AODL.clamp(e.clientX-drag.x,0,innerWidth-120)+"px";p.style.top=AODL.clamp(e.clientY-drag.y,0,innerHeight-60)+"px";}});h.addEventListener("pointerup",()=>drag=null);})();
function drawMenu(){drawMap(ctx,save.map,menuT);const p={id:save.fighter,face:1,state:"idle",onGround:true,transform:0};ctx.fillStyle="rgba(0,0,0,.25)";ctx.beginPath();ctx.ellipse(560,618,90,16,0,0,7);ctx.fill();drawFighter(ctx,p,560,610,1.32,menuT);}
function frame(now){requestAnimationFrame(frame);let dt=Math.min(.033,(now-last)/1000);last=now;menuT+=dt;
 const v=view();ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#0b1020";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.setTransform(v.s,0,0,v.s,v.ox,v.oy);
 if(mode==="battle"&&!$("pause").classList.contains("show"))stepBattle(dt);
 if(mode==="battle")drawBattle();else drawMenu();
 for(const pt of particles){pt.x+=pt.vx*dt;pt.y+=pt.vy*dt;pt.vy+=900*dt;pt.t-=dt;}particles=particles.filter(p=>p.t>0);
 for(const fl of floaters){fl.y-=45*dt;fl.t-=dt;}floaters=floaters.filter(f=>f.t>0);
}
/* boot loading */
(function boot(){applyFlip();syncProfileCard();drawLoadLineup();
 let pct=0;const iv=setInterval(()=>{pct=Math.min(100,pct+Math.random()*22);$("loadBar").style.width=pct+"%";$("loadText").textContent=pct<45?"Loading Style 1 fighters...":pct<80?"Loading stages...":"Loading account...";if(pct>=100&&spriteReady){clearInterval(iv);$("loadText").textContent="Ready!";$("tapEnter").classList.remove("hidden");}},260);
 requestAnimationFrame(frame);})();
