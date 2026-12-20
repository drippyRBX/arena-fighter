(function(root,factory){const api=factory();if(typeof module!=="undefined"&&module.exports)module.exports=api;root.AOD=api;})(typeof self!=="undefined"?self:this,function(){
"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const FIGHTERS=[
{id:"sungod",spriteRow:0,name:"Sun God",title:"Joyful Emperor",cost:0,quest:null,speed:7.2,weight:1.05,power:1.15,skin:"#f2b98a",hair:"#f7f3df",top:"#ffffff",pants:"#efe6cf",accent:"#d99a1f",hairStyle:"wild",hat:true,ult:"Giant Sky Fist",desc:"Rubber brawler. Huge fist ult."},
{id:"foxsage",spriteRow:1,name:"Fox Sage",title:"Nine-Tail Sage",cost:500,quest:null,speed:7.8,weight:.95,power:1.05,skin:"#f0b184",hair:"#ffd23f",top:"#ff7a1a",pants:"#26324d",accent:"#22c7ff",hairStyle:"spiky",headband:true,ult:"Fox Barrage",desc:"Fast chakra dashes."},
{id:"swordsman",spriteRow:2,name:"Swordsman",title:"Three-Blade Hunter",cost:800,quest:null,speed:6.9,weight:1.08,power:1.2,skin:"#dfa06f",hair:"#2fbf71",top:"#173f35",pants:"#20242c",accent:"#c0f7ff",hairStyle:"short",sword:true,ult:"Ashura Slash",desc:"Heavy sword knockback."},
{id:"flamecook",spriteRow:3,name:"Flame Cook",title:"Blue Flame Chef",cost:1200,quest:null,speed:7.5,weight:.98,power:1.12,skin:"#f4c49a",hair:"#ffe08a",top:"#182238",pants:"#101827",accent:"#35b6ff",hairStyle:"swoop",ult:"Ifrit Hell Kick",desc:"Aerial flame kicks."},
{id:"death",spriteRow:-1,artPending:true,name:"Death",title:"Silent Reaper",cost:0,quest:{wins:10,ults:5,label:"Win 10 battles + use 5 ultimates"},speed:7.0,weight:1.12,power:1.35,skin:"#d8d2c4",hair:"#11131c",top:"#171923",pants:"#0d0f16",accent:"#9d6bff",hairStyle:"hood",scythe:true,ult:"Final Judgment",desc:"Quest-line OP reaper."},
{id:"krampus",spriteRow:-1,artPending:true,name:"Krampus",title:"Sack of Doom",cost:0,quest:{wins:15,damage:3000,label:"Win 15 battles + deal 3000% damage"},speed:6.5,weight:1.25,power:1.45,skin:"#8a5a44",hair:"#2b1712",top:"#5b171d",pants:"#241016",accent:"#ffcf3f",hairStyle:"horns",ult:"Sack of Doom Slam",desc:"Quest-line heavy demon."}];
/* Long grounded stages: fight ON the map. Terrain = surface points across a
   2600-wide stage; past either edge there is no ground, so you fall off. */
const MAPS=[
{id:"sky",img:"assets/maps/sky-islands.webp?v=14",name:"Sky Islands",kind:"grass",sky:["#79c7ff","#dff6ff"],far:"#8fd0a8",ground:"#4e7d46",deep:"#2e4d33",trim:"#ffd166",terrain:[[120,642],[450,602],[850,628],[1300,592],[1750,628],[2150,602],[2480,642]]},
{id:"volcano",img:"assets/maps/volcanic-doom.webp?v=14",name:"Volcanic Doom",kind:"lava",sky:["#2b102e","#8f2d2d"],far:"#4a2028",ground:"#3a2a30",deep:"#170d14",trim:"#ff7a1a",terrain:[[120,664],[420,588],[700,648],[1020,562],[1300,638],[1600,558],[1900,642],[2200,592],[2480,664]]},
{id:"shrine",img:"assets/maps/cherry-shrine.webp?v=14",name:"Cherry Shrine",kind:"deck",sky:["#ffd6e8","#fff3d6"],far:"#f2a7c3",ground:"#8a6547",deep:"#4c3524",trim:"#ff5f9e",terrain:[[120,652],[500,652],[620,602],[1000,602],[1120,556],[1500,556],[1620,602],[2000,602],[2120,652],[2480,652]]},
{id:"frost",img:"assets/maps/frozen-aurora.webp?v=14",name:"Frozen Aurora",kind:"ice",sky:["#10284f","#63e6c6"],far:"#bfefff",ground:"#cfeaff",deep:"#5d87b8",trim:"#62d8ff",terrain:[[120,648],[480,606],[820,640],[1160,596],[1500,636],[1840,600],[2180,638],[2480,650]]},
{id:"desert",img:"assets/maps/desert-colosseum.webp?v=14",name:"Desert Colosseum",kind:"sand",sky:["#ffb35c","#fff0bd"],far:"#d99a55",ground:"#d9a55c",deep:"#8a5a2b",trim:"#fff1a8",terrain:[[120,660],[460,596],[800,652],[1140,584],[1460,646],[1800,590],[2140,650],[2480,662]]},
{id:"neon",img:"assets/maps/neon-rooftop.webp?v=14",name:"Neon Rooftop",kind:"neon",sky:["#111636","#5b2b82"],far:"#26315f",ground:"#252c47",deep:"#0d1124",trim:"#00e5ff",terrain:[[120,644],[800,644],[930,574],[1670,574],[1800,644],[2480,644]]}];
function mapById(id){return MAPS.find(m=>m.id===id)||MAPS[0];}
function groundYAt(mapId,x){const t=mapById(mapId).terrain;if(x<t[0][0]||x>t[t.length-1][0])return null;for(let i=1;i<t.length;i++){if(x<=t[i][0]){const a=t[i-1],b=t[i];return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);}}return t[t.length-1][1];}
const SHOP=[
{id:"spawn-portal",kind:"spawn",name:"Portal Drop",cost:150,desc:"Spawn through a spinning doom portal."},
{id:"spawn-lightning",kind:"spawn",name:"Lightning Strike",cost:300,desc:"Crash in with lightning."},
{id:"spawn-petals",kind:"spawn",name:"Petal Storm",cost:200,desc:"Spawn in a swirl of petals."},
{id:"victory-dance",kind:"victory",name:"Victory Dance",cost:200,desc:"Bounce and spin on win."},
{id:"victory-aura",kind:"victory",name:"Aura Crown",cost:400,desc:"Golden aura crown on win."},
{id:"victory-backflip",kind:"victory",name:"Backflip Finish",cost:300,desc:"Backflip victory pose."}];
const DIFF={easy:{react:.35,aggro:.35,dmg:.7,speed:.82,label:"Easy"},medium:{react:.6,aggro:.6,dmg:.95,speed:.95,label:"Medium"},hard:{react:.85,aggro:.85,dmg:1.1,speed:1.05,label:"Hard"},nightmare:{react:1,aggro:1,dmg:1.3,speed:1.15,label:"Nightmare"}};
/* Style 1 tall anime, cleaned up: ~7.5 heads, simple shapes, little detail noise. */
const MODEL={height:224,headR:15,hipY:-104,neckY:-168,headY:-188,shoulder:30,upperArm:42,foreArm:40,thigh:52,shin:52};
const SPRITE={src:"assets/fighters-style1.webp?v=14",cellW:320,cellH:384,frames:["idle","run","jump","punch","kick","ability","hurt","victory"]};
function spriteFrame(state,t){const map={idle:0,spawn:0,land:0,shield:0,run:1,dodge:1,jump:2,fall:2,attack:3,ability:5,ult:5,hurt:6,victory:7};let f=map[state]??0;if(state==="attack"&&Math.floor((t||0)*2)%2)f=4;return f;}
const SHOWCASE=[{state:"idle",label:"IDLE",dur:1.4},{state:"run",label:"RUN",dur:1.4},{state:"attack",label:"ATTACK",dur:1.1},{state:"ability",label:"POWER",dur:1.1},{state:"ult",label:"ULTIMATE",dur:1.3},{state:"victory",label:"VICTORY",dur:1.4}];
function showcaseAt(t){const total=SHOWCASE.reduce((a,x)=>a+x.dur,0);let x=((t%total)+total)%total;for(const step of SHOWCASE){if(x<step.dur)return{...step,phase:x/step.dur};x-=step.dur;}return{...SHOWCASE[0],phase:0};}
function poseBlend(prev,target,alpha){if(!prev)return{...target};const a=clamp(alpha,0,1),out={};for(const k of Object.keys(target)){let d=target[k]-prev[k];if(k!=="bob"&&k!=="lean")d=Math.atan2(Math.sin(d),Math.cos(d));out[k]=(prev[k]||0)+d*a;}return out;}
function defaultSave(){return{gems:300,level:1,xp:0,rating:1200,wins:0,losses:0,kills:0,damage:0,ults:0,unlocked:["sungod"],owned:["spawn-portal","victory-dance"],spawnAnim:"spawn-portal",victoryAnim:"victory-dance",fighter:"sungod",map:"sky",title:"Rookie",race:"Human",role:"player",pfp:"",banner:"",avatarCreated:false};}
function normalizeSave(s){const d=defaultSave();s=Object.assign(d,s||{});for(const k of["gems","level","xp","rating","wins","losses","kills","damage","ults"])s[k]=Number.isFinite(+s[k])?+s[k]:d[k];if(!Array.isArray(s.unlocked)||!s.unlocked.length)s.unlocked=["sungod"];if(!Array.isArray(s.owned))s.owned=d.owned;return s;}
function fighterById(id){return FIGHTERS.find(f=>f.id===id)||FIGHTERS[0];}
function questDone(save,f){if(!f.quest)return true;return Object.keys(f.quest).filter(k=>k!=="label").every(k=>(save[k]||0)>=f.quest[k]);}
function canUse(save,id){return save.unlocked.includes(id);}
function unlockFighter(save,id){const f=fighterById(id);if(save.unlocked.includes(id))return{ok:true,msg:"Already unlocked"};if(f.quest){if(!questDone(save,f))return{ok:false,msg:"Quest: "+f.quest.label};save.unlocked.push(id);return{ok:true,msg:f.name+" unlocked by quest!"};}if(save.gems<f.cost)return{ok:false,msg:"Need "+f.cost+" gems"};save.gems-=f.cost;save.unlocked.push(id);return{ok:true,msg:f.name+" unlocked!"};}
function buyShop(save,id){const it=SHOP.find(x=>x.id===id);if(!it)return{ok:false,msg:"Unknown item"};if(save.owned.includes(id)){save[it.kind==="spawn"?"spawnAnim":"victoryAnim"]=id;return{ok:true,msg:"Equipped "+it.name};}if(save.gems<it.cost)return{ok:false,msg:"Need "+it.cost+" gems"};save.gems-=it.cost;save.owned.push(id);save[it.kind==="spawn"?"spawnAnim":"victoryAnim"]=id;return{ok:true,msg:"Bought + equipped "+it.name};}
function ratingDelta(my,opp,won){const exp=1/(1+Math.pow(10,(opp-my)/400));return Math.round(32*((won?1:0)-exp));}
function ratingTier(r){return r>=2400?"DOOM GOD":r>=2000?"Grand Doom":r>=1750?"Diamond":r>=1550?"Platinum":r>=1400?"Gold":r>=1200?"Silver Doom":r>=1000?"Bronze Doom":"Rookie";}
function xpNeed(level){return 100+(level-1)*60;}
function gainXp(save,amt){save.xp+=amt;let ups=0;while(save.xp>=xpNeed(save.level)){save.xp-=xpNeed(save.level);save.level++;ups++;}return ups;}
const WORLD={w:2600,h:720,centerX:1300,floorY:620,stage:{left:120,right:2480},blast:{left:-420,right:3020,top:-520,bottom:1020},platforms:[]};
function makeFighter(id,x,face,mapId){const f=fighterById(id);const gy=groundYAt(mapId||"sky",x);return{id,map:mapId||"sky",x,y:gy==null?430:gy,vx:0,vy:0,face:face||1,pct:0,stocks:3,jumps:2,onGround:gy!=null,state:"spawn",stateT:0,atkCd:0,shield:100,shielding:false,dodging:0,ult:0,transform:0,combo:0,dead:false,respawn:0,spawnT:1.1};}
function knockback(pct,base,weight){return base*(0.55+pct/75)/Math.max(.7,weight||1);}
function applyHit(att,def,dmg,angle,baseKb){if(def.dodging>0||def.spawnT>0)return{hit:false};const d=dmg*(fighterById(att.id).power||1);if(def.shielding&&def.shield>0){def.shield=Math.max(0,def.shield-d*1.4);def.vx+=Math.cos(angle)*2;return{hit:true,shielded:true,dmg:0};}def.pct+=d;const kb=knockback(def.pct,baseKb||7,fighterById(def.id).weight);def.vx=Math.cos(angle)*kb;def.vy=Math.sin(angle)*kb-3;def.onGround=false;def.state="hurt";def.stateT=.28;att.ult=clamp(att.ult+d*.9,0,100);def.ult=clamp(def.ult+d*.55,0,100);return{hit:true,dmg:d,kb};}
function stepFighter(p,input,dt){dt=Math.min(dt,.033);p.stateT=Math.max(0,p.stateT-dt);p.atkCd=Math.max(0,p.atkCd-dt);p.dodging=Math.max(0,p.dodging-dt);p.transform=Math.max(0,p.transform-dt);if(p.respawn>0){p.respawn-=dt;if(p.respawn<=0){p.x=WORLD.centerX;p.y=260;p.vx=p.vy=0;p.pct=0;p.state="spawn";p.spawnT=1;}return p;}
 if(p.spawnT>0){p.spawnT-=dt;p.state="spawn";return p;}
 const f=fighterById(p.id),acc=p.onGround?2600:1700,max=f.speed*58;
 p.shielding=!!input.shield&&p.onGround;p.shield=clamp(p.shield+(p.shielding?-55:28)*dt,0,100);
 if(input.move&&!p.shielding){p.face=input.move>0?1:-1;p.vx=clamp(p.vx+input.move*acc*dt,-max,max);if(p.onGround&&p.stateT<=0)p.state="run";}
 else if(p.onGround){p.vx*=Math.pow(.0001,dt);if(Math.abs(p.vx)<4)p.vx=0;if(p.stateT<=0)p.state="idle";}
 if(input.jump&&p.jumps>0&&!p.shielding){p.vy=p.jumps===2?-780:-700;p.jumps--;p.onGround=false;p.state="jump";input.jump=false;}
 if(input.dodge&&p.dodging<=0){p.dodging=.32;p.vx=p.face*620;p.state="dodge";}
 p.vy+=1900*dt;p.vy=Math.min(p.vy,1050);const prevY=p.y;p.x+=p.vx*dt;p.y+=p.vy*dt;const wasGround=p.onGround;p.onGround=false;
 const gy=groundYAt(p.map,p.x);
 if(gy!=null&&p.vy>=0&&prevY<=gy+6&&p.y>=gy){p.y=gy;p.vy=0;p.onGround=true;p.jumps=2;if(!wasGround)p.state="land",p.stateT=.12;}
 else if(gy!=null&&wasGround&&p.vy>=0&&Math.abs(gy-p.y)<72){p.y=gy;p.vy=0;p.onGround=true;p.jumps=2;}
 if(!p.onGround&&p.stateT<=0)p.state=p.vy<0?"jump":"fall";
 return p;}
