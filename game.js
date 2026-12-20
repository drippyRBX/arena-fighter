"use strict";
/* AREAS OF DOOM - 1v1 arena. Bigger landscape world 1280x720, fixed-step sim. */
const W=1280,H=720,GROUND=618,ARENA={l:95,r:1185};
const MAPS=[
 {id:"sky-islands",name:"Sky Islands",file:"assets/maps/sky-islands.webp",floorY:620,ground:"#8a6a4a",edge:"#ffd83d"},
 {id:"volcanic-doom",name:"Volcanic Doom",file:"assets/maps/volcanic-doom.webp",floorY:616,ground:"#3a2320",edge:"#ff6b35"},
 {id:"cherry-shrine",name:"Cherry Shrine",file:"assets/maps/cherry-shrine.webp",floorY:622,ground:"#6b4a5a",edge:"#ffb7d5"},
 {id:"frozen-aurora",name:"Frozen Aurora",file:"assets/maps/frozen-aurora.webp",floorY:618,ground:"#33506b",edge:"#7dffd4"},
 {id:"desert-colosseum",name:"Desert Colosseum",file:"assets/maps/desert-colosseum.webp",floorY:620,ground:"#a9824f",edge:"#ffe89a"},
 {id:"neon-rooftop",name:"Neon Rooftop",file:"assets/maps/neon-rooftop.webp",floorY:614,ground:"#23233d",edge:"#ff2fb3"},
];
function mapById(id){return MAPS.find(m=>m.id===id)||MAPS[0];}
function isLandscape(w,h){return w>h;}
/* Main menu is always a 16:9 landscape stage fitted inside the screen:
   full-bleed in landscape, letterboxed (never a cramped portrait stack) in portrait. */
function menuStageSize(vw,vh){const w=Math.min(vw,vh*16/9);return{w,h:w*9/16};}
function shouldSuggestLandscape(w,h,seen){return !seen&&!isLandscape(w,h);}
function flipLabel(flipped){return "FLIP CONTROLS: "+(flipped?"ON":"OFF");}
function cleanChatText(t){return String(t||"").replace(/\s+/g," ").trim().slice(0,240);}
function dmThreadKey(a,b){return [a,b].sort().join("__");}
function isBanned(p,now){return !!p&&(p.bannedUntil===-1||(p.bannedUntil||0)>(now||Date.now()));}
function isMuted(p,now){return !!p&&(p.mutedUntil||0)>(now||Date.now());}
function grantCap(role){return role==="owner"?1000000:role==="admin"?1000:0;}
/* Staff rules: Owner does everything except ban/mute self; Admins only act on
   regular players — never Owner, never other admins. Promote/demote: Owner only. */
const DIFFICULTIES={
 easy:{name:"Easy",react:.55,aggro:.35,block:.08,abl:.006,ult:false,tech:0,dmgMult:.7,speedMult:.85},
 medium:{name:"Medium",react:.32,aggro:.6,block:.3,abl:.02,ult:true,tech:.2,dmgMult:1,speedMult:1},
 hard:{name:"Hard",react:.18,aggro:.85,block:.55,abl:.04,ult:true,tech:.55,dmgMult:1.12,speedMult:1.06},
 nightmare:{name:"Nightmare",react:.08,aggro:1,block:.8,abl:.07,ult:true,tech:.9,dmgMult:1.28,speedMult:1.14}};
function difficultyById(id){return DIFFICULTIES[id]||DIFFICULTIES.medium;}
function roomShareText(code,url){return "Fight me in AREAS OF DOOM! Room code: "+code+(url?" "+url:"");}
function canModerate(actor,target,action){
 if(!actor||!target||actor.uid===target.uid)return false;
 const a=actor.role||"player",t=target.role||"player";
 if(action==="promote"||action==="demote")return a==="owner";
 if(a==="owner")return true;
 if(a==="admin")return t==="player";
 return false;
}
const START_RATING=1200;
function expectedScore(a,b){return 1/(1+Math.pow(10,(b-a)/400));}
function ratingDelta(mine,theirs,won,k=32){return Math.round(k*((won?1:0)-expectedScore(mine,theirs)));}
function ratingTier(r){return r>=2200?"DOOM GOD":r>=2000?"Grand Doom":r>=1800?"Diamond Doom":r>=1600?"Platinum Doom":r>=1400?"Gold Doom":r>=1200?"Silver Doom":r>=1000?"Bronze Doom":"Rookie Doom";}
function findMatch(queue,me,now){
 now=now||Date.now();
 const wait=(now-(me.since||now))/1000,window=150+wait*25;
 let best=null,bd=1e9;
 for(const q of queue){if(q.id===me.id||q.status!=="waiting")continue;const d=Math.abs((q.rating||START_RATING)-(me.rating||START_RATING));if(d<=window&&d<bd){bd=d;best=q;}}
 return best;}
/* Sprite atlas: every frame's feet sit at y=316 of the 320px cell (measured
   alpha bbox), so anchor drawing there — no empty padding under the feet. */
const SPRITE_CELL=320,SPRITE_FEET_Y=316;
function footAnchor(h){return h*SPRITE_FEET_Y/SPRITE_CELL;}
function floorYFor(mapId){return mapById(mapId).floorY||GROUND;}
/* Contact shadow stays ON the floor; higher jump = smaller, fainter shadow. */
function contactShadow(above,scale){
 const k=clamp((above||0)/360,0,1),sc=scale||1;
 return{rx:(76-36*k)*sc,ry:(15-6.5*k)*sc,alpha:.44-.26*k};}
/* Procedural in-between motion so poses melt into each other instead of
   swapping like moving pictures: eased lean/skew, idle weight shift,
   breathing, attack anticipation -> strike -> follow-through, hurt recoil,
   landing squash, jump stretch. All anchored at the feet. */
function smoothPose(f,dt){
 if(!f.pose)f.pose={lean:0,skew:0,weightX:0,sx:1,sy:1,landT:0,wasGround:true};
 const ps=f.pose,moving=Math.abs(f.vx||0)>25,t=f.animT||0;
 let targetLean=0,targetWeight=0;
 if(f.state==="attack"){const p=clamp(1-(f.stateT||0)/.38,0,1); // wind back, strike, settle
  targetLean=p<.3?-.13+(p/.3)*.43:.30-((p-.3)/.7)*.20;}
 else if(f.state==="ability"){const p=clamp(1-(f.stateT||0)/.55,0,1);
  targetLean=p<.35?-.09+(p/.35)*.31:.22-((p-.35)/.65)*.14;}
 else if(f.state==="hurt")targetLean=-.30*clamp((f.stateT||0)/.28,0,1); // recoil, recovering
 else if(f.state==="dash")targetLean=.32;
 else if(!f.onGround)targetLean=clamp((f.vy||0)/5200,-.10,.16);
 else if(moving)targetLean=.15+Math.sin(t*11)*.025; // run cycle rock
 else{targetLean=Math.sin(t*1.7)*.038;targetWeight=Math.sin(t*1.7)*5.5;} // idle weight shift, feet planted
 const sway=Math.sin(t*2.4+(moving?1.3:0))*(f.state==="idle"?.014:moving?.030:.020); // hair/cloth sway illusion
 const targetSkew=targetLean*.55+sway;
 const ease=(rate)=>Math.min(1,dt*rate);
 ps.lean+=(targetLean-ps.lean)*ease(11);
 ps.skew+=(targetSkew-ps.skew)*ease(8);
 ps.weightX+=(targetWeight-ps.weightX)*ease(6);
 if(!ps.wasGround&&f.onGround)ps.landT=.18;
 ps.wasGround=!!f.onGround;if(ps.landT>0)ps.landT-=dt;
 const land=ps.landT>0?Math.sin((ps.landT/.18)*Math.PI):0;
 const breath=f.onGround&&!moving&&f.state==="idle"?Math.sin(t*3.2)*.020:0;
 const stretch=!f.onGround?clamp(-(f.vy||0)/4200,-.06,.09):0;
 ps.sx=1+land*.16-breath-stretch*.6;ps.sy=1-land*.14+breath+stretch;
 ps.swayPx=Math.sin(t*2.4+(moving?1.3:0))*(f.state==="idle"?3.2:moving?7:5);
 return ps;}
const FIGHTERS=[
 {id:"luffy-gear5",name:"Sun God",desc:"White cloud hair · giant fist",hp:100,speed:340,dmg:9,ablDmg:18,color:"#ffffff",proj:"#fff3b0",ult:"SUN GOD GIANT FIST",ultDmg:34,form:"SUN GOD UNLEASHED",aura:"#ffffff",unlock:"free",hd:true},
 {id:"naruto-baryon",name:"Fox Sage",desc:"Orange fox aura · chakra blast",hp:95,speed:365,dmg:8,ablDmg:17,color:"#ff8c1a",proj:"#ffb347",ult:"FOX SAGE BARRAGE",ultDmg:32,form:"FOX AURA",aura:"#ff8c1a",unlock:"gems",price:500,hd:true},
 {id:"grim-reaper",name:"Death",desc:"Hooded reaper · soul slash",hp:110,speed:300,dmg:11,ablDmg:20,color:"#9b5cff",proj:"#c39bff",ult:"FINAL JUDGMENT",ultDmg:36,form:"DEATH INCARNATE",aura:"#9b5cff",unlock:"quest",quest:"death",hd:true},
 {id:"krampus",name:"Krampus",desc:"Tank · sack slam · HD art pending",hp:125,speed:275,dmg:12,ablDmg:19,color:"#e62e3d",proj:"#ff6b6b",ult:"SACK OF DOOM SLAM",ultDmg:35,form:"ENRAGED KRAMPUS",aura:"#e62e3d",unlock:"quest",quest:"krampus",hd:false},
 {id:"zoro",name:"Swordsman",desc:"Three swords · air slash",hp:105,speed:325,dmg:10,ablDmg:18,color:"#2ecc71",proj:"#a7f3c7",ult:"ASHURA: THREE-HEAD SLASH",ultDmg:34,form:"ASHURA SWORDSMAN",aura:"#2ecc71",unlock:"gems",price:800,hd:true},
 {id:"sanji",name:"Flame Cook",desc:"Suit kicks · fire leg · HD art pending",hp:98,speed:380,dmg:8,ablDmg:16,color:"#ffd83d",proj:"#ffd83d",ult:"IFRIT HELL KICK",ultDmg:31,form:"IFRIT FLAME COOK",aura:"#3da9ff",unlock:"gems",price:1200,hd:false},
];
const DECOR=["torii","arena","tree","pine","cherry","lantern","rock","castle","swords","heart","star","moon","chest","target"];
const QUESTS=[
 {id:"win3",name:"Win 3 matches",stat:"wins",goal:3,gems:200},
 {id:"win10",name:"Win 10 matches",stat:"wins",goal:10,gems:500},
 {id:"dmg1500",name:"Deal 1,500 damage",stat:"damage",goal:1500,gems:400},
 {id:"ult5",name:"Use 5 ultimates",stat:"ults",goal:5,gems:300},
 {id:"ult15",name:"Use 15 ultimates",stat:"ults",goal:15,gems:700},
 {id:"play10",name:"Play 10 matches",stat:"matches",goal:10,gems:250},
];
const QUEST_LINES={death:{name:"Death quest line",reqs:[["wins",10],["ults",5]]},krampus:{name:"Krampus quest line",reqs:[["wins",15],["damage",3000]]}};
function defaultProgress(){return{rating:START_RATING,gems:300,unlocked:[0],stats:{wins:0,losses:0,matches:0,damage:0,ults:0},claimed:{},redeemed:[],lastDaily:""};}
function questLineDone(id,stats){const q=QUEST_LINES[id];return !!q&&q.reqs.every(([k,g])=>(stats[k]||0)>=g);}
function questLineText(id,stats){const q=QUEST_LINES[id];if(!q)return"";return q.reqs.map(([k,g])=>k+" "+Math.min(stats[k]||0,g)+"/"+g).join(" · ");}
function isUnlocked(prog,i){const f=FIGHTERS[i];if(!f)return false;if(f.unlock==="free")return true;return (prog.unlocked||[]).includes(i);}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dist=(a,b)=>Math.abs(a.x-b.x);
function sanitizeUsername(u){return String(u||"").trim().toLowerCase().replace(/[^a-z0-9_]/g,"").slice(0,16);}
function syntheticEmail(u){return sanitizeUsername(u)+"@areasofdoom.game";}
function validateCreds(u,pw){const name=sanitizeUsername(u);if(name.length<3)return"Username needs 3+ letters/numbers.";if(String(pw||"").length<6)return"Password needs 6+ characters.";return"";}
function makeRoomCode(rand=Math.random){const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";let s="";for(let i=0;i<5;i++)s+=chars[Math.floor(rand()*chars.length)];return s;}
function makeFighter(def,x,face){return{def,x,y:GROUND,vx:0,vy:0,face,hp:def.hp,maxHp:def.hp,state:"idle",stateT:0,atkCd:0,ablCd:0,dashCd:0,hurtT:0,dashT:0,blocking:false,onGround:true,animT:Math.random(),meter:0,transformT:0,pose:null,trail:[],combo:0,comboT:0,parryT:0,wasBlock:false,airDashUsed:false,dmgMult:1,speedMult:1};}
function attackHitbox(f){const reach=122;return{x:f.face>0?f.x+24:f.x-24-reach,w:reach,y:f.y-198,h:198};}
function overlaps(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
function fighterBox(f){return{x:f.x-45,y:f.y-218,w:90,h:218};}


const ULT_DUR=2.4,ULT_IMPACT=1.7;
function fitView(cw,ch){const s=Math.min(cw/W,ch/H);return{scale:s,ox:(cw-W*s)/2,oy:(ch-H*s)/2,w:W*s,h:H*s};}
const lerp=(a,b,k)=>a+(b-a)*k, eo=k=>1-Math.pow(1-k,3), ei=k=>k*k*k, seg=(t,a,b)=>clamp((t-a)/(b-a),0,1);
/* Animated ult motion: attacker actually travels. Returns world pos + frame + rotation.
   0-.5 charge, .5-1.1 leap/rise, 1.1-1.45 windup, 1.45-1.7 strike dive, 1.7 impact, 1.7-2.4 land. */
function ultPath(id,t,sx,ox,face){
 const landX=clamp(ox-face*82,ARENA.l,ARENA.r);
 if(id==="naruto-baryon"){ // dash barrage: zigzag strikes around opponent
  if(t<.5)return{x:sx-face*24*seg(t,0,.5),y:GROUND,frame:5,rot:0};
  if(t<1.45){const k=seg(t,.5,1.45),n=Math.floor(k*4),kk=(k*4)%1;
   const pts=[[ox-170,430],[ox+160,340],[ox-160,395],[ox+145,470],[ox-face*92,395]];
   const a=pts[n],b=pts[n+1];return{x:lerp(a[0],b[0],eo(kk)),y:lerp(a[1],b[1],kk)-Math.sin(kk*Math.PI)*36,frame:n%2?4:3,rot:(n%2?-.25:.25)};}
  if(t<ULT_IMPACT){const k=ei(seg(t,1.45,ULT_IMPACT));return{x:lerp(ox-face*92,landX,k),y:lerp(395,GROUND-52,k),frame:3,rot:.35*k};}
  return{x:landX,y:lerp(GROUND-52,GROUND,seg(t,ULT_IMPACT,2.0)),frame:t<2?3:0,rot:0};
 }
 if(id==="zoro"){ // spinning slash rush: dash in, spin through, slash back
  if(t<.5)return{x:sx-face*20*seg(t,0,.5),y:GROUND,frame:5,rot:0};
  if(t<.95){const k=eo(seg(t,.5,.95));return{x:lerp(sx,ox-face*105,k),y:GROUND-Math.sin(k*Math.PI)*26,frame:1,rot:0};}
  if(t<1.45){const k=seg(t,.95,1.45);return{x:lerp(ox-face*105,ox+face*125,eo(k)),y:GROUND-92-Math.sin(k*Math.PI)*80,frame:5,rot:k*Math.PI*2};}
  if(t<ULT_IMPACT){const k=ei(seg(t,1.45,ULT_IMPACT));return{x:lerp(ox+face*125,landX,k),y:lerp(GROUND-92,GROUND,k),frame:3,rot:(1-k)*.6};}
  return{x:landX,y:GROUND,frame:t<2?3:0,rot:0};
 }
 // Sky-divers: Sun God punch-down, Death scythe dive, Krampus sack slam, Flame Cook dive kick
 const apex={ "luffy-gear5":[ox-face*34,150,5,.55], "grim-reaper":[ox-face*198,182,5,-.45],
              "krampus":[ox-face*14,196,5,.3], "sanji":[ox-face*158,168,4,-.7] }[id]||[ox-face*34,150,5,.55];
 if(t<.5)return{x:sx-face*26*seg(t,0,.5),y:GROUND,frame:5,rot:0};
 if(t<1.1){const k=eo(seg(t,.5,1.1));return{x:lerp(sx,apex[0],k),y:lerp(GROUND,apex[1],k)-Math.sin(k*Math.PI)*30,frame:2,rot:-.18*k};}
 if(t<1.45){const k=seg(t,1.1,1.45);return{x:apex[0],y:apex[1]-Math.sin(k*Math.PI)*22,frame:apex[2],rot:apex[3]*k};}
 if(t<ULT_IMPACT){const k=ei(seg(t,1.45,ULT_IMPACT));
  return{x:lerp(apex[0],landX,k),y:lerp(apex[1],GROUND,k),frame:id==="sanji"?4:3,rot:apex[3]*(1-k)};}
 const k=seg(t,ULT_IMPACT,2.4);
 return{x:landX,y:GROUND,frame:t<2.05?3:0,rot:0};
}

class Sim{
 constructor(c1,c2,mapId){this.mapId=mapById(mapId).id;this.p=[makeFighter(FIGHTERS[c1],340,1),makeFighter(FIGHTERS[c2],940,-1)];this.projectiles=[];this.particles=[];this.timer=60;this.round=1;this.wins=[0,0];this.phase="intro";this.phaseT=1.2;this.winner=-1;this.hitStop=0;this.ultWho=-1;this.ultFired=false;this.shake=0;this.matchStats=[{dmg:0,ults:0},{dmg:0,ults:0}];}
 resetRound(){const hp=[this.p[0].def,this.p[1].def];this.p=[makeFighter(hp[0],340,1),makeFighter(hp[1],940,-1)];this.projectiles=[];this.timer=60;this.phase="intro";this.phaseT=1.0;}
 step(dt,inputs){
  if(this.phase==="intro"){this.phaseT-=dt;if(this.phaseT<=0)this.phase="fight";return;}
  if(this.phase==="ult"){this.phaseT-=dt;this.updateFx(dt);
   const t=ULT_DUR-this.phaseT,f=this.p[this.ultWho];
   const pos=ultPath(f.def.id,t,this.ultFromX,this.ultTargetX,this.ultDir);
   f.x=clamp(pos.x,ARENA.l,ARENA.r);f.y=pos.y;f.face=this.ultDir;f.ultFrame=pos.frame;f.ultRot=pos.rot;f.animT+=dt;
   if(!this.ultFired&&t>=ULT_IMPACT){this.ultFired=true;this.unleashUlt(this.ultWho);}
   if(this.phaseT<=0){f.y=GROUND;f.state="idle";f.ultFrame=null;f.ultRot=0;this.phase="fight";this.ultWho=-1;}
   return;}
  if(this.phase==="roundEnd"){this.phaseT-=dt;this.updateFx(dt);if(this.phaseT<=0){if(this.wins[0]>=2||this.wins[1]>=2)this.phase="matchEnd";else{this.round++;this.resetRound();}}return;}
  if(this.phase!=="fight")return;
  if(this.p[0].hp<=0||this.p[1].hp<=0){this.endRound();return;}
  if(this.hitStop>0){this.hitStop-=dt;return;}
  this.timer-=dt;
  for(let i=0;i<2;i++)this.stepFighter(i,dt,inputs[i]||{});
  this.stepProjectiles(dt);this.updateFx(dt);
  if(this.p[0].hp<=0||this.p[1].hp<=0||this.timer<=0)this.endRound();
 }
 stepFighter(i,dt,inp){
  const f=this.p[i],o=this.p[1-i];
  f.atkCd-=dt;f.ablCd-=dt;f.dashCd-=dt;f.hurtT-=dt;f.animT+=dt;if(f.transformT>0){f.transformT-=dt;if(Math.random()<.35)this.burst(f.x+(Math.random()-.5)*60,f.y-Math.random()*198,f.def.aura,1);}
  if(f.stateT>0){f.stateT-=dt;if(f.stateT<=0)f.state="idle";}
  const busy=f.state==="attack"||f.state==="ability"||f.state==="hurt";
  // TECH: combo timer decay
  if(f.comboT>0){f.comboT-=dt;if(f.comboT<=0)f.combo=0;}
  if(f.parryT>0)f.parryT-=dt;
  // TECH: parry window opens on a fresh block tap (not holding)
  if(inp.block&&!f.wasBlock&&f.onGround&&!busy)f.parryT=.18;
  f.wasBlock=!!inp.block;
  // TECH: dash-cancel — dash out of attack/ability recovery
  if(inp.dash&&(f.state==="attack"||f.state==="ability")&&f.dashCd<=0){
   f.state="dash";f.stateT=.18;f.dashT=.18;f.dashCd=.8;
   const dir=(inp.x||0)!==0?Math.sign(inp.x):f.face;f.face=dir;f.vx=dir*860;
   this.burst(f.x,f.y-92,"#7dffd4",10);
   this.particles.push({x:f.x,y:f.y-270,vx:0,vy:-40,life:.55,text:"DASH-CANCEL!",color:"#7dffd4"});
  }
  f.blocking=!!inp.block&&f.onGround&&!busy;
  if(!busy&&!f.blocking){
   const mv=clamp(inp.x||0,-1,1);
   if(f.dashT>0){f.dashT-=dt;}
   else f.vx=mv*f.def.speed*(f.speedMult||1)*(f.transformT>0?1.18:1);
   if(mv!==0)f.face=mv>0?1:-1; else f.face=o.x>=f.x?1:-1;
   if(inp.jump&&f.onGround){f.vy=-800;f.onGround=false;}
   if(inp.dash&&f.dashCd<=0&&(f.onGround||!f.airDashUsed)){ // TECH: air dash once per jump
    if(!f.onGround){f.airDashUsed=true;f.vy=Math.min(f.vy,0);}
    const dir=(inp.x||0)!==0?Math.sign(inp.x):f.face;f.face=dir;
    f.dashT=.18;f.dashCd=.8;f.vx=dir*860;f.state="dash";f.stateT=.18;this.burst(f.x,f.y-92,f.def.color,8);}
   else if(inp.ult&&f.meter>=100)this.startUlt(i);
   else if(inp.atk&&f.atkCd<=0)this.startAttack(i,false);
   else if(inp.abl&&f.ablCd<=0)this.startAttack(i,true);
  }
  if(!f.onGround){f.vy+=1950*dt;f.y+=f.vy*dt;if(f.y>=GROUND){f.y=GROUND;f.vy=0;f.onGround=true;f.airDashUsed=false;this.burst(f.x,floorYFor(this.mapId)-3,'#d8c9a8',12);}}
  // TECH: wall bounce — hard knockback into the arena edge bounces back + bonus damage
  const rawX=f.x+f.vx*dt;
  if((rawX<ARENA.l||rawX>ARENA.r)&&f.state==="hurt"&&Math.abs(f.vx)>240){
   f.x=rawX<ARENA.l?ARENA.l:ARENA.r;f.vx=-f.vx*.72;f.hp=Math.max(0,f.hp-3);f.hurtT=.3;
   this.shake=Math.max(this.shake,7);this.burst(f.x,f.y-140,"#ffd83d",16);
   this.particles.push({x:f.x,y:f.y-280,vx:0,vy:-50,life:.8,text:"WALL BOUNCE!",color:"#ffd83d"});
  }else f.x=clamp(rawX,ARENA.l,ARENA.r);
  if(Math.abs(f.x-o.x)<76&&Math.abs(f.y-o.y)<160)f.x=clamp(f.x+(f.x<o.x?-1:1)*90*dt,ARENA.l,ARENA.r);
 }
 startAttack(i,ability){
  const f=this.p[i];
  f.state=ability?"ability":"attack";f.stateT=ability?.55:.38;
  if(ability)f.ablCd=2.6;else f.atkCd=.45;
  f.vx=f.face*(ability?40:120);
  const delay=ability?180:130;
  setTimeout(()=>{if(this.phase!=="fight"||f.hp<=0||this.frozen)return;
   if(ability){this.projectiles.push({x:f.x+f.face*72,y:f.y-140,vx:f.face*690,owner:i,dmg:Math.round(f.def.ablDmg*(f.dmgMult||1)*(f.transformT>0?1.3:1)),color:f.def.proj,r:22,life:1.6});this.burst(f.x+f.face*72,f.y-140,f.def.color,14);}
   else if(overlaps(attackHitbox(f),fighterBox(this.p[1-i])))this.damage(1-i,Math.round(f.def.dmg*(f.dmgMult||1)*(f.transformT>0?1.3:1)),f.face,i);
  },delay);
 }
 startUlt(i){
  const f=this.p[i];if(f.meter<100||this.phase!=="fight")return false;
  f.meter=0;this.matchStats[i].ults++;f.state="ability";f.stateT=ULT_DUR;f.vx=0;f.vy=0;
  this.phase="ult";this.phaseT=ULT_DUR;this.ultWho=i;this.ultFired=false;
  this.ultFromX=f.x;this.ultTargetX=this.p[1-i].x;this.ultDir=this.p[1-i].x>=f.x?1:-1;f.face=this.ultDir;
  this.burst(f.x,f.y-145,f.def.aura,30);return true;
 }
 unleashUlt(i){
  const f=this.p[i],o=this.p[1-i];this.shake=16;
  f.transformT=8; // transformation: aura + speed/damage boost for 8s
  this.burst(o.x,o.y-145,f.def.aura,42);this.burst(f.x,f.y-145,"#ffffff",24);
  const d=Math.abs(o.x-f.x);
  const amount=d<760?f.def.ultDmg:Math.ceil(f.def.ultDmg/3);
  o.dashT=0; // cinematic hit connects (reduced at long range)
  this.damage(1-i,amount,f.face,i,true);
  this.particles.push({x:W/2,y:196,vx:0,vy:-20,life:1,text:f.def.form+"!",color:f.def.aura});
 }
 damage(i,amount,dir,source=-1,isUlt=false){
  const f=this.p[i];if(f.dashT>0&&!isUlt)return;
  // TECH: parry — fresh block tap as the hit lands: no damage, attacker staggered
  if(!isUlt&&f.parryT>0&&f.face===-dir){
   f.parryT=0;f.meter=clamp(f.meter+18,0,100);this.hitStop=.09;this.shake=Math.max(this.shake,6);
   if(source>=0&&source!==i){const a=this.p[source];a.state="hurt";a.stateT=.55;a.vx=-dir*260;a.combo=0;a.comboT=0;}
   this.burst(f.x+f.face*50,f.y-150,"#7dffd4",22);
   this.particles.push({x:f.x,y:f.y-285,vx:0,vy:-55,life:.85,text:"PARRY!",color:"#7dffd4"});
   return;
  }
  const blocked=f.blocking&&f.face===-dir;
  const dealt=blocked?Math.ceil(amount*.25):amount;
  f.hp=Math.max(0,f.hp-dealt);f.hurtT=.25;
  f.meter=clamp(f.meter+dealt*1.1,0,100);
  if(source>=0&&source!==i){this.matchStats[source].dmg+=dealt;this.p[source].meter=clamp(this.p[source].meter+dealt*1.6,0,100);
   if(!blocked){const a=this.p[source];a.combo=(a.combo||0)+1;a.comboT=2.2; // TECH: combo counter
    if(a.combo>=2)this.particles.push({x:a.x,y:a.y-300,vx:0,vy:-45,life:.7,text:a.combo+" HITS!",color:"#ffd83d"});}}
  if(!blocked){f.combo=0;f.comboT=0;}f.state=blocked?"idle":"hurt";f.stateT=blocked?.1:.28;
  f.vx=dir*(blocked?160:300);this.hitStop=.045;
  this.burst(f.x,f.y-140,blocked?"#ffe89a":"#ffffff",blocked?6:14);
  this.particles.push({x:f.x,y:f.y-250,vx:0,vy:-55,life:.7,text:"-"+dealt,color:blocked?"#ffe89a":"#fff"});
 }
 stepProjectiles(dt){
  for(const pr of this.projectiles){pr.x+=pr.vx*dt;pr.life-=dt;
   const target=this.p[1-pr.owner];
   if(overlaps({x:pr.x-pr.r,y:pr.y-pr.r,w:pr.r*2,h:pr.r*2},fighterBox(target))){this.damage(1-pr.owner,pr.dmg,Math.sign(pr.vx),pr.owner);pr.life=0;}
   if(pr.x<0||pr.x>W)pr.life=0;}
  this.projectiles=this.projectiles.filter(p=>p.life>0);
 }
 burst(x,y,color,n){for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,s=60+Math.random()*220;this.particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-60,life:.35+Math.random()*.3,color,r:3+Math.random()*4});}}
 updateFx(dt){this.shake=Math.max(0,(this.shake||0)-dt*40);for(const p of this.particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=500*dt;p.life-=dt;}this.particles=this.particles.filter(p=>p.life>0);}
 endRound(){
  let w;if(this.p[0].hp===this.p[1].hp)w=this.wins[0]<=this.wins[1]?0:1;else w=this.p[0].hp>this.p[1].hp?0:1;
  this.winner=w;this.wins[w]++;this.p[w].state="victory";this.p[1-w].state="hurt";
  this.phase="roundEnd";this.phaseT=2.2;
 }
 snapshot(){return{mapId:this.mapId,p:this.p.map(f=>({x:Math.round(f.x),y:Math.round(f.y),face:f.face,hp:f.hp,state:f.state,stateT:Math.round((f.stateT||0)*100)/100,vx:Math.round(f.vx),onGround:f.onGround,animT:Math.round(f.animT*100)/100,blocking:f.blocking,ultFrame:f.ultFrame??null,ultRot:Math.round((f.ultRot||0)*100)/100,meter:Math.round(f.meter),combo:f.combo||0,transformT:Math.round(f.transformT*10)/10})),pr:this.projectiles.map(p=>({x:Math.round(p.x),y:Math.round(p.y),color:p.color,r:p.r})),timer:Math.ceil(this.timer),round:this.round,wins:this.wins,phase:this.phase,winner:this.winner,ultWho:this.ultWho,phaseT:Math.round(this.phaseT*100)/100,t:Date.now()};}
 applySnapshot(s){if(!s)return;if(s.mapId)this.mapId=s.mapId;s.p.forEach((sp,i)=>{const f=this.p[i],ox=f.x,oy=f.y;Object.assign(f,sp);f._rx=undefined;f._ry=undefined;if(Math.abs(sp.x-ox)<240)f.x=ox+(sp.x-ox)*.65;if(Math.abs(sp.y-oy)<240)f.y=oy+(sp.y-oy)*.65;});this.projectiles=s.pr||[];this.timer=s.timer;this.round=s.round;this.wins=s.wins;this.phase=s.phase;this.winner=s.winner;this.ultWho=s.ultWho??-1;this.phaseT=s.phaseT??this.phaseT;}
}
function cpuInput(sim,dt,state,diffId){
 const D=difficultyById(diffId||state.diff||"medium");
 state.t-=dt;const me=sim.p[1],foe=sim.p[0],d=foe.x-me.x,ad=Math.abs(d);
 if(state.t<=0){state.t=D.react+Math.random()*D.react;state.plan=Math.random();}
 const inp={x:0};
 if(sim.phase!=="fight")return inp;
 if(ad>198)inp.x=Math.sign(d);
 else if(ad<70&&state.plan<.25)inp.x=-Math.sign(d);
 else inp.x=state.plan<.35+D.aggro*.5?Math.sign(d)*.7:0;
 if(D.ult&&me.meter>=100&&ad<690)inp.ult=true;
 if(ad<138&&Math.random()<.02+D.aggro*.05)inp.atk=true;
 if(ad>238&&ad<690&&me.ablCd<=0&&Math.random()<D.abl)inp.abl=true;
 // block / parry: harder bots tap block right as you attack (parry timing)
 if(ad<170&&foe.state==="attack"&&Math.random()<D.block)inp.block=true;
 else if(ad<130&&Math.random()<D.block*.12)inp.block=true;
 if(Math.random()<.004+D.tech*.008)inp.jump=true;
 if(ad>345&&Math.random()<.004+D.tech*.012)inp.dash=true;
 // TECH: dash-cancel out of own attack, air dash to chase (hard/nightmare)
 if((me.state==="attack"||me.state==="ability")&&Math.random()<D.tech*.09){inp.dash=true;inp.x=Math.sign(d);}
 if(!me.onGround&&ad>220&&Math.random()<D.tech*.05){inp.dash=true;inp.x=Math.sign(d);}
 return inp;
}
if(typeof module!=="undefined")module.exports={MAPS,mapById,isLandscape,menuStageSize,shouldSuggestLandscape,flipLabel,cleanChatText,dmThreadKey,isBanned,isMuted,grantCap,canModerate,DIFFICULTIES,difficultyById,roomShareText,START_RATING,expectedScore,ratingDelta,ratingTier,findMatch,smoothPose,footAnchor,contactShadow,floorYFor,SPRITE_FEET_Y,W,H,GROUND,ARENA,FIGHTERS,ULT_DUR,ULT_IMPACT,fitView,ultPath,QUESTS,QUEST_LINES,defaultProgress,questLineDone,questLineText,isUnlocked,Sim,makeRoomCode,attackHitbox,fighterBox,overlaps,cpuInput,clamp,sanitizeUsername,syntheticEmail,validateCreds};