function isBlast(p){return p.x<WORLD.blast.left||p.x>WORLD.blast.right||p.y<WORLD.blast.top||p.y>WORLD.blast.bottom;}
function loseStock(p){p.stocks--;if(p.stocks<=0){p.dead=true;return true;}p.respawn=1.4;p.x=WORLD.centerX;p.y=220;p.vx=p.vy=0;return false;}
function botInput(bot,foe,diffKey,t){const d=DIFF[diffKey]||DIFF.medium;const dx=foe.x-bot.x,dy=foe.y-bot.y;const inp={move:0,jump:false,attack:false,ability:false,ult:false,shield:false,dodge:false};
 if(bot.respawn>0||bot.spawnT>0)return inp;
 const want=Math.abs(dx)>72?Math.sign(dx):0;inp.move=Math.random()<d.react?want:0;
 const offStage=bot.x<WORLD.stage.left+30||bot.x>WORLD.stage.right-30||bot.y>700;
 if(offStage){inp.move=Math.sign(WORLD.centerX-bot.x)||1;if(bot.jumps>0&&(bot.y>600||Math.abs(bot.x-WORLD.centerX)>900))inp.jump=true;}
 else if(dy<-90&&Math.random()<d.aggro*.03)inp.jump=true;
 if(Math.abs(dx)<105&&Math.abs(dy)<90){inp.attack=Math.random()<d.aggro*.12;inp.ability=Math.random()<d.aggro*.035;if(bot.ult>=100)inp.ult=Math.random()<d.aggro*.2;}
 if(Math.abs(dx)<150&&foe.state==="attack"&&Math.random()<d.react*.08)inp.shield=true;
 if(bot.pct>110&&Math.random()<.01)inp.dodge=true;
 return inp;}