if(typeof document!=="undefined"){
const $=id=>document.getElementById(id);
const canvas=$("game"),ctx=canvas.getContext("2d");
let view=fitView(W,H);
function resizeCanvas(){
 const r=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
 canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));
 view=fitView(canvas.width,canvas.height); // uniform scale: never stretched/smushed
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
}
addEventListener("resize",()=>{resizeCanvas();if(isLandscape(innerWidth,innerHeight))hideRotatePrompt();});
addEventListener("orientationchange",()=>setTimeout(()=>{resizeCanvas();if(isLandscape(innerWidth,innerHeight))hideRotatePrompt();},60));
/* Screen rotation: fullscreen + landscape lock where the browser allows it,
   CSS prompt fallback (e.g. iPhone Safari). Portrait letterbox always works. */
let flippedControls=false;
try{flippedControls=localStorage.getItem("aod_flip_controls")==="1";}catch(e){}
function applyFlipControls(){
 document.body.classList.toggle("flipped-controls",flippedControls);
 for(const id of ["flipBtn","flipPauseBtn"]){const b=$(id);if(b)b.lastChild.textContent=flipLabel(flippedControls);}
}
function toggleFlipControls(){
 flippedControls=!flippedControls;
 try{localStorage.setItem("aod_flip_controls",flippedControls?"1":"0");}catch(e){}
 applyFlipControls();
}
function showRotatePrompt(){$("rotatePrompt").classList.remove("hidden");}
function hideRotatePrompt(){const p=$("rotatePrompt");if(p)p.classList.add("hidden");}
async function rotateScreen(){
 try{
  if(document.fullscreenElement){ // already rotated/fullscreen: undo
   if(screen.orientation&&screen.orientation.unlock)screen.orientation.unlock();
   await document.exitFullscreen();hideRotatePrompt();setTimeout(resizeCanvas,80);return true;
  }
  const el=document.documentElement;
  if(el.requestFullscreen)await el.requestFullscreen();
  else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen();
  if(screen.orientation&&screen.orientation.lock)await screen.orientation.lock("landscape");
  hideRotatePrompt();setTimeout(resizeCanvas,80);return true;
 }catch(e){showRotatePrompt();return false;} // browser refused: prompt to turn phone manually
}
function maybeSuggestLandscape(){ // once ever, on first match start in portrait
 let seen=false;try{seen=localStorage.getItem("aod_rotate_suggested")==="1";}catch(e){}
 if(!shouldSuggestLandscape(innerWidth,innerHeight,seen))return;
 try{localStorage.setItem("aod_rotate_suggested","1");}catch(e){}
 showRotatePrompt();
}
const fightersImg=new Image();fightersImg.src="assets/fighters-hd.webp";
ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
const decorImg=new Image();decorImg.src="assets/decor.webp";
const mapImgs={};MAPS.forEach(m=>{const im=new Image();im.src=m.file;mapImgs[m.id]=im;});
let selectedMap=MAPS[Math.floor(Math.random()*MAPS.length)].id,matchQueue=null,oppRating=START_RATING;
let selected=0,mode="menu",sim=null,paused=false,last=0,acc=0;
let menuHero=null,menuHeroIdx=-1; // persistent menu hero so idle animation is smooth
let cpuState={t:0,plan:0};
const keys={},touch={x:0,jump:false,atk:false,abl:false,dash:false,block:false,ult:false};
let online=null,account=null,draft=null,matchNames=["",""],matchPfps=["",""],resultRecorded=false; // {role,code,ref,guestInput,unsub,lastSend}
const frameFor=f=>{
 if(f.ultFrame!==null&&f.ultFrame!==undefined)return f.ultFrame;
 if(f.state==="attack")return f.stateT>.18?3:4;
 if(f.state==="ability")return 5;
 if(f.state==="hurt")return 6;
 if(f.state==="victory")return 7;
 if(!f.onGround)return 2;
 if(f.state==="dash")return 1;
 if(Math.abs(f.vx)>20)return 1;
 return 0;
};
let frameDt=1/60; // real frame time: pose/crossfade stay smooth at any refresh rate
function drawFighter(f,idx,ghost,scale){
 const row=FIGHTERS.indexOf(f.def),col=frameFor(f),sc=scale||1;
 const h=(f.transformT>0?292:266)*sc,w=h,anchor=footAnchor(h);
 const ps=smoothPose(f,frameDt);
 // longer eased crossfade between poses (~170ms, faster for attacks)
 if(f._frame!==col){f._prev=f._frame===undefined?col:f._frame;f._frame=col;f._blend=0;}
 f._blend=Math.min(1,(f._blend||0)+frameDt*(f.state==="attack"||f.state==="hurt"?9:6));
 const blend=f._blend*f._blend*(3-2*f._blend); // smoothstep
 // render-interpolated position (60fps sim, smooth display)
 const rx=f._rx!==undefined?f._rx:f.x,ry=f._ry!==undefined?f._ry:f.y;
 const floor=floorYFor(sim?sim.mapId:selectedMap);
 // feet planted: grounded baseline IS the map floor line; offset blends out as they jump
 const groundBlend=clamp(1-(GROUND-ry)/70,0,1);
 const baseY=ry+(floor-GROUND)*groundBlend;
 const running=f.onGround&&Math.abs(f.vx)>20;
 const runBob=running?Math.abs(Math.sin(f.animT*11))*-5:0; // stride lift only, shadow reacts
 // footfall dust on each stride while running on the ground
 if(running&&!ghost&&sim){const step=Math.floor(f.animT*11/Math.PI);
  if(f._step!==step){f._step=step;sim.particles.push({x:rx-f.face*26,y:floor-3,vx:-f.face*46,vy:-26,life:.34,color:"#d8c9a8",r:3.5});}}
 // afterimage trail on fast motion hides frame swaps
 if(!ghost&&(f.state==="dash"||Math.abs(f.vx)>520||(sim&&sim.phase==="ult"))){
  f.trail=f.trail||[];f.trail.push({x:rx,y:baseY,face:f.face,col,rot:f.ultRot||0,life:.22});
  if(f.trail.length>8)f.trail.shift();
 }
 if(f.trail)for(const t of f.trail){t.life-=frameDt;
  if(t.life>0&&fightersImg.complete&&fightersImg.naturalWidth){ctx.save();ctx.globalAlpha=t.life*.55;
   ctx.translate(t.x,t.y);ctx.rotate((t.rot||0)*t.face);ctx.scale(t.face,1);
   ctx.drawImage(fightersImg,t.col*320,row*320,320,320,-w/2,-anchor,w,h);ctx.restore();}}
 if(f.trail)f.trail=f.trail.filter(t=>t.life>0);
 // contact shadow: pinned to the floor under the feet, shrinks/fades with jump height
 if(!ghost){const sh=contactShadow(floor-baseY,sc);
  ctx.save();ctx.fillStyle="rgba(0,0,0,"+sh.alpha.toFixed(3)+")";
  ctx.beginPath();ctx.ellipse(rx,floor+6*sc,sh.rx,sh.ry,0,0,7);ctx.fill();
  ctx.fillStyle="rgba(0,0,0,"+(sh.alpha*.55).toFixed(3)+")"; // darker core right under feet
  ctx.beginPath();ctx.ellipse(rx,floor+5*sc,sh.rx*.55,sh.ry*.62,0,0,7);ctx.fill();ctx.restore();}
 ctx.save();ctx.translate(rx+ps.weightX*f.face*sc,baseY+runBob);
 ctx.rotate((f.ultRot||0)*f.face+ps.lean*f.face*.35);
 ctx.scale(f.face*ps.sx,ps.sy);
 ctx.transform(1,0,ps.skew,1,0,0); // procedural skew: body bends through the motion
 if(f.transformT>0){ctx.save();ctx.globalAlpha=.30+Math.sin(performance.now()/90)*.12;ctx.fillStyle=f.def.aura;ctx.beginPath();ctx.ellipse(0,-anchor*.52,88*sc,146*sc,0,0,7);ctx.fill();ctx.restore();}
 if(f.hurtT>0&&Math.floor(f.hurtT*20)%2===0)ctx.globalAlpha=.55;
 if(f.blocking){ctx.strokeStyle="#ffe89a";ctx.lineWidth=6;ctx.beginPath();ctx.arc(40*sc,-anchor*.52,86*sc,-1.2,1.2);ctx.stroke();}
 if(fightersImg.complete&&fightersImg.naturalWidth){
  /* Draw in horizontal bands, top bands swaying more than the feet —
     hair/cloth lag illusion that sells continuous motion. */
  const bands=[0,.42,.70,1];
  const drawFrame=(c,alpha,xOff)=>{
   ctx.save();ctx.globalAlpha*=alpha;
   for(let i=0;i<3;i++){const y0=bands[i],y1=bands[i+1],mid=(y0+y1)/2;
    const sway=(ps.swayPx||0)*(1-mid)*sc;
    ctx.drawImage(fightersImg,c*320,row*320+y0*320,320,(y1-y0)*320,
     -w/2+xOff+sway,-anchor+y0*h,w,(y1-y0)*h+1.5);}
   ctx.restore();};
  if(blend<1&&f._prev!==col)drawFrame(f._prev,1-blend,-6*(1-blend)*sc);
  drawFrame(col,blend,4*(1-blend)*sc);
 }
 ctx.restore();
}
function drawDecor(name,x,y,w){
 const i=DECOR.indexOf(name);if(i<0)return;const h=w;
 ctx.drawImage(decorImg,(i%7)*192,Math.floor(i/7)*192,192,192,x-w/2,y-h,w,h);
}
let ultTrail=[];
function draw(){
 ctx.setTransform(1,0,0,1,0,0);
 const bg=ctx.createLinearGradient(0,0,0,canvas.height);bg.addColorStop(0,"#141f42");bg.addColorStop(1,"#0b1026");
 ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.translate(view.ox,view.oy);ctx.scale(view.scale,view.scale);
 ctx.save();ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();
 // ult camera: zoom + pan following the attacker
 if(sim&&sim.phase==="ult"&&sim.ultWho>=0){
  const a=sim.p[sim.ultWho],o=sim.p[1-sim.ultWho],t=ULT_DUR-sim.phaseT;
  const z=1+.34*Math.sin(Math.PI*clamp(t/ULT_DUR,0,1));
  const fx=clamp((a.x+o.x)/2,400,880),fy=clamp((a.y+o.y)/2-120,250,505);
  ctx.translate(W/2,H/2);ctx.scale(z,z);ctx.translate(-fx,-fy);
 }
 if(sim&&sim.shake>0)ctx.translate((Math.random()-.5)*sim.shake,(Math.random()-.5)*sim.shake);
 const map=mapById(sim?sim.mapId:selectedMap),mimg=mapImgs[map.id];
 const midX=sim?(sim.p[0].x+sim.p[1].x)/2:W/2,par=clamp((midX-W/2)*-.035,-26,26);
 if(mimg&&mimg.complete&&mimg.naturalWidth){
  // cover-fit wide art, slight parallax drift; ground line of art sits near GROUND
  const scale=Math.max((W+80)/mimg.naturalWidth,H/mimg.naturalHeight);
  const dw=mimg.naturalWidth*scale,dh=mimg.naturalHeight*scale;
  ctx.drawImage(mimg,(W-dw)/2+par,H-dh-34+(map.floorY-GROUND),dw,dh);
 }else{const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,"#1b2a52");sky.addColorStop(1,"#4e8f3a");ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);}
 // ambient motes drifting (depth cue)
 ctx.save();ctx.globalAlpha=.35;ctx.fillStyle="#fff";
 for(let i=0;i<26;i++){const mx=(i*197+performance.now()*.012*(1+i%3))%(W+40)-20,my=90+((i*89)%420)+Math.sin(performance.now()/700+i)*10;
  ctx.beginPath();ctx.arc(mx+par*1.6,my,2+(i%3),0,7);ctx.fill();}
 ctx.restore();
 // arena floor aligned to GROUND, tinted per map
 const fy=map.floorY||GROUND;
 const fg=ctx.createLinearGradient(0,fy,0,H);fg.addColorStop(0,map.ground);fg.addColorStop(1,"#14101e");
 ctx.fillStyle=fg;ctx.fillRect(0,fy,W,H-fy);
 ctx.fillStyle=map.edge;ctx.fillRect(0,fy,W,5);
 ctx.save();ctx.globalAlpha=.22;ctx.fillStyle="#000";
 for(let x=0;x<W;x+=86)ctx.fillRect(x,fy+16,44,H-fy-16);
 ctx.restore();
 if(!sim){ // menu stage: selected fighter big in the center, animated idle over the map
  if(!menuHero||menuHeroIdx!==selected){menuHero=makeFighter(FIGHTERS[selected],612,1);menuHeroIdx=selected;}
  menuHero.x=612;menuHero.y=GROUND;menuHero.face=1;menuHero.animT+=frameDt;
  // soft spotlight so the hero pops from the stage art
  const spot=ctx.createRadialGradient(612,430,40,612,430,330);
  spot.addColorStop(0,"rgba(255,236,170,.30)");spot.addColorStop(1,"rgba(255,236,170,0)");
  ctx.fillStyle=spot;ctx.fillRect(240,80,760,560);
  drawFighter(menuHero,0,false,1.48);
  ctx.restore();return;
 }
 for(const pr of sim.projectiles){ctx.fillStyle=pr.color;ctx.beginPath();ctx.arc(pr.x,pr.y,pr.r,0,7);ctx.fill();ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(pr.x,pr.y,pr.r*.45,0,7);ctx.fill();}
 if(sim.phase==="ult"&&sim.ultWho>=0){const a=sim.p[sim.ultWho];
  ultTrail.push({def:a.def,x:a.x,y:a.y,face:a.face,ultFrame:a.ultFrame,ultRot:a.ultRot,state:"idle",stateT:0,vx:0,animT:a.animT,hurtT:0,blocking:false,onGround:false,transformT:0});
  if(ultTrail.length>10)ultTrail.shift();
 }else ultTrail=[];
 ultTrail.forEach((g,i)=>{ctx.save();ctx.globalAlpha=.08+i*.03;drawFighter(g,sim.ultWho);ctx.restore();});
 drawFighter(sim.p[0],0);drawFighter(sim.p[1],1);
 for(const p of sim.particles){
  if(p.text){ctx.font="900 26px Verdana";ctx.textAlign="center";ctx.fillStyle=p.color;ctx.strokeStyle="#000";ctx.lineWidth=4;ctx.strokeText(p.text,p.x,p.y);ctx.fillText(p.text,p.x,p.y);}
  else{ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.r,p.r);}
 }
 ctx.restore();
 if(sim&&sim.phase==="ult"&&sim.ultWho>=0)drawUltFx(sim.p[sim.ultWho]);
}
function drawUltFx(f){
 const t=ULT_DUR-sim.phaseT,opp=sim.p[1-sim.ultWho];
 // dark vignette edges, world + moving fighter stay visible
 const vg=ctx.createRadialGradient(W/2,H/2,H*.32,W/2,H/2,H*.85);
 vg.addColorStop(0,"rgba(5,0,18,0)");vg.addColorStop(1,"rgba(5,0,18,.72)");
 ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
 // speed lines rushing past during leap/dive
 if(t>.5&&t<ULT_IMPACT){
  ctx.save();ctx.strokeStyle=f.def.aura;ctx.globalAlpha=.5;ctx.lineWidth=3;
  for(let i=0;i<22;i++){const y=(i*53+t*1100)%H,x=(i*173+t*700)%W;
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-f.face*90,y+34);ctx.stroke();}
  ctx.restore();
 }
 // impact: flash, shockwave rings, debris at opponent
 if(t>=ULT_IMPACT){
  const k=clamp((t-ULT_IMPACT)/.7,0,1);
  ctx.fillStyle="rgba(255,255,255,"+Math.max(0,.8-k*1.6)+")";ctx.fillRect(0,0,W,H);
  ctx.save();ctx.strokeStyle=f.def.aura;ctx.lineWidth=8-k*5;
  for(let i=0;i<3;i++){ctx.globalAlpha=Math.max(0,.9-k-i*.25);ctx.beginPath();
   ctx.ellipse(opp.x,floorYFor(sim.mapId)-4,50+k*330+i*66,15+k*84+i*22,0,0,7);ctx.stroke();}
  ctx.restore();
  ctx.fillStyle="#5b4632";
  for(let i=0;i<22;i++){const a=i*2.4,d=k*(110+((i*53)%220));
   ctx.save();ctx.translate(opp.x+Math.cos(a)*d,floorYFor(sim.mapId)-4-Math.abs(Math.sin(a))*k*185);
   ctx.rotate(a+k*6);ctx.fillRect(-7,-5,14,10);ctx.restore();}
 }
 ctx.fillStyle="#000";ctx.fillRect(0,H-150,W,96);
 ctx.fillStyle=f.def.aura;ctx.fillRect(0,H-150,W,7);ctx.fillRect(0,H-61,W,7);
 ctx.textAlign="center";ctx.fillStyle="#fff";ctx.font="900 30px Verdana";
 ctx.fillText(f.def.name.toUpperCase(),W/2,H-112);
 ctx.font="900 46px Verdana";ctx.fillStyle="#ffd83d";ctx.strokeStyle="#000";ctx.lineWidth=6;
 ctx.strokeText(f.def.ult,W/2,H-66);ctx.fillText(f.def.ult,W/2,H-66);
}
function localInput(){
 const inp={x:touch.x,jump:touch.jump,atk:touch.atk,abl:touch.abl,dash:touch.dash,block:touch.block,ult:touch.ult};
 if(keys.a||keys.arrowleft)inp.x=-1;if(keys.d||keys.arrowright)inp.x=1;
 if(keys.w||keys.arrowup)inp.jump=true;
 if(keys.j)inp.atk=true;if(keys.k)inp.abl=true;if(keys.l||keys.shift)inp.dash=true;if(keys.u)inp.ult=true;
 if(keys.s||keys.arrowdown)inp.block=true;
 touch.atk=touch.abl=touch.dash=touch.jump=touch.ult=false;
 return inp;
}
function updateHud(){
 if(!sim)return;
 $("hp1").style.width=(sim.p[0].hp/sim.p[0].maxHp*100)+"%";
 $("hp2").style.width=(sim.p[1].hp/sim.p[1].maxHp*100)+"%";
 $("timer").textContent=Math.max(0,Math.ceil(sim.timer));
 $("wins1").innerHTML="<span class=winDot></span>".repeat(sim.wins[0]);$("wins2").innerHTML="<span class=winDot></span>".repeat(sim.wins[1]);
 $("ult1").style.width=sim.p[0].meter+"%";$("ult2").style.width=sim.p[1].meter+"%";
 $("ult1").classList.toggle("full",sim.p[0].meter>=100);$("ult2").classList.toggle("full",sim.p[1].meter>=100);
 const mine=online&&online.role==="guest"?sim.p[1]:sim.p[0];
 $("ultBtn").classList.toggle("ready",mine.meter>=100);
 $("name1").textContent=(matchNames[0]?matchNames[0]+" · ":"")+sim.p[0].def.name+(sim.p[0].transformT>0?" · "+sim.p[0].def.form:"");
 $("name2").textContent=(matchNames[1]?matchNames[1]+" · ":"")+sim.p[1].def.name+(sim.p[1].transformT>0?" · "+sim.p[1].def.form:"")+(mode==="cpu"?" (CPU)":"");
 const mineCombo=(online&&online.role==="guest"?sim.p[1]:sim.p[0]).combo||0;
 const ce=$("combo");ce.textContent=mineCombo>=2?mineCombo+" HIT COMBO!":"";
 ce.classList.toggle("hidden",mineCombo<2);
 const b=$("banner");
 if(sim.phase==="intro"){b.textContent="ROUND "+sim.round;b.classList.remove("hidden");}
 else if(sim.phase==="roundEnd"){b.textContent="K.O.!";b.classList.remove("hidden");}
 else b.classList.add("hidden");
}
function startMatch(c1,c2,m,names,pfps,mapId){
 const mine=m==="online"&&online&&online.role==="guest"?c2:c1;
 if(!isUnlocked(prog,mine)){setStatus(FIGHTERS[mine].name+" is locked. "+lockText(mine));return;}
 if(account&&isBanned(account)){setStatus("You are banned"+(account.banReason?": "+account.banReason:"")+".");return;}
 sim=new Sim(c1,c2,mapId||selectedMap);mode=m;paused=false;cpuState={t:0,plan:0};resultRecorded=false;
 matchNames=names||[account?account.username:"Guest",m==="cpu"?"CPU":"Guest"];
 matchPfps=pfps||[profilePfpSrc(account||guestProfile()),fighterPfpData(c2)];
 $("pfp1").src=matchPfps[0];$("pfp2").src=matchPfps[1];
 $("name1").textContent=FIGHTERS[c1].name;$("name2").textContent=FIGHTERS[c2].name+(m==="cpu"?" (CPU)":"");
 $("menu").classList.add("hidden");$("victory").classList.add("hidden");$("pause").classList.add("hidden");
 $("hud").classList.remove("hidden");$("touch").classList.remove("hidden");
 maybeSuggestLandscape();
}
function endMatch(){
 const iAmP1=!online||online.role==="host";
 const won=(sim.winner===0)===iAmP1;
 $("victoryTitle").textContent=mode==="cpu"?(won?"VICTORY!":"DEFEAT"):(won?"YOU WIN!":"YOU LOSE");
 $("victoryText").textContent=FIGHTERS[sim.p[sim.winner].def===sim.p[0].def?FIGHTERS.indexOf(sim.p[0].def):FIGHTERS.indexOf(sim.p[1].def)].name+" wins "+sim.wins[0]+" - "+sim.wins[1];
 const vc=$("victoryCanvas").getContext("2d");vc.clearRect(0,0,220,220);
 const row=FIGHTERS.indexOf(sim.p[sim.winner].def);
 vc.drawImage(fightersImg,7*320,row*320,320,320,10,10,200,200);
 $("victory").classList.remove("hidden");$("touch").classList.add("hidden");
 const firstEnd=!resultRecorded;if(firstEnd){resultRecorded=true;awardMatch(won);}
 if(account&&firstEnd){const key=won?"wins":"losses";account[key]=(account[key]||0)+1;refreshProfileUI();
  if(db)db.collection("arenaPlayers").doc(account.uid).set({[key]:firebase.firestore.FieldValue.increment(1),main:selected,updated:Date.now()},{merge:true}).catch(()=>{});}
}
function loop(ts){
 requestAnimationFrame(loop);
 const dt=Math.min(.05,(ts-last)/1000||0);last=ts;frameDt=clamp(dt,.001,.033);
 if(sim)sim.frozen=paused;
 if(sim&&!paused&&mode!=="menu"){
  if(online&&online.role==="guest"){
   const now=Date.now();
   if(now-online.lastSend>80){online.lastSend=now;online.ref.update({guestInput:{...peekInput(),t:now}}).catch(()=>{});}
  }else{
   acc+=dt;const step=1/60;let n=0;
   for(const f of sim.p){f._px=f.x;f._py=f.y;}
   while(acc>=step&&n<4){
    const inp1=localInput();
    let inp2;
    if(mode==="cpu")inp2=cpuInput(sim,step,cpuState,botDiff);
    else if(online&&online.role==="host")inp2=online.guestInput||{};
    else inp2={};
    sim.step(step,[inp1,inp2]);acc-=step;n++;
   }
   const alpha=clamp(acc/step,0,1); // interpolate render pos between 60Hz steps
   for(const f of sim.p){f._rx=(f._px!==undefined?f._px:f.x)+(f.x-(f._px!==undefined?f._px:f.x))*alpha;
    f._ry=(f._py!==undefined?f._py:f.y)+(f.y-(f._py!==undefined?f._py:f.y))*alpha;}
   if(online&&online.role==="host"){
    const now=Date.now();
    if(now-online.lastSend>80){online.lastSend=now;online.ref.update({snapshot:sim.snapshot()}).catch(()=>{});}
   }
  }
  if(sim.phase==="matchEnd"&&$("victory").classList.contains("hidden"))endMatch();
  updateHud();
 }
 draw();
}
function peekInput(){ // guest: read without consuming touch pulses twice
 const inp={x:touch.x,jump:touch.jump,atk:touch.atk,abl:touch.abl,dash:touch.dash,block:touch.block,ult:touch.ult};
 if(keys.a||keys.arrowleft)inp.x=-1;if(keys.d||keys.arrowright)inp.x=1;
 if(keys.w||keys.arrowup)inp.jump=true;if(keys.j)inp.atk=true;if(keys.k)inp.abl=true;if(keys.l)inp.dash=true;if(keys.s)inp.block=true;if(keys.u)inp.ult=true;
 touch.atk=touch.abl=touch.dash=touch.jump=touch.ult=false;return inp;
}
/* Character select */
const grid=$("charGrid");
FIGHTERS.forEach((f,i)=>{
 const b=document.createElement("button");b.className="char"+(i===0?" sel":"");
 const c=document.createElement("canvas");c.width=320;c.height=320;
 const drawIcon=()=>c.getContext("2d").drawImage(fightersImg,0,i*320,320,320,0,0,320,320);
 if(fightersImg.complete)drawIcon();else fightersImg.addEventListener("load",drawIcon);
 b.append(c);const t=document.createElement("b");t.textContent=f.name;b.append(t);
 const s=document.createElement("span");s.textContent=f.desc;b.append(s);const lt=document.createElement("span");lt.className="lockTag";b.append(lt);
 b.onclick=()=>trySelect(i);
 grid.append(b);
});
let botDiff="medium";try{botDiff=localStorage.getItem("aod_bot_diff")||"medium";}catch(e){}
function refreshDiff(){document.querySelectorAll(".diffBtn").forEach(b=>b.classList.toggle("sel",b.dataset.diff===botDiff));}
document.querySelectorAll(".diffBtn").forEach(b=>b.onclick=()=>{botDiff=b.dataset.diff;
 try{localStorage.setItem("aod_bot_diff",botDiff);}catch(e){}refreshDiff();
 setStatus("Bot difficulty: "+difficultyById(botDiff).name);});
refreshDiff();
$("helpBtn").onclick=()=>showOnly("help");
$("helpPauseBtn").onclick=()=>{$("pause").classList.add("hidden");showOnly("help");};
$("closeHelpBtn").onclick=()=>showOnly(mode==="menu"?"menu":"menu");
$("cpuBtn").onclick=()=>{online=null;let cpu=Math.floor(Math.random()*6);if(cpu===selected)cpu=(cpu+1)%6;oppRating=START_RATING;
 startMatch(selected,cpu,"cpu",null,null,selectedMap);
 const D=difficultyById(botDiff);sim.p[1].dmgMult=D.dmgMult;sim.p[1].speedMult=D.speedMult;cpuState.diff=botDiff;
 setStatus("");$("name2").textContent=FIGHTERS[cpu].name+" ("+D.name+" CPU)";};
$("pauseBtn").onclick=()=>{if(mode==="cpu"){paused=true;$("pause").classList.remove("hidden");}};
$("resumeBtn").onclick=()=>{paused=false;$("pause").classList.add("hidden");};
$("rotateBtn").onclick=rotateScreen;$("rotatePauseBtn").onclick=rotateScreen;
$("portraitRotateBtn").onclick=rotateScreen;
$("flipBtn").onclick=toggleFlipControls;$("flipPauseBtn").onclick=toggleFlipControls;
$("rotateNowBtn").onclick=rotateScreen;
$("rotateDismissBtn").onclick=hideRotatePrompt;
applyFlipControls();
$("quitBtn").onclick=toMenu;$("menuBtn").onclick=toMenu;
$("rematchBtn").onclick=()=>{
 if(online){$("status").textContent="Rematch: create/join a new room.";toMenu();return;}
 startMatch(FIGHTERS.indexOf(sim.p[0].def),FIGHTERS.indexOf(sim.p[1].def),"cpu",null,null,sim.mapId);
};
function toMenu(){
 if(typeof cancelMatchmaking==="function")cancelMatchmaking(true);
 mode="menu";sim=null;paused=false;
 if(online&&online.unsub)online.unsub();online=null;
 $("menu").classList.remove("hidden");$("hud").classList.add("hidden");$("touch").classList.add("hidden");
 $("pause").classList.add("hidden");$("victory").classList.add("hidden");$("banner").classList.add("hidden");
 $("auth").classList.add("hidden");$("profile").classList.add("hidden");
}
/* Online (Firestore, host-authoritative) */
const FIREBASE_CONFIG={apiKey:"AIzaSyBrU_Lt25vXnw2q8wvHJX1IThhwiKIwXxk",authDomain:"anime-pixel-dungeon-b5a49.firebaseapp.com",projectId:"anime-pixel-dungeon-b5a49"};
let db=null,authWatched=false;
async function initFirebase(){
 if(db)return db;
 if(typeof firebase==="undefined")throw new Error("Firebase did not load (offline?)");
 if(!firebase.apps.length)firebase.initializeApp(FIREBASE_CONFIG);
 try{await firebase.auth().setPersistence(firebase.auth.Auth.Persistence.LOCAL);}catch(e){}
 db=firebase.firestore();
 if(!authWatched){authWatched=true;firebase.auth().onAuthStateChanged(u=>handleAuth(u).catch(()=>{}));}
 return db;
}
async function ensureOnlineAuth(){
 await initFirebase();
 if(!firebase.auth().currentUser){try{await firebase.auth().signInAnonymously();}catch(e){}}
 return db;
}
function setStatus(t){$("status").textContent=t;}
$("createBtn").onclick=async()=>{
 try{
  setStatus("Creating room...");
  const db=await ensureOnlineAuth();let code=makeRoomCode(),ref=db.collection("arenaRooms").doc(code);
  for(let tries=0;tries<5;tries++){const ex=await ref.get().catch(()=>null);if(!ex||!ex.exists)break;code=makeRoomCode();ref=db.collection("arenaRooms").doc(code);}
  await ref.set({hostChar:selected,guestChar:null,status:"waiting",guestInput:{},snapshot:null,created:Date.now(),mapId:selectedMap,hostProfile:publicProfile()});
  online={role:"host",code,ref,guestInput:{},lastSend:0};
  setStatus("Room code: "+code+" — tell your friend to join!");
  $("roomCodeBig").textContent=code;$("roomShare").classList.remove("hidden");$("shareStatus").textContent="";
  online.unsub=ref.onSnapshot(snap=>{
   const d=snap.data();if(!d)return;
   online.guestInput=d.guestInput||{};
   if(d.status==="ready"&&mode==="menu"){const gp=d.guestProfile||{};setStatus("Fighting "+(gp.name||"Guest")+"!");oppRating=gp.rating||START_RATING;startMatch(d.hostChar,d.guestChar,"online",[publicProfile().name,gp.name||"Guest"],[publicProfile().pfp,gp.pfp||fighterPfpData(d.guestChar)],d.mapId);}
  },err=>setStatus("Online error: "+err.message));
 }catch(e){setStatus("Could not create room: "+e.message+" (see README rules)");}
};
function roomShareUrl(code){return location.origin+location.pathname+"?room="+code;}
$("copyRoomBtn").onclick=async()=>{
 const code=$("roomCodeBig").textContent.trim();
 try{await navigator.clipboard.writeText(roomShareText(code,roomShareUrl(code)));
  $("shareStatus").textContent="Copied! Paste it to your friend.";}
 catch(e){$("shareStatus").textContent="Copy this code: "+code;}
};
$("shareRoomBtn").onclick=async()=>{
 const code=$("roomCodeBig").textContent.trim(),text=roomShareText(code,roomShareUrl(code));
 try{if(navigator.share)await navigator.share({title:"AREAS OF DOOM",text,url:roomShareUrl(code)});
  else{await navigator.clipboard.writeText(text);$("shareStatus").textContent="Copied! Paste it to your friend.";}}
 catch(e){/* user closed share sheet */}
};
try{const pre=new URLSearchParams(location.search).get("room");
 if(pre)$("roomInput").value=pre.toUpperCase().slice(0,5);}catch(e){}