/* Smash camera: frame both fighters, zoom out as they spread across the long stage. */
function cameraFor(a,b,focus){const pts=[a,b].filter(p=>p&&p.respawn<=0);const list=pts.length?pts:[a||b];let cx=list.reduce((s,p)=>s+p.x,0)/list.length,cy=list.reduce((s,p)=>s+(p.y-110),0)/list.length;
 const spread=list.length>1?Math.abs(list[0].x-list[1].x):0,spreadY=list.length>1?Math.abs(list[0].y-list[1].y):0;
 let scale=clamp(1280/(1050+spread*1.25),.46,1.02);scale=Math.min(scale,720/(620+spreadY*1.1));
 if(focus){cx=focus.x;cy=focus.y;scale=focus.scale||1.12;}
 return{x:clamp(cx,-80,WORLD.w+80),y:clamp(cy,150,620),scale};}
/* Longer ult cinematic timeline (seconds). */
const ULT_CINE={dur:3.4,charge:.75,leap:1.55,hover:2.15,dive:2.62,impact:2.62,slowmo:3.0};
function ultPhase(t){return t<ULT_CINE.charge?"charge":t<ULT_CINE.leap?"leap":t<ULT_CINE.hover?"hover":t<ULT_CINE.dive?"dive":t<ULT_CINE.slowmo?"impact":"land";}
function sanitizeName(s){return String(s||"").trim().toLowerCase().replace(/[^a-z0-9_]/g,"").slice(0,18);}
function canModerate(actor,target){if(!actor||!target)return false;if(target.role==="owner")return false;if(actor.role==="owner")return actor.uid!==target.uid;if(actor.role==="admin")return target.role==="player";return false;}
return{FIGHTERS,MAPS,mapById,groundYAt,cameraFor,ULT_CINE,ultPhase,SPRITE,spriteFrame,SHOP,DIFF,MODEL,SHOWCASE,showcaseAt,poseBlend,WORLD,clamp,defaultSave,normalizeSave,fighterById,questDone,canUse,unlockFighter,buyShop,ratingDelta,ratingTier,xpNeed,gainXp,makeFighter,knockback,applyHit,stepFighter,isBlast,loseStock,botInput,sanitizeName,canModerate};
});