$("joinBtn").onclick=async()=>{
 const code=$("roomInput").value.trim().toUpperCase();
 if(code.length!==5){setStatus("Enter the 5-letter room code.");return;}
 try{
  setStatus("Joining "+code+"...");
  const db=await ensureOnlineAuth();const ref=db.collection("arenaRooms").doc(code);
  const snap=await ref.get();
  if(!snap.exists){setStatus("Room not found. Check the code.");return;}
  const d=snap.data();
  if(d.status!=="waiting"){setStatus("That room already started.");return;}
  await ref.update({guestChar:selected,status:"ready",guestProfile:publicProfile()});
  online={role:"guest",code,ref,lastSend:0};
  const hp=d.hostProfile||{};oppRating=hp.rating||START_RATING;startMatch(d.hostChar,selected,"online",[hp.name||"Host",publicProfile().name],[hp.pfp||fighterPfpData(d.hostChar),publicProfile().pfp],d.mapId);
  online.unsub=ref.onSnapshot(s2=>{const dd=s2.data();if(dd&&dd.snapshot&&sim)sim.applySnapshot(dd.snapshot);},
   err=>setStatus("Online error: "+err.message));
 }catch(e){setStatus("Could not join: "+e.message+" (see README rules)");}
};
/* Controls */
addEventListener("keydown",e=>{keys[e.key.toLowerCase()]=true;if(["arrowup","arrowdown","arrowleft","arrowright"," "].includes(e.key.toLowerCase()))e.preventDefault();});
addEventListener("keyup",e=>{keys[e.key.toLowerCase()]=false;});
const stick=$("stick"),knob=$("knob");let stickId=null;
function stickMove(e){
 const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
 let dx=(e.clientX-cx)/(r.width/2),dy=(e.clientY-cy)/(r.height/2);
 const m=Math.hypot(dx,dy);if(m>1){dx/=m;dy/=m;}
 touch.x=Math.abs(dx)<.18?0:dx;touch.jump=dy<-.65;touch.block=dy>.65;
 knob.style.left=(34+dx*36)+"px";knob.style.top=(34+dy*36)+"px";
}
stick.addEventListener("pointerdown",e=>{stickId=e.pointerId;stick.setPointerCapture(e.pointerId);stickMove(e);});
stick.addEventListener("pointermove",e=>{if(e.pointerId===stickId)stickMove(e);});
const stickEnd=e=>{if(e.pointerId!==stickId)return;stickId=null;touch.x=0;touch.jump=false;touch.block=false;knob.style.left="34px";knob.style.top="34px";};
stick.addEventListener("pointerup",stickEnd);stick.addEventListener("pointercancel",stickEnd);
const bindBtn=(id,key)=>{const el=$(id);
 el.addEventListener("pointerdown",e=>{e.preventDefault();touch[key]=true;});
};
bindBtn("atkBtn","atk");bindBtn("ablBtn","abl");bindBtn("dashBtn","dash");bindBtn("ultBtn","ult");

/* Accounts + profile (username/password, gallery pfp/banner, model icons) */
function guestProfile(){return{username:"Guest",wins:0,losses:0,main:selected,pfp:"",banner:"",pfpFighter:selected,bannerDecor:"castle"};}
const cropCache={};
function cropData(img,sx,sy,sw,sh,w,h){
 const key=[img.src,sx,sy,w,h].join("|");if(cropCache[key])return cropCache[key];
 const c=document.createElement("canvas");c.width=w;c.height=h;
 try{c.getContext("2d").drawImage(img,sx,sy,sw,sh,0,0,w,h);}catch(e){return"";}
 return cropCache[key]=c.toDataURL("image/webp",.9);
}
function fighterPfpData(i){return cropData(fightersImg,0,(i||0)*320,320,320,256,256);}
function decorData(name){const i=Math.max(0,DECOR.indexOf(name));return cropData(decorImg,(i%7)*192,Math.floor(i/7)*192,192,192,384,192);}
function profilePfpSrc(p){p=p||guestProfile();return p.pfp||fighterPfpData(p.pfpFighter??selected);}
function profileBannerSrc(p){p=p||guestProfile();return p.banner||decorData(p.bannerDecor||"castle");}
function publicProfile(){const p=account||guestProfile();return{name:p.username,pfp:profilePfpSrc(p),main:selected,rating:prog.rating||START_RATING};}
function drawIcons(){
 document.querySelectorAll("canvas.icon").forEach(c=>{
  const i=DECOR.indexOf(c.dataset.icon);if(i<0)return;
  c.getContext("2d").drawImage(decorImg,(i%7)*192,Math.floor(i/7)*192,192,192,0,0,192,192);});
}
function refreshProfileUI(){
 const p=account||guestProfile();
 $("menuPfp").src=profilePfpSrc(p);$("menuBanner").src=profileBannerSrc(p);
 $("profileName").textContent=p.username;
 $("profileStats").textContent=account?("DOOM RATING "+(prog.rating||START_RATING)+" ("+ratingTier(prog.rating||START_RATING)+") · Wins "+(p.wins||0)+" · Losses "+(p.losses||0)+" · Main: "+FIGHTERS[p.main??selected].name):"Play as guest, or log in to save your record.";
 $("accountBtn").classList.toggle("hidden",!!account);
 $("profileBtn").classList.toggle("hidden",!account);
 updateMenuHero();
}
function showOnly(id){["menu","auth","profile","quests","codes","owner","board","chat","dms","help"].forEach(x=>$(x).classList.toggle("hidden",x!==id));}
async function handleAuth(user){
 if(!user||user.isAnonymous){if(account){account=null;refreshProfileUI();}return;}
 await initFirebase();
 const ref=db.collection("arenaPlayers").doc(user.uid);
 const snap=await ref.get();
 if(snap.exists)account={uid:user.uid,...snap.data()};
 else{
  const name=sanitizeUsername((user.email||"player").split("@")[0])||"player";
  account={uid:user.uid,username:name,wins:0,losses:0,main:selected,pfp:"",banner:"",pfpFighter:selected,bannerDecor:"castle"};
  await ref.set({...account,created:Date.now()});
 }
 selected=clamp(account.main??selected,0,5);
 document.querySelectorAll(".char").forEach((e,j)=>e.classList.toggle("sel",j===selected));
 adoptAccountProg();checkOwner();refreshProfileUI();showOnly("menu");setStatus("Welcome back, "+account.username+"!");
}
function authError(e){
 const m=String(e&&e.message||e);
 if(/wrong-password|invalid-credential|user-not-found/.test(m))return"Wrong username or password.";
 if(/email-already-in-use/.test(m))return"That username is taken.";
 if(/permission|PERMISSION/.test(m))return"Account rules not published yet (see README).";
 return m;
}
$("accountBtn").onclick=()=>{showOnly("auth");$("authStatus").textContent="";};
$("guestBtn").onclick=()=>showOnly("menu");
$("loginBtn").onclick=async()=>{
 const u=$("authUser").value,pw=$("authPass").value,err=validateCreds(u,pw);
 if(err){$("authStatus").textContent=err;return;}
 try{$("authStatus").textContent="Logging in...";await initFirebase();
  await firebase.auth().signInWithEmailAndPassword(syntheticEmail(u),pw);
 }catch(e){$("authStatus").textContent=authError(e);}
};
$("createAcctBtn").onclick=async()=>{
 const u=sanitizeUsername($("authUser").value),pw=$("authPass").value,err=validateCreds(u,pw);
 if(err){$("authStatus").textContent=err;return;}
 try{
  $("authStatus").textContent="Creating account...";await initFirebase();
  const claim=await db.collection("arenaUsernames").doc(u).get().catch(()=>null);
  if(claim&&claim.exists){$("authStatus").textContent="That username is taken.";return;}
  const cred=await firebase.auth().createUserWithEmailAndPassword(syntheticEmail(u),pw);
  const prof={username:u,wins:0,losses:0,main:selected,pfp:"",banner:"",pfpFighter:selected,bannerDecor:"castle"};
  const batch=db.batch();
  batch.set(db.collection("arenaUsernames").doc(u),{uid:cred.user.uid});
  batch.set(db.collection("arenaPlayers").doc(cred.user.uid),{...prof,created:Date.now()});
  await batch.commit();
  account={uid:cred.user.uid,...prof};adoptAccountProg();checkOwner();refreshProfileUI();showOnly("menu");
  setStatus("Account created. Welcome, "+u+"!");
 }catch(e){$("authStatus").textContent=authError(e);}
};
function openProfile(){
 if(!account)return;draft={...account};
 $("profName").textContent=account.username;
 $("profStats").textContent="Wins "+(account.wins||0)+" · Losses "+(account.losses||0);
 $("mainSelect").value=String(account.main??selected);
 previewDraft();showOnly("profile");$("profileStatus").textContent="";
}
function previewDraft(){
 $("profPfp").src=profilePfpSrc(draft);$("profBanner").src=profileBannerSrc(draft);
 document.querySelectorAll("#pfpChoices button").forEach((b,i)=>b.classList.toggle("sel",!draft.pfp&&draft.pfpFighter===i));
}
$("profileBtn").onclick=openProfile;
$("closeProfileBtn").onclick=()=>showOnly("menu");
$("logoutBtn").onclick=async()=>{
 try{await initFirebase();await firebase.auth().signOut();}catch(e){}
 account=null;draft=null;isOwner=false;isAdmin=false;myRole="player";refreshProgression();refreshProfileUI();showOnly("menu");setStatus("Logged out. Playing as guest.");
};
$("saveProfileBtn").onclick=async()=>{
 if(!account||!draft)return;
 try{
  $("profileStatus").textContent="Saving...";
  draft.main=Number($("mainSelect").value);
  const{uid,...data}=draft;
  await initFirebase();
  await db.collection("arenaPlayers").doc(uid).set({...data,updated:Date.now()},{merge:true});
  account={...draft};selected=account.main;
  document.querySelectorAll(".char").forEach((e,j)=>e.classList.toggle("sel",j===selected));
  refreshProfileUI();$("profileStatus").textContent="Saved!";
 }catch(e){$("profileStatus").textContent="Save failed: "+authError(e);}
};
/* Gallery upload: GIFs stay animated (size-capped); photos get cropped/compressed */
async function processImage(file,kind){
 if(!file)return null;
 if(!/^image\//.test(file.type))throw new Error("Pick an image or GIF.");
 const cap=kind==="pfp"?380000:560000;
 if(file.type==="image/gif"){
  if(file.size>750000)throw new Error("GIF is too big (max 750KB so it stays animated).");
  return await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file);});
 }
 const bmp=await createImageBitmap(file);
 const aspect=kind==="pfp"?1:3;
 let sw=bmp.width,sh=bmp.height;
 if(sw/sh>aspect)sw=sh*aspect;else sh=sw/aspect;
 const sx=(bmp.width-sw)/2,sy=(bmp.height-sh)/2;
 let w=kind==="pfp"?256:960,h=kind==="pfp"?256:320;
 for(let q=.85;q>=.45;q-=.13){
  const c=document.createElement("canvas");c.width=w;c.height=h;
  c.getContext("2d").drawImage(bmp,sx,sy,sw,sh,0,0,w,h);
  const url=c.toDataURL("image/webp",q);
  if(url.length<=cap)return url;
  w=Math.round(w*.75);h=Math.round(h*.75);
 }
 throw new Error("That image is too big even compressed.");
}
async function onUpload(kind,input){
 const file=input.files&&input.files[0];input.value="";
 if(!file||!draft)return;
 try{$("profileStatus").textContent="Loading image...";draft[kind]=await processImage(file,kind);previewDraft();$("profileStatus").textContent="Looks good — tap SAVE.";}
 catch(e){$("profileStatus").textContent=e.message;}
}
$("pfpFile").onchange=e=>onUpload("pfp",e.target);
$("bannerFile").onchange=e=>onUpload("banner",e.target);
/* Fighter-model picture choices + main select */
FIGHTERS.forEach((f,i)=>{
 const b=document.createElement("button");b.title=f.name;
 const c=document.createElement("canvas");c.width=320;c.height=320;
 const draw=()=>c.getContext("2d").drawImage(fightersImg,0,i*320,320,320,0,0,320,320);
 if(fightersImg.complete&&fightersImg.naturalWidth)draw();else fightersImg.addEventListener("load",draw);
 b.append(c);b.onclick=()=>{if(draft){draft.pfp="";draft.pfpFighter=i;previewDraft();}};
 $("pfpChoices").append(b);
 const o=document.createElement("option");o.value=i;o.textContent=f.name;$("mainSelect").append(o);
});
/* Progression: gems, unlocks (NO summoning), quests, daily, codes, Owner */
let prog=(()=>{try{return {...defaultProgress(),...JSON.parse(localStorage.getItem("aod_progress")||"{}")};}catch(e){return defaultProgress();}})();
prog.stats={...defaultProgress().stats,...(prog.stats||{})};
let isOwner=false,isAdmin=false,myRole="player";
function saveProg(){
 try{localStorage.setItem("aod_progress",JSON.stringify(prog));}catch(e){}
 if(account&&db)db.collection("arenaPlayers").doc(account.uid).set({rating:prog.rating||START_RATING,gems:prog.gems,unlocked:prog.unlocked,stats:prog.stats,claimed:prog.claimed,redeemed:prog.redeemed,lastDaily:prog.lastDaily,updated:Date.now()},{merge:true}).catch(()=>{});
 refreshProgression();
}
function adoptAccountProg(){
 if(!account)return;
 if(account.gems===undefined){saveProg();return;} // first login: keep local progress
 prog={rating:account.rating||START_RATING,gems:account.gems||0,unlocked:account.unlocked||[0],stats:{...defaultProgress().stats,...(account.stats||{})},claimed:account.claimed||{},redeemed:account.redeemed||[],lastDaily:account.lastDaily||""};
 if(!isUnlocked(prog,selected))selected=0;
 refreshProgression();
}
function lockText(i){const f=FIGHTERS[i];
 if(isUnlocked(prog,i))return f.hd?"":"HD art pending";
 if(f.unlock==="gems")return "LOCKED · "+f.price+" gems";
 if(f.unlock==="quest")return "LOCKED · "+QUEST_LINES[f.quest].name+": "+questLineText(f.quest,prog.stats);
 return "";}
function updateMenuHero(){
 const f=FIGHTERS[selected];if(!f)return;
 const n=$("selectedFighterName");if(n)n.textContent=f.name;
 const d=$("selectedFighterDesc");if(d)d.textContent=f.desc+(lockText(selected)?" · "+lockText(selected):"");
 const m=$("selectedMapName");if(m)m.textContent="Map: "+mapById(selectedMap).name;
}
function refreshProgression(){
 updateMenuHero();
 const g=$("gemCount");if(g)g.textContent=prog.gems;const r=$("ratingCount");if(r)r.textContent=(prog.rating||START_RATING)+" "+ratingTier(prog.rating||START_RATING);
 document.querySelectorAll(".char").forEach((e,i)=>{
  e.classList.toggle("locked",!isUnlocked(prog,i));
  const t=e.querySelector(".lockTag");if(t)t.textContent=lockText(i);
  e.classList.toggle("sel",i===selected);});
 const ob=$("ownerBtn");if(ob)ob.classList.toggle("hidden",!isOwner);
 const ab=$("adminBtn");if(ab)ab.classList.toggle("hidden",!(isAdmin&&!isOwner));
}
function trySelect(i){
 if(isUnlocked(prog,i)){selected=i;refreshProgression();
  if(account){account.main=i;refreshProfileUI();if(db)db.collection("arenaPlayers").doc(account.uid).set({main:i},{merge:true}).catch(()=>{});}return;}
 const f=FIGHTERS[i];
 if(f.unlock==="gems"){
  if(prog.gems>=f.price){prog.gems-=f.price;prog.unlocked=[...new Set([...prog.unlocked,i])];selected=i;setStatus(f.name+" unlocked!");saveProg();}
  else setStatus(f.name+" costs "+f.price+" gems. You have "+prog.gems+". Win matches, do quests, claim daily.");
 }else if(f.unlock==="quest"){
  if(questLineDone(f.quest,prog.stats)){prog.unlocked=[...new Set([...prog.unlocked,i])];selected=i;setStatus(f.name+" unlocked from quest line!");saveProg();}
  else setStatus(f.name+" unlock: "+questLineText(f.quest,prog.stats));
 }
 refreshProgression();
}
function awardMatch(won){
 if(!sim)return;
 const mine=online&&online.role==="guest"?1:0;
 prog.stats.matches++;prog.stats.wins+=won?1:0;prog.stats.losses+=won?0:1;
 prog.stats.damage+=sim.matchStats[mine].dmg;prog.stats.ults+=sim.matchStats[mine].ults;
 const gems=won?150:40;prog.gems+=gems;
 let ratingMsg="";
 if(mode==="online"){const d=ratingDelta(prog.rating||START_RATING,oppRating||START_RATING,won);
  prog.rating=Math.max(100,(prog.rating||START_RATING)+d);
  ratingMsg=" · DOOM RATING "+(d>=0?"+":"")+d+" → "+prog.rating+" ("+ratingTier(prog.rating)+")";}
 // quest-line fighters auto-unlock when line completes
 FIGHTERS.forEach((f,i)=>{if(f.unlock==="quest"&&questLineDone(f.quest,prog.stats)&&!prog.unlocked.includes(i))prog.unlocked.push(i);});
 setStatus("+"+gems+" gems"+ratingMsg);const vt=$("victoryText");if(vt&&ratingMsg)vt.textContent+=ratingMsg;
 saveProg();
}
function renderQuests(){
 const list=$("questList");list.innerHTML="";
 for(const q of QUESTS){
  const cur=Math.min(prog.stats[q.stat]||0,q.goal),done=cur>=q.goal,claimed=!!prog.claimed[q.id];
  const row=document.createElement("div");row.className="questRow";
  row.innerHTML="<span><b>"+q.name+"</b><br>"+cur+"/"+q.goal+" · reward "+q.gems+" gems</span>";
  const b=document.createElement("button");b.className="smallBtn "+(claimed?"":done?"green":"blue");
  b.textContent=claimed?"CLAIMED":done?"CLAIM":"IN PROGRESS";b.disabled=!done||claimed;
  b.onclick=()=>{if(prog.claimed[q.id])return;prog.claimed[q.id]=true;prog.gems+=q.gems;$("questStatus").textContent="+"+q.gems+" gems";saveProg();renderQuests();};
  row.append(b);list.append(row);
 }
 for(const [id,line] of Object.entries(QUEST_LINES)){
  const fi=FIGHTERS.findIndex(f=>f.quest===id);
  const row=document.createElement("div");row.className="questRow";
  row.innerHTML="<span><b>"+line.name+" → "+FIGHTERS[fi].name+"</b><br>"+questLineText(id,prog.stats)+"</span><b>"+(isUnlocked(prog,fi)?"UNLOCKED":"LOCKED")+"</b>";
  list.append(row);
 }
}
$("questsBtn").onclick=()=>{renderQuests();showOnly("quests");};
$("closeQuestsBtn").onclick=()=>showOnly("menu");
$("codesBtn").onclick=()=>showOnly("codes");
$("closeCodesBtn").onclick=()=>showOnly("menu");
$("ownerBtn").onclick=()=>openStaff();
$("adminBtn").onclick=()=>openStaff();
$("closeOwnerBtn").onclick=()=>showOnly("menu");
$("dailyBtn").onclick=()=>{
 const today=new Date().toISOString().slice(0,10);
 if(prog.lastDaily===today){setStatus("Daily already claimed. Come back tomorrow.");return;}
 prog.lastDaily=today;prog.gems+=100;setStatus("Daily claimed: +100 gems");saveProg();
};
async function sha256(text){
 const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text.trim().toUpperCase()));
 return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
$("redeemBtn").onclick=async()=>{
 const code=$("codeInput").value.trim().toUpperCase();
 if(!code){$("codeStatus").textContent="Enter a code.";return;}
 try{
  $("codeStatus").textContent="Checking...";await ensureOnlineAuth();
  const hash=await sha256(code);
  if(prog.redeemed.includes(hash)){$("codeStatus").textContent="You already redeemed that code.";return;}
  const ref=db.collection("arenaCodes").doc(hash);
  const granted=await db.runTransaction(async tx=>{
   const snap=await tx.get(ref);
   if(!snap.exists)throw new Error("That code does not exist.");
   const d=snap.data();
   if(d.expires&&Date.now()>d.expires)throw new Error("That code expired.");
   if((d.uses||0)>=(d.maxUses||1))throw new Error("That code is used up.");
   tx.update(ref,{uses:(d.uses||0)+1});
   return d;
  });
  prog.redeemed.push(hash);
  let msg=[];
  if(granted.gems){prog.gems+=granted.gems;msg.push("+"+granted.gems+" gems");}
  if(granted.unlock!==undefined&&granted.unlock!==null&&granted.unlock!==""){const i=Number(granted.unlock);
   if(FIGHTERS[i]&&!prog.unlocked.includes(i))prog.unlocked.push(i);msg.push(FIGHTERS[i].name+" unlocked");}
  $("codeStatus").textContent="Redeemed: "+(msg.join(" · ")||"nothing");
  saveProg();
 }catch(e){$("codeStatus").textContent=e.message;}
};
FIGHTERS.forEach((f,i)=>{const o=document.createElement("option");o.value=i;o.textContent=f.name;$("ownUnlock").append(o);});
$("createCodeBtn").onclick=async()=>{
 if(!isOwner){$("ownerStatus").textContent="Owner only.";return;}
 try{
  await initFirebase();
  let code=$("ownCode").value.trim().toUpperCase();
  if(!code)code=makeRoomCode()+makeRoomCode().slice(0,3);
  const gems=clamp(Math.floor(Number($("ownGems").value)||0),0,1000000);
  const unlock=$("ownUnlock").value===""?null:Number($("ownUnlock").value);
  const maxUses=clamp(Math.floor(Number($("ownUses").value)||1),1,100000);
  const days=clamp(Math.floor(Number($("ownDays").value)||0),0,3650);
  if(!gems&&unlock===null){$("ownerStatus").textContent="Pick gems and/or a character.";return;}
  const hash=await sha256(code);
  await db.collection("arenaCodes").doc(hash).set({gems,unlock,maxUses,uses:0,expires:days?Date.now()+days*86400000:null,created:Date.now(),createdBy:account?account.username:"owner"});
  $("ownerStatus").textContent="Code created: "+code+" ("+(gems?gems+" gems":"")+(unlock!==null?" "+FIGHTERS[unlock].name:"")+", "+maxUses+" uses"+(days?", "+days+" days":"")+")";
 }catch(e){$("ownerStatus").textContent="Failed: "+e.message+" (publish arenaCodes rules, see README)";}
};
async function checkOwner(){
 isOwner=false;
 if(!account){refreshProgression();return;}
 try{
  await initFirebase();
  const ref=db.collection("arenaMeta").doc("owner");
  const snap=await ref.get();
  if(!snap.exists&&account.username==="rizz"){
   await ref.set({uid:account.uid,username:account.username,claimed:Date.now()});
   isOwner=true;
  }else if(snap.exists&&snap.data().uid===account.uid)isOwner=true;
 }catch(e){isOwner=account.username==="rizz";}
 isAdmin=account.role==="admin"||isOwner;
 myRole=isOwner?"owner":isAdmin?"admin":"player";
 if(isBanned(account))setStatus("You are banned"+(account.banReason?": "+account.banReason:"")+".");
 refreshProgression();
}


/* Global chat, DMs, Owner/Admin menus (arenaChat / arenaDMs / arenaPlayers.role) */
let chatUnsub=null,dmPeer=null,staffTarget=null,blockedUids=[];
function esc(t){return String(t||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function meActor(){return account?{uid:account.uid,role:myRole}:null;}
async function refreshMyStanding(){ // re-read own doc so bans/mutes/roles apply live
 if(!account)return;
 try{await initFirebase();const s=await db.collection("arenaPlayers").doc(account.uid).get();
  if(s.exists){Object.assign(account,s.data());blockedUids=account.blocked||[];
   isAdmin=account.role==="admin"||isOwner;myRole=isOwner?"owner":isAdmin?"admin":"player";refreshProgression();}
 }catch(e){}
}
function chatRow(d,id){
 const row=document.createElement("div");row.className="msgRow";
 const img=document.createElement("img");img.src=d.pfp||fighterPfpData(0);row.append(img);
 const body=document.createElement("div");body.className="msgBody";
 const tag=d.role==="owner"?'<span class="roleTag">OWNER</span>':d.role==="admin"?'<span class="roleTag admin">ADMIN</span>':"";
 body.innerHTML='<span class="msgName">'+esc(d.name)+"</span>"+tag+"<br>"+esc(d.text);
 body.querySelector(".msgName").onclick=()=>{if(account&&d.uid!==account.uid)openDmWith(d.uid,d.name);};
 row.append(body);
 const tools=document.createElement("div");tools.className="msgTools";
 if(account&&d.uid!==account.uid){
  const dm=document.createElement("button");dm.className="blue";dm.textContent="DM";
  dm.onclick=()=>openDmWith(d.uid,d.name);tools.append(dm);
  const bl=document.createElement("button");bl.className="red";bl.textContent=blockedUids.includes(d.uid)?"UNBLOCK":"BLOCK";
  bl.onclick=()=>toggleBlock(d.uid);tools.append(bl);
 }
 if(account&&(d.uid===account.uid||myRole!=="player")){
  const del=document.createElement("button");del.className="red";del.textContent="DELETE";
  del.onclick=async()=>{try{await db.collection("arenaChat").doc(id).delete();}catch(e){$("chatStatus").textContent="Delete failed: "+e.message;}};
  tools.append(del);
 }
 row.append(tools);return row;
}
async function openChat(){
 showOnly("chat");await refreshMyStanding();
 try{
  await ensureOnlineAuth();
  if(chatUnsub)chatUnsub();
  chatUnsub=db.collection("arenaChat").orderBy("ts","desc").limit(60).onSnapshot(snap=>{
   const list=$("chatList");list.innerHTML="";
   snap.docs.slice().reverse().forEach(doc=>{const d=doc.data();
    if(blockedUids.includes(d.uid))return;list.append(chatRow(d,doc.id));});
   list.scrollTop=list.scrollHeight;
  },e=>{$("chatStatus").textContent="Chat unavailable: "+e.message+" (publish arenaChat rules, see README)";});
 }catch(e){$("chatStatus").textContent=e.message;}
}
$("chatBtn").onclick=openChat;
$("closeChatBtn").onclick=()=>{if(chatUnsub)chatUnsub();chatUnsub=null;showOnly("menu");};
$("chatSendBtn").onclick=async()=>{
 const text=cleanChatText($("chatInput").value);
 if(!account){$("chatStatus").textContent="Log in to chat.";return;}
 if(!text)return;
 await refreshMyStanding();
 if(isBanned(account)){$("chatStatus").textContent="You are banned.";return;}
 if(isMuted(account)){$("chatStatus").textContent="You are muted by staff.";return;}
 try{await initFirebase();
  await db.collection("arenaChat").add({uid:account.uid,name:account.username,pfp:profilePfpSrc(account),role:myRole,text,ts:Date.now()});
  $("chatInput").value="";$("chatStatus").textContent="";
 }catch(e){$("chatStatus").textContent="Send failed: "+e.message;}
};
async function toggleBlock(uid){
 if(!account)return;
 blockedUids=blockedUids.includes(uid)?blockedUids.filter(x=>x!==uid):[...blockedUids,uid];
 account.blocked=blockedUids;
 try{await initFirebase();await db.collection("arenaPlayers").doc(account.uid).set({blocked:blockedUids},{merge:true});}catch(e){}
 openChat();
}
async function openDms(){
 if(!account){setStatus("Log in to use DMs.");showOnly("auth");return;}
 showOnly("dms");await refreshMyStanding();renderDmThreads();
}
$("dmBtn").onclick=openDms;
$("closeDmsBtn").onclick=()=>showOnly("menu");
async function myDmDocs(){
 await initFirebase();
 const [a,b]=await Promise.all([
  db.collection("arenaDMs").where("to","==",account.uid).limit(100).get(),
  db.collection("arenaDMs").where("from","==",account.uid).limit(100).get()]);
 const map=new Map();[...a.docs,...b.docs].forEach(d=>map.set(d.id,{id:d.id,...d.data()}));
 return [...map.values()].sort((x,y)=>x.ts-y.ts);
}
async function renderDmThreads(){
 const box=$("dmThreads");box.innerHTML="Loading...";
 try{
  const msgs=await myDmDocs(),threads=new Map();
  for(const m of msgs){const peer=m.from===account.uid?m.to:m.from;
   const peerName=m.from===account.uid?m.toName:m.fromName;
   if(blockedUids.includes(peer))continue;
   threads.set(peer,{peer,peerName,last:m});}
  box.innerHTML=threads.size?"":"No DMs yet. Tap a name in Global Chat to message someone.";
  for(const t of threads.values()){
   const row=document.createElement("div");row.className="playerRow";
   row.innerHTML="<b>"+esc(t.peerName||"Player")+"</b><span>"+esc(t.last.text.slice(0,40))+"</span>";
   row.onclick=()=>openDmWith(t.peer,t.peerName);box.append(row);
  }
  if(dmPeer)renderDmThread(msgs);
 }catch(e){box.textContent="DMs unavailable: "+e.message+" (publish arenaDMs rules, see README)";}
}
function openDmWith(uid,name){
 if(!account){setStatus("Log in to use DMs.");showOnly("auth");return;}
 dmPeer={uid,name:name||"Player"};showOnly("dms");
 $("dmTitle").textContent="Chat with "+dmPeer.name;
 $("dmBlockBtn").classList.remove("hidden");
 $("dmBlockBtn").textContent=blockedUids.includes(uid)?"UNBLOCK":"BLOCK";
 renderDmThreads();
}
function renderDmThread(msgs){
 const list=$("dmList");list.innerHTML="";
 for(const m of msgs){
  const peer=m.from===account.uid?m.to:m.from;
  if(peer!==dmPeer.uid)continue;
  const row=document.createElement("div");row.className="msgRow";
  row.innerHTML='<div class="msgBody"><span class="msgName">'+esc(m.from===account.uid?"You":m.fromName)+"</span><br>"+esc(m.text)+"</div>";
  list.append(row);
 }
 list.scrollTop=list.scrollHeight;
}
$("dmSendBtn").onclick=async()=>{
 const text=cleanChatText($("dmInput").value);
 if(!account||!dmPeer||!text)return;
 await refreshMyStanding();
 if(isBanned(account)){$("dmStatus").textContent="You are banned.";return;}
 if(isMuted(account)){$("dmStatus").textContent="You are muted by staff.";return;}
 if(blockedUids.includes(dmPeer.uid)){$("dmStatus").textContent="You blocked this player. Unblock to message.";return;}
 try{await initFirebase();
  await db.collection("arenaDMs").add({from:account.uid,to:dmPeer.uid,fromName:account.username,toName:dmPeer.name,
   thread:dmThreadKey(account.uid,dmPeer.uid),text,ts:Date.now(),read:false});
  $("dmInput").value="";$("dmStatus").textContent="";renderDmThreads();
 }catch(e){$("dmStatus").textContent="Send failed: "+e.message;}
};
$("dmBlockBtn").onclick=async()=>{if(dmPeer){await toggleBlock(dmPeer.uid);openDmWith(dmPeer.uid,dmPeer.name);}};
/* Staff menu: Owner full, Admin limited */
FIGHTERS.forEach((f,i)=>{const o=document.createElement("option");o.value=i;o.textContent=f.name;$("grantChar").append(o);});
async function openStaff(){
 if(myRole==="player")return;
 showOnly("owner");await refreshMyStanding();
 $("staffTitle").textContent=isOwner?"OWNER MENU":"ADMIN MENU";
 $("codeMaker").classList.toggle("hidden",!isOwner);
 $("promoteHint").classList.toggle("hidden",!isOwner);
 $("promoteBtn").classList.toggle("hidden",!isOwner);
 $("demoteBtn").classList.toggle("hidden",!isOwner);
 renderPlayers();
}
async function renderPlayers(){
 const box=$("playerList");box.innerHTML="Loading players...";
 try{
  await initFirebase();
  const snap=await db.collection("arenaPlayers").limit(100).get();
  box.innerHTML="";
  snap.docs.forEach(doc=>{
   const d={uid:doc.id,...doc.data()};
   const role=d.username==="rizz"?"owner":(d.role||"player");
   const row=document.createElement("div");row.className="playerRow"+(staffTarget&&staffTarget.uid===d.uid?" sel":"");
   const flags=[role.toUpperCase(),isBanned(d)?"BANNED":"",isMuted(d)?"MUTED":""].filter(Boolean).join(" · ");
   row.innerHTML="<b>"+esc(d.username||"Player")+"</b><span>"+flags+" · "+(d.gems||0)+" gems · rating "+(d.rating||START_RATING)+"</span>";
   row.onclick=()=>{staffTarget={...d,role};renderPlayers();showStaffActions();};
   box.append(row);
  });
  if(!snap.docs.length)box.textContent="No players yet.";
 }catch(e){box.textContent="Players unavailable: "+e.message;}
}
function showStaffActions(){
 if(!staffTarget)return;
 $("staffActions").classList.remove("hidden");
 $("staffTarget").textContent="Selected: "+staffTarget.username+" ("+staffTarget.role+")";
}
async function staffUpdate(data,okMsg){
 if(!staffTarget)return;
 if(!canModerate(meActor(),staffTarget,"grant")&&!canModerate(meActor(),staffTarget,"ban")){
  $("ownerStatus").textContent=myRole==="admin"?"Admins can only act on regular players — never Owner or admins.":"Not allowed.";return;}
 try{await initFirebase();
  await db.collection("arenaPlayers").doc(staffTarget.uid).set(data,{merge:true});
  Object.assign(staffTarget,data);$("ownerStatus").textContent=okMsg;renderPlayers();showStaffActions();
 }catch(e){$("ownerStatus").textContent="Failed: "+e.message+" (publish staff rules, see README)";}
}
$("grantGemsBtn").onclick=async()=>{
 if(!staffTarget)return;
 const amt=clamp(Math.floor(Number($("grantGems").value)||0),0,grantCap(myRole));
 if(!amt){$("ownerStatus").textContent="Enter gems (max "+grantCap(myRole)+" for "+myRole+").";return;}
 staffUpdate({gems:(staffTarget.gems||0)+amt},"Granted "+amt+" gems to "+staffTarget.username+".");
};
$("grantCharBtn").onclick=()=>{
 if(!staffTarget)return;const i=Number($("grantChar").value);
 const unlocked=[...new Set([...(staffTarget.unlocked||[0]),i])];
 staffUpdate({unlocked},"Granted "+FIGHTERS[i].name+" to "+staffTarget.username+".");
};
$("banBtn").onclick=()=>{
 if(!staffTarget)return;const dur=Number($("banDur").value);
 staffUpdate({bannedUntil:dur===0?-1:Date.now()+dur,banReason:cleanChatText($("banReason").value)||"Banned by staff"},
  "Banned "+staffTarget.username+".");
};
$("unbanBtn").onclick=()=>staffUpdate({bannedUntil:0,banReason:""},"Unbanned "+(staffTarget||{}).username+".");
$("muteBtn").onclick=()=>staffUpdate({mutedUntil:Date.now()+3600000},"Muted "+(staffTarget||{}).username+" for 1 hour.");
$("unmuteBtn").onclick=()=>staffUpdate({mutedUntil:0},"Unmuted "+(staffTarget||{}).username+".");
$("promoteBtn").onclick=()=>{
 if(!staffTarget||!canModerate(meActor(),staffTarget,"promote")){$("ownerStatus").textContent="Owner only.";return;}
 staffUpdate({role:"admin"},staffTarget.username+" is now an Admin.");
};
$("demoteBtn").onclick=()=>{
 if(!staffTarget||!canModerate(meActor(),staffTarget,"demote")){$("ownerStatus").textContent="Owner only.";return;}
 staffUpdate({role:"player"},staffTarget.username+" is no longer an Admin.");
};

/* Map select */
MAPS.forEach(m=>{
 const b=document.createElement("button");b.className="mapCard"+(m.id===selectedMap?" sel":"");b.dataset.map=m.id;
 const img=document.createElement("img");img.src=m.file;img.alt=m.name;b.append(img);
 const t=document.createElement("b");t.textContent=m.name;b.append(t);
 b.onclick=()=>{selectedMap=m.id;document.querySelectorAll(".mapCard").forEach(e=>e.classList.toggle("sel",e.dataset.map===selectedMap));updateMenuHero();setStatus("Map: "+m.name);};
 $("mapGrid").append(b);
});
/* Matchmaking queue: arenaQueue, nearest DOOM RATING, auto room, random map */
async function cancelMatchmaking(silent){
 if(!matchQueue)return;const q=matchQueue;matchQueue=null;
 if(q.unsub)q.unsub();if(q.timer)clearTimeout(q.timer);if(q.poll)clearInterval(q.poll);
 try{if(db)await db.collection("arenaQueue").doc(q.id).delete();}catch(e){}
 $("matchBtn").classList.remove("hidden");$("cancelMatchBtn").classList.add("hidden");
 if(!silent)setStatus("Matchmaking cancelled.");
}
$("cancelMatchBtn").onclick=()=>cancelMatchmaking(false);
$("matchBtn").onclick=async()=>{
 if(matchQueue)return;
 try{
  setStatus("Finding opponent near DOOM RATING "+(prog.rating||START_RATING)+"...");
  const db=await ensureOnlineAuth();
  const uid=firebase.auth().currentUser?firebase.auth().currentUser.uid:("guest"+Date.now());
  const me={id:uid,rating:prog.rating||START_RATING,char:selected,profile:publicProfile(),since:Date.now(),status:"waiting"};
  const myRef=db.collection("arenaQueue").doc(uid);
  await myRef.set(me);
  matchQueue={id:uid,ref:myRef,unsub:null,timer:null};
  $("matchBtn").classList.add("hidden");$("cancelMatchBtn").classList.remove("hidden");
  matchQueue.timer=setTimeout(()=>{if(matchQueue){cancelMatchmaking(true);
   setStatus("No opponent found yet. Fight CPU or try again.");}},45000);
  const tryClaim=async()=>{
   if(!matchQueue)return;
   const snap=await db.collection("arenaQueue").where("status","==","waiting").limit(25).get().catch(()=>null);
   if(!snap||!matchQueue)return;
   const queue=snap.docs.map(d=>({id:d.id,...d.data()}));
   const foe=findMatch(queue,me);
   if(!foe)return;
   const code=makeRoomCode(),mapId=MAPS[Math.floor(Math.random()*MAPS.length)].id;
   const roomRef=db.collection("arenaRooms").doc(code);
   try{
    await db.runTransaction(async tx=>{
     const foeSnap=await tx.get(db.collection("arenaQueue").doc(foe.id));
     const mySnap=await tx.get(myRef);
     if(!foeSnap.exists||foeSnap.data().status!=="waiting")throw new Error("taken");
     if(!mySnap.exists||mySnap.data().status!=="waiting")throw new Error("taken");
     tx.set(roomRef,{hostChar:selected,guestChar:foe.char,status:"ready",guestInput:{},snapshot:null,created:Date.now(),mapId,hostProfile:publicProfile(),guestProfile:foe.profile||{}});
     tx.update(db.collection("arenaQueue").doc(foe.id),{status:"matched",roomCode:code,role:"guest"});
     tx.update(myRef,{status:"matched",roomCode:code,role:"host"});
    });
   }catch(e){return;} // someone else claimed them; keep waiting
   const q=matchQueue;matchQueue=null;if(q.unsub)q.unsub();if(q.timer)clearTimeout(q.timer);if(q.poll)clearInterval(q.poll);
   $("matchBtn").classList.remove("hidden");$("cancelMatchBtn").classList.add("hidden");
   online={role:"host",code,ref:roomRef,guestInput:{},lastSend:0};
   oppRating=foe.rating||START_RATING;
   setStatus("Matched vs "+((foe.profile||{}).name||"Guest")+" ("+oppRating+") on "+mapById(mapId).name+"!");
   startMatch(selected,foe.char,"online",[publicProfile().name,(foe.profile||{}).name||"Guest"],
     [publicProfile().pfp,(foe.profile||{}).pfp||fighterPfpData(foe.char)],mapId);
   online.unsub=roomRef.onSnapshot(sn=>{const d=sn.data();if(d)online.guestInput=d.guestInput||{};},
     err=>setStatus("Online error: "+err.message));
   myRef.delete().catch(()=>{});
  };
  matchQueue.unsub=myRef.onSnapshot(async snap=>{
   const d=snap.data();if(!d||!matchQueue)return;
   if(d.status==="matched"&&d.role==="guest"&&d.roomCode){
    const code=d.roomCode,q=matchQueue;matchQueue=null;if(q.timer)clearTimeout(q.timer);if(q.poll)clearInterval(q.poll);if(q.unsub)q.unsub();
    $("matchBtn").classList.remove("hidden");$("cancelMatchBtn").classList.add("hidden");
    const roomRef=db.collection("arenaRooms").doc(code);
    const room=(await roomRef.get()).data()||{};
    const hp=room.hostProfile||{};oppRating=hp.rating||START_RATING;
    online={role:"guest",code,ref:roomRef,lastSend:0};
    setStatus("Matched vs "+(hp.name||"Host")+" ("+oppRating+") on "+mapById(room.mapId).name+"!");
    startMatch(room.hostChar,selected,"online",[hp.name||"Host",publicProfile().name],
      [hp.pfp||fighterPfpData(room.hostChar),publicProfile().pfp],room.mapId);
    online.unsub=roomRef.onSnapshot(sn=>{const dd=sn.data();if(dd&&dd.snapshot&&sim)sim.applySnapshot(dd.snapshot);},
      err=>setStatus("Online error: "+err.message));
    myRef.delete().catch(()=>{});
   }
  },err=>setStatus("Matchmaking error: "+err.message+" (publish arenaQueue rules, see README)"));
  tryClaim();
  const poll=setInterval(()=>{if(matchQueue&&matchQueue.id===uid)tryClaim();else clearInterval(poll);},3500);matchQueue.poll=poll;
 }catch(e){setStatus("Matchmaking failed: "+e.message+" (publish arenaQueue rules, see README)");}
};
/* Leaderboard: top DOOM RATING */
$("boardBtn").onclick=async()=>{
 showOnly("board");const list=$("boardList");list.innerHTML="<p>Loading...</p>";
 try{
  await initFirebase();
  const snap=await db.collection("arenaPlayers").orderBy("rating","desc").limit(20).get();
  list.innerHTML="";
  if(snap.empty){list.innerHTML="<p>No ranked players yet. Win an online match!</p>";return;}
  snap.docs.forEach((d,i)=>{const p=d.data();
   const row=document.createElement("div");row.className="questRow";
   row.innerHTML="<span><b>#"+(i+1)+" "+String(p.username||"player").replace(/[<>&]/g,"")+"</b><br>"+ratingTier(p.rating||START_RATING)+"</span><b>"+(p.rating||START_RATING)+"</b>";
   list.append(row);});
 }catch(e){list.innerHTML="<p>Leaderboard unavailable: "+e.message+"</p>";}
};
$("closeBoardBtn").onclick=()=>showOnly("menu");
const refreshArt=()=>{drawIcons();refreshProfileUI();if(draft)previewDraft();};
fightersImg.addEventListener("load",refreshArt);decorImg.addEventListener("load",refreshArt);
refreshProfileUI();drawIcons();refreshProgression();
initFirebase().catch(()=>{}); // restore saved login (stays logged in)

resizeCanvas();
requestAnimationFrame(loop);
}
