// Fixed-step arcade simulation. Drawing and input live outside this class.
const TAU = Math.PI * 2;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
const rand = (lo,hi) => lo + Math.random() * (hi-lo);
const colors = ['#51e7ff','#ff75bc','#ffcb46','#43ffbe'];
const roles=[
 {name:'突擊兵',color:'#63d9ff',hp:100,rate:.78,power:.94,speed:1.06,icon:'double',trait:'高速連射',ult:'流星彈幕',desc:'6 秒內加速射擊，發射五道光束'},
 {name:'重裝兵',color:'#ff746e',hp:145,rate:1.15,power:1.15,speed:.91,icon:'shield',trait:'厚甲耐打',ult:'守護力場',desc:'全隊獲得 5 秒護盾，震退周圍敵人'},
 {name:'醫療兵',color:'#50ffc1',hp:105,rate:1.04,power:.97,speed:1,icon:'plus',trait:'戰地救護',ult:'生命脈衝',desc:'存活隊員回復 12 點，無法復活隊友'},
 {name:'工程師',color:'#ffce52',hp:100,rate:1.2,power:.95,speed:1,icon:'power',trait:'自動部署哨兵',ult:'蜂群出動',desc:'召喚 4 架護衛機協同作戰 10 秒'},
 {name:'異能者',color:'#ce98ff',hp:90,rate:1,power:1,speed:1.08,icon:'burst',trait:'命中使敵減速',ult:'絕對零度',desc:'凍結全場敵人 4 秒，清除敵方光彈'}
];
const maps=[
 ['廢墟都市','赤瞳骷髏','避開隕石落點','#ff885d'],
 ['冰封基地','極冰夜梟','寒霜區會減速','#73e7ff'],
 ['火山工廠','熔爐巨像','避開熔岩噴泉','#ff9e40'],
 ['太空母艦','星際戰艦','小心軌道光束','#ac96ff'],
 ['異星實驗室','深淵之眼','遠離腐蝕孢子','#8afa85'],
 ['沉沒神殿','海淵巨鉗','漩渦會減速','#3bfaec'],
 ['螢光密林','噬月花后','遠離毒藤花叢','#9bff61'],
 ['流沙王陵','流沙蠍王','避開流沙陷阱','#ffd079'],
 ['雷霆雲城','雷鳴獅鷲','注意雷擊落點','#7cbdff'],
 ['日蝕王座','日蝕龍皇','避開暗星爆裂','#ff609a'],
 ['機關鐘塔','黃銅時守','離開齒輪陷阱','#ffc15b'],
 ['霓晶礦坑','裂晶魔后','閃開晶石爆裂','#7dfaff'],
 ['幽冥燈市','百鬼燈主','小心鬼火灼傷','#ff83ab']
];
const routesPool=[0,1,2,3,4,5,6,7,10,11,12,8];
const finals=[['日蝕龍皇','#ff6185'],['冥海女帝','#76fcff'],['星核泰坦','#ffe27b']];
function bossName(map,wave){return map===9?finals[Math.floor((wave-1)/10)%3][0]:maps[map][1];}
const terrain=[
 [2,65,.38,15],[2,94,4.5,0],[3,63,1.6,13],[1,49,.85,17],[2,76,3.4,7],
 [3,88,3.5,0],[3,58,2.3,8],[2,91,2.9,0],[4,52,.39,19],[3,77,.86,18],[3,71,.58,15],[3,85,.45,16],[4,64,.71,14]
];
function levelOf(xp){return Math.min(10,1+Math.floor(Math.sqrt(Math.max(0,xp)/55)));}
const powerups = {
  repair:{name:'急救包', color:'#63ffb0'}, rapid:{name:'超頻', color:'#ffe25e'},
  split:{name:'三重射擊',color:'#65eaff'}, shield:{name:'護盾',color:'#bd99ff'}
};
const upgrades = [
  ['火力強化','每發傷害增加 4','power','#ff9864'],
  ['抗衝裝甲','受到的傷害減少 6%，至多兩層','heart','#ff7a99'],
  ['快速充能','衝刺冷卻時間縮短 25%','bolt','#ffdb54'],
  ['射速強化','每秒發射量增加 25%','double','#66deff'],
  ['擴大脈衝','衝刺震波範圍增加 45','burst','#cda0ff'],
  ['機動強化','移動速度增加 15%','wing','#69fbbb'],
  ['連鎖閃電','命中時有 25% 機率電擊附近另一隻怪物','bolt','#8cefff'],
  ['護衛僚機','每人增加一架自動攻擊的護衛機','wing','#ffcf53'],
  ['能量迴路','大招充能速度增加 30%','burst','#c694ff'],
  ['吸附力場','道具拾取半徑增加 55','plus','#75e7ce'],
  ['相位光束','每發主光束能多穿透一隻怪物','split','#91b7ff'],
  ['破盾增幅','對魔王護甲的傷害增加 20%，至多三層','burst','#ff77b6']
];
const enemyStats = {
  // collision radius, health, movement, impact, color
  drone:[15, 24, 91, 16, '#ff4c69'],
  dart:[13, 14, 186, 13, '#ff61b2'],
  tank:[24, 95, 59, 24, '#ff922c'],
  orb:[18, 46, 71, 15, '#c875ff'],
  boss:[60, 810, 61, 28, '#ff375f']
};
function nearest(from, items, ok = () => true) {
  let best=null, d=Infinity;
  for(const v of items){
    if(!ok(v)) continue;
    const s=(v.x-from.x)**2+(v.y-from.y)**2;
    if(s<d){d=s;best=v;}
  }
  return best;
}
class Battle {
  constructor(config, sound = ()=>{}) {
    this.config={...config};
    this.sound=sound;
    this.trial=config.mode==='trial';this.contest=config.mode==='contest';
    this.race=config.mode==='race'||this.contest;
    this.ranked=this.trial||this.contest;
    if(this.trial)config=this.config={...config,humans:1,bots:0};
    this.humans=config.humans;
    this.map=routesPool.includes(config.map)?config.map:0; this.online=!!config.online;
    this.zoneWait=6; this.zones=[]; this.turrets=[]; this.arcs=[];
    this.stack=upgrades.map(()=>0); this.serial=0;
    const count=config.humans+config.bots;
    this.players=Array.from({length:count}, (_,i)=>{
      const angle=i*TAU/count+Math.PI;
      const role=config.roles?.[i]??[0,2,3,4][i],spec=roles[role];
      const rank=(this.race||this.ranked||this.online||i>=this.humans)?1:clamp(config.ranks?.[role]||1,1,10);
      const max=spec.hp+(rank-1)*4;
      return {
        id:i,role,max,rank,score:0,stages:0,pointsRemainder:0,fall:0,fallX:0,fallY:0,medWait:3,skill:0,rounds:0,stumble:0,pulseWait:10,aidWait:0,frost:0,ice:0,charge:35,active:0,slow:0,drone:0,deploy:2,uses:0,glow:0, name:i<this.humans?'P'+(i+1):'CPU'+(i-this.humans+1),
        cpu:i>=this.humans, x:640+(count>1?105*Math.cos(angle):0), y:395+(count>2?92*Math.sin(angle):0),
        hp:max, kills:0, survived:0, aim:i%2?Math.PI:0, moving:false,
        dx:i%2?-1:1, dy:0, fire:0, flash:0, dash:0, cooldown:0, safe:.8,
        rapid:0, split:0, deflectCD:0,shield:0, think:0, ai:{x:0,y:0}
      };
    });
    this.damage=12; this.interval=.157; this.cool=4.2; this.speed=207;
    this.radius=124;
    this.time=0;this.aidTimer=0; this.state='play'; this.wave=0; this.shake=0;
    this.enemies=[]; this.shots=[]; this.drops=[]; this.sparks=[]; this.texts=[]; this.rings=[];
    this.kills=0;this.nextDrop=9;this.saved=false;
    this.beginWave();
  }
  living(){return this.players.filter(p=>p.hp>0)}
  beginWave(){
    const w=++this.wave,n=this.living().length;
    this.final=w%10===0;
    this.chapter=Math.ceil(w/10);
    if(w%10===1)this.visited=[];
    if(w>1)this.map=this.nextMap;
    this.visited.push(this.map);
    this.routes=[];this.nextMap=-1;this.choices=[];
    this.bossName=bossName(this.map,w);resetFloor(this);
    this.domain=null;this.returned=[];this.shown=new Set();this.fields=[];this.quake=null;
    this.bossWave=false;this.phase='pack';this.warning=0;this.cleared=w-1;
    this.total=Math.round((29+Math.min(29,w*2))*(1+.54*(n-1)));
    this.intervalSpawn=(23+Math.min(13,w*1.2))/(this.total-2);
    this.left=this.total;
    this.zoneWait=5.5;this.elapsed=0;this.spawnWait=.65;this.rest=0;
    this.drops=[];this.zones=[];this.arcs=[];this.shots=[];this.texts=[];this.rings=[];this.sparks=[];this.turrets=[];
    this.players.forEach((p,i)=>{
      const a=i*TAU/this.players.length+Math.PI;
      p.x=640+(this.players.length>1?105*Math.cos(a):0);p.y=395+(this.players.length>1?92*Math.sin(a):0);
      cancelPush(p);p.fall=0;p.ice=0;p.frost=0;p.skill=skillLevel(this.cleared);p.stumble=0;p.fallLock=0;p.think=0;
      if(!p.hp)return;
      if(milestones.includes(this.cleared)){
        this.pop(p.x,p.y-23,roleSkills[p.role][p.skill-1][0],roles[p.role].color);
        this.ring(p.x,p.y,roles[p.role].color,83,.72);
      }
      p.safe=1.3;p.deploy=1;p.cooldown=0;p.dash=0;p.slow=0;p.fire=0;p.glow=0;p.flash=0;
    });
    this.sound('wave');
  }
  addEnemy(kind){
    const [radius,base,speed,dmg,col]=enemyStats[kind];
    const boss=kind==='boss',final=boss&&this.final;
    let x,y;
    for(let i=0;i<9;i++){
      const side=Math.floor(Math.random()*4),pad=18;
      x=side===0?48-pad:side===1?1232+pad:rand(80,1200);
      y=side===2?116-pad:side===3?678+pad:rand(135,660);
      if(boss){x=clamp(x,145,1135);y=clamp(y,215,585);}
      if(this.living().every(p=>Math.hypot(p.x-x,p.y-y)>(boss?345:210)))break;
    }
    const w=this.wave,r=final?83:radius;
    const scale=1+.079*(w-1)+.0035*Math.max(0,w-9)**2;
    const hp=boss?(325+64*w+2.7*w*w)*(final?3.738:1.8445)*(1+.7*(this.living().length-1)):base*scale;
    const color=final?finals[(this.chapter-1)%3][1]:boss?maps[this.map][3]:col;
    const trait=boss?-1:this.map*4+beastKinds.indexOf(kind);
    this.enemies.push({id:++this.serial,trait,plates:trait===30?2:0,cast:rand(.12,.78),armor:0,
      haste:0,phased:0,rush:0,wobble:0,wind:0,blast:0,locked:false,jumps:0,leap:4.4,stun:0,freeze:0,slow:0,fury:0,chain:0,rage:false,x,y,kind,r,hp,maxHp:hp,age:0,
      speed:speed*Math.min(boss?1.52:2.1,1+(w-1)*.045)*rand(.92,1.07),
      damage:dmg+Math.floor((w-1)*1.04),color,angle:0,phase:rand(0,TAU),tier:1,volley:0,
      flash:0,fire:boss?.69:rand(.7,1.5),knock:0,knockAngle:0,entered:boss});
    if(boss)raiseGuard(this,this.enemies.at(-1),true);
    if(boss){this.ring(x,y,color,155,.77);this.particles(x,y,color,32,185);}
  }
  spawn(dt){
    if(this.phase==='warning'){
      this.warning-=dt;
      if(this.warning<=0){this.phase='boss';for(const o of [...this.drops,...this.turrets,...this.players.filter(p=>!p.hp)])safeDrop(this,o);this.addEnemy('boss');this.zoneWait=3.7;}
      return;
    }
    if(this.phase!=='pack')return;
    this.spawnWait-=dt;
    while(this.left>0&&this.spawnWait<=0&&this.enemies.length<72){
      const q=Math.random(),i=this.total-this.left;
      const early=['drone','dart','drone','tank','orb'];
      let kind=i<early.length?early[i]:q<.13?'orb':q<.27?'tank':q<.5?'dart':'drone';
      this.addEnemy(kind);
      this.left--;this.spawnWait+=this.intervalSpawn;
      if(i===0)this.spawnWait=0;
    }
    this.spawnWait=Math.max(this.spawnWait,-.25);
  }
  nextPhase(){
    if(this.phase!=='pack')return;
    mend(this,1.8);this.phase='warning';this.pits=borderPits(this);this.bossWave=true;this.warning=1.6;
    this.fields=[];this.zones=[];this.shots=[];this.sound(this.final?'final':'boss');
  }
  waveCleared(){
    if(this.phase!=='boss'||!this.living().length||this.enemies.some(e=>e.kind==='boss'&&e.hp>0))return;
    this.domain=null;this.pits=[];
    mend(this,0);this.fields=[];this.quake=null;this.cleared=this.wave;this.phase='clear';this.rest=this.contest?2.8:1.45;
    this.zones=[];this.turrets=[];this.shots=[];this.enemies=[];this.arcs=[];
    for(const p of this.players){
      cancelPush(p);p.ice=p.frost=p.fall=0;
      if(p.hp>0){p.stages++;p.score+=this.final?1500:500;}
      if(!this.race&&!p.hp){
        p.hp=Math.ceil(p.max*.4);p.shield=p.rapid=p.split=p.active=p.dash=p.slow=p.flash=0;
        p.moving=false;p.think=p.fire=p.stumble=0;p.safe=1.3;
        this.returned.push(p.id);
        this.pop(p.x,p.y-20,'通關復活 · '+p.hp+' HP','#91ffcf');
        this.ring(p.x,p.y,colors[p.id],70);
      }
      if(p.hp>0){
        p.cooldown=0;p.deploy=1;
      }
    }
    this.routes=[];
    // The last destination in each chapter is reserved for the greater boss.
    if((this.wave+1)%10===0)this.routes=[9];
    else for(let i=1;i<=routesPool.length;i++){
      const dest=routesPool[(routesPool.indexOf(this.map)+i)%routesPool.length];
      if(this.final||!this.visited.includes(dest))this.routes.push(dest);
    }
    if(this.final){
      const recent=this.visited;
      this.routes.sort((a,b)=>Number(recent.includes(a))-Number(recent.includes(b))||a-b);
    }
    this.nextMap=this.routes[0];this.sound('win');
    if(!this.race){
      const limits=[Infinity,2,5,4,4,3,1,2,3,2,2,3];
      const pool=this.stack.map((_,i)=>i).filter(i=>this.stack[i]<limits[i]);
      this.choices=[];
      while(this.choices.length<3&&pool.length)this.choices.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
    }
  }
  route(dest){
    if(this.state!=='upgrade'||!this.routes.includes(dest))return false;
    this.nextMap=dest;return true;
  }
  finish(){
    if(this.state!=='upgrade'||(!this.final&&!this.trial))return;
    this.completed=true;this.state='over';this.sound('win');
  }
  improve(i,dest=this.nextMap){
    if(this.state!=='upgrade'||!this.choices.includes(i)||!this.route(dest))return;
    this.stack[i]++;if(i===0)this.damage+=4;
    if(i===2)this.cool*=.75;
    if(i===3)this.interval/=1.25;
    if(i===4)this.radius+=45;
    if(i===5)this.speed*=1.15;
    this.state='play';this.beginWave();
  }
  // Only send display state. Projectile owners and AI targets stay on the server.
  snapshot(){
    const round=Math.round;
    return {config:this.config,state:this.state,winner:this.winner?{id:this.winner.id,name:this.winner.name,cpu:this.winner.cpu}:null,
      humans:this.humans,players:this.players.map(({ai,think,...data})=>data),
      phase:this.phase,warning:this.warning,chapter:this.chapter,completed:!!this.completed,cleared:this.cleared,
      routes:this.routes,nextMap:this.nextMap,visited:this.visited,final:this.final,bossName:this.bossName,total:this.total,left:this.left,
      bossWave:this.bossWave,wave:this.wave,time:this.time,elapsed:this.elapsed,rest:this.rest,shake:this.shake,
      trial:this.trial,contest:this.contest,ranked:this.ranked,race:this.race,map:this.map,kills:this.kills,cool:this.cool,interval:this.interval,stack:this.stack,choices:this.choices,
      pits:this.pits,domain:this.domain,returned:this.returned,blocks:this.blocks,floorState:this.floorState,floorClock:this.floorClock,gaps:this.gaps,
      warningLength:this.warningLength,openLength:this.openLength,
      quake:this.quake,fields:this.fields,drops:this.drops,rings:this.rings,texts:this.texts,arcs:this.arcs,zones:this.zones,turrets:this.turrets,
      enemies:this.enemies.map(({id,kind,x,y,angle,phase,flash,fire,r,hp,maxHp,color,rage,fury,chain,tier,freeze,slow,trait,locked,stun,guardMax,guard,glint,exposed,broken,wind,line,charging,rush,plates,armor,phased,haste})=>
        ({id,kind,x:round(x),y:round(y),angle,phase,flash,fire,r,hp,maxHp,color,rage,fury,chain,tier,freeze,slow,trait,locked,stun,guardMax,guard,glint,exposed,broken,wind,line,charging,rush,plates,armor,phased,haste})),
      shots:this.shots.map(s=>({x:round(s.x),y:round(s.y),vx:round(s.vx),vy:round(s.vy),heavy:s.heavy,style:s.style,bad:s.bad,color:s.color})),
      sparks:this.sparks.slice(-60).map(a=>({x:round(a.x),y:round(a.y),color:a.color,size:a.size,t:a.t}))};
  }
  energize(p,v){
    if(!p.hp||p.charge>=100||p.active>0)return;
    p.charge=Math.min(100,p.charge+v*(1+.3*this.stack[8]));
    if(p.charge===100&&!p.cpu){this.sound('pickup');this.pop(p.x,p.y,'大招就緒',roles[p.role].color);}
  }
  ultimate(p){
    if(p.charge<100||p.hp<=0||this.rest>0||this.state!=='play'||this.phase==='clear')return;
    p.charge=0;p.uses++;
    const job=roles[p.role],c=job.color,team=this.race?[p]:this.players;
    this.sound('ultimate');this.pop(p.x,p.y-24,job.ult,c);
    this.ring(p.x,p.y,c,310,.65);this.ring(p.x,p.y,'#fffbb8',180,.46);
    this.particles(p.x,p.y,c,33,260);p.safe=Math.max(.55,p.safe);this.shake=3;
    const enhanced=p.skill>=3;
    p.active=(enhanced?[8,7,1,12,6]:[6,5,1,10,4])[p.role];
    if(p.role===1){
      for(const q of team)if(q.hp>0){q.shield=Math.max(q.shield,p.active);this.ring(q.x,q.y,c,76,.6);}
      for(const m of this.enemies)if(m.hp>0&&dist(p,m)<300){
        m.knockAngle=Math.atan2(m.y-p.y,m.x-p.x);m.knock=m.kind==='boss'?60:760;
        this.hit(m,p,4*this.damage);
      }
    }else if(p.role===2){
      for(const q of team){
        if(!q.hp)continue;
        repairPulse(this,p,q,enhanced?16:12);
        this.ring(q.x,q.y,c,102,.75);this.particles(q.x,q.y,c,12);
        this.arcs.push({x:p.x,y:p.y,u:q.x,v:q.y,t:.38,color:c});
      }
    }else if(p.role===4){
      this.shots=this.shots.filter(b=>!b.bad);
      for(const m of this.enemies)if(m.hp>0&&!m.locked){
        m.freeze=p.active;this.sound('crystal');this.ring(m.x,m.y,'#82eeff',m.r*2,.54);this.hit(m,p,(enhanced?4:2)*this.damage);
      }
    }
  }
  helpers(p,dt){
    if(p.role===2&&p.skill)medicPulse(this,p,dt);
    if(p.role===3&&p.deploy<=0&&this.enemies.length){
      this.turrets.push({x:p.x,y:p.y,id:p.id,t:p.skill>=2?10:7,fire:0,angle:0,twin:p.skill>=1});p.deploy=11;
      this.ring(p.x,p.y,'#ffca48',55);
    }
    const count=droneCount(this,p);
    if(count&&p.drone<=0){
      for(let i=0;i<count;i++){
        const a=this.time*2.35+TAU*i/count;
        this.assistShot({x:p.x+Math.cos(a)*53,y:p.y+Math.sin(a)*53},p,.68);
      }
      p.drone=.45;
    }
  }
  assistShot(o,p,power){
    const m=nearest(o,this.enemies,m=>m.hp>0&&!m.locked&&!(m.phased>0));
    if(!m)return;
    const a=o.angle=Math.atan2(m.y-o.y,m.x-o.x);
    this.shots.push({x:o.x,y:o.y,vx:730*Math.cos(a),vy:730*Math.sin(a),player:p,damage:this.damage*power,color:'#ffe368',life:1.7});
  }
  environment(dt){
    this.zoneWait-=dt;
    if(this.zoneWait<=0){
      const [n,r,duration]=terrain[this.map];
      for(let i=0;i<n;i++){
        const target=this.living()[Math.floor(Math.random()*this.living().length)];
        if(!target)break;
        const x=i?rand(140,1140):target.x,y=i?rand(210,580):target.y;
        this.zones.push({x,y,r,kind:this.map,delay:1.7+i*.18,t:duration});
      }
      this.zoneWait=Math.max(5,9-this.wave*.23);
    }
    for(const z of this.zones){
      if(z.delay>0){
        z.delay-=dt;
        if(z.delay<=0){this.ring(z.x,z.y,maps[this.map][3],z.r,.35);this.particles(z.x,z.y,maps[this.map][3],10);}
        continue;
      }
      z.t-=dt;
      for(const p of this.players){
        if(!p.hp||protectedNow(this,p)||(z.kind===3?Math.abs(p.x-z.x):dist(p,z))>z.r)continue;
        if(!terrain[z.kind][3])p.slow=Math.max(.28,p.slow);
        else this.hurt(p,terrain[z.kind][3]);
      }
    }
    this.zones=this.zones.filter(z=>z.t>0);
    for(const o of this.turrets){
      o.t-=dt;o.fire-=dt;
      const p=this.players[o.id];if(!p.hp)o.t=0;
      else if(o.fire<=0){
        if(o.twin){
          for(const sign of [-1,1]){
            const muzzle={x:o.x-sign*9*Math.sin(o.angle),y:o.y+sign*9*Math.cos(o.angle)};
            this.assistShot(muzzle,p,.68);
            if(muzzle.angle!=null)o.angle=muzzle.angle;
          }
        }else this.assistShot(o,p,.91);
        o.fire=.25;
      }
    }
    this.turrets=this.turrets.filter(o=>o.t>0);
  }
  pop(x,y,label,color){
    this.texts.push({x,y,label,color,t:.88});
  }
  particles(x,y,col,n,spread=130){
    for(let i=0;i<n;i++){
      const a=rand(0,TAU),v=rand(spread*.23,spread);
      this.sparks.push({x,y,vx:v*Math.cos(a),vy:v*Math.sin(a),t:rand(.12,.42),color:i%3===0?'#fffedb':col,size:Math.ceil(rand(1,5))});
    }
  }
  ring(x,y,color,r=36,life=.27){this.rings.push({x,y,color,r,t:life,life})}
  dash(p, input){
    const len=Math.hypot(input.x,input.y);
    p.dx=len>.03?input.x/len:p.dx; p.dy=len>.03?input.y/len:p.dy;
    p.dash=.17;p.cooldown=this.cool;p.safe=Math.max(p.safe,.43);
    const c=colors[p.id];
    this.sound('burst');dashSkill(this,p);
    this.ring(p.x,p.y,c,this.radius,.29);this.particles(p.x,p.y,c,16,225);
    for(const m of this.enemies){
      if(m.hp>0 && dist(m,p)<this.radius+m.r){
        m.knockAngle=Math.atan2(m.y-p.y,m.x-p.x);m.knock=m.kind==='boss'?20:460;
        this.hit(m,p,this.damage*3.5,true);
      }
    }
    for(const s of this.shots) if(s.bad&&dist(p,s)<this.radius) s.life=0;
  }
  hit(m,p,damage,pulse=false){
    if(m.hp<=0||m.locked||m.phased>0)return;
    if(m.plates>0){
      announce(this,m);m.plates--;this.ring(m.x,m.y,'#a3e9ff',37);m.flash=.06;return;
    }
    const power=damage*(1+.018*(p.rank-1))*(p.role===4&&p.skill>=2&&(m.freeze>0||m.slow>0)?1.3:1);
    if(m.guard>0){
      const before=m.guard;
      damageGuard(this,m,power*(1+.2*this.stack[11]),pulse);
      earnedDamage(p,before-m.guard);furyHit(m,(before-m.guard)*.65);
      return;
    }
    const before=m.hp;
    m.hp-=power*(m.armor>0?.4:m.exposed>0?1.35:1);
    if(m.kind==='boss')furyHit(m,before-Math.max(m.jumps?0:m.maxHp*.58,m.hp));
    // Reserve a first leap even when a full squad bursts down a boss in one volley.
    if(m.kind==='boss'&&!m.jumps&&m.hp<=m.maxHp*.58){
      m.hp=Math.max(m.hp,m.maxHp*.58);earnedDamage(p,before-m.hp);
      if(this.domain?.k===7&&this.domain.age<2.44)m.pendingLeap=true;
      else beginLeap(this,m);
      return;
    }
    if(m.kind==='boss')earnedDamage(p,before-Math.max(0,m.hp));
    if(p.role===4)m.slow=1.2;
    if(m.kind==='boss'&&m.hp>0&&this.final){
      const tier=m.hp<=m.maxHp/3?3:m.hp<=m.maxHp*2/3?2:1;
      if(tier>m.tier){
        m.tier=tier;m.rage=tier===3;raiseGuard(this,m);m.freeze=0;m.fire=.92;
        this.sound('boss');this.ring(m.x,m.y,m.color,220,.6);
        this.pop(m.x,m.y-62,tier===2?'第二階段 · 召喚':'最後階段 · 狂暴',m.color);
        for(let i=0;i<2+tier;i++)this.addEnemy(i%2?'dart':'drone');
      }
    }else if(m.kind==='boss'&&m.hp>0&&!m.rage&&m.hp<m.maxHp*.5){
      m.rage=true;raiseGuard(this,m);this.ring(m.x,m.y,'#ff487a',175,.7);this.pop(m.x,m.y-42,'狂暴 · 重鑄護甲','#ff94ab');this.shake=4;
    }
    m.flash=.068;
    if(m.hp>0) return;
    this.kills++;p.kills++;if(p.hp>0)p.score+=m.kind==='boss'?300:100;this.energize(p,2);
    const boss=m.kind==='boss';
    if(!boss)creatureDeath(this,m);
    this.sound('break');
    this.particles(m.x,m.y,m.color,boss?54:10,boss?285:136);
    this.ring(m.x,m.y,m.color,boss?126:m.r*1.7);
    if(boss){
      this.shake=6;this.pop(m.x,m.y-30,'魔王擊破！','#ffe270');
      for(const s of this.shots)if(s.bad)s.life=0;
      return;
    }
    if(this.kills>=this.nextDrop){
      const key=Math.random()<.22?'repair':['rapid','split','shield'][Math.floor(rand(0,3))];
      this.drops.push(safeDrop(this,{x:clamp(m.x,90,1190),y:clamp(m.y,160,630),key,t:13}));
      this.nextDrop=this.kills+Math.floor(rand(7,13));
    }
  }
  hurt(p,amount,seismic=false,prefix=''){
    if((!seismic&&!prefix&&p.safe>0)||p.hp<=0||protectedNow(this,p))return;
    amount=Math.max(1,Math.round(amount*(p.role===1&&p.skill?.8:1)*(1-.06*this.stack[1])));
    p.hp=Math.max(0,p.hp-amount);this.energize(p,5);
    p.flash=.14;p.safe=.8;
    if(!p.cpu){this.shake=4;this.sound('hurt');}
    this.pop(p.x,p.y-34,(seismic?'地震 −':prefix+'−')+amount,'#ff8a9a');
    this.particles(p.x,p.y,colors[p.id],8);
    if(!p.hp){
      this.sound('down');
      this.ring(p.x,p.y,colors[p.id],66);
      cancelPush(p);p.rapid=p.split=p.active=p.dash=p.ice=p.frost=0;safeDrop(this,p);
    }
  }
  collect(p,d){
    if(!p.hp||d.t<=0||this.state!=='play'||this.phase==='clear')return;
    const key=d.key;
    if(key==='repair'){
      if(p.hp<p.max){
        const n=Math.min(10,p.max-p.hp);p.hp+=n;this.pop(p.x,p.y-22,'急救包 +'+n,'#82ffb8');
      }else return;
    }else{
      p[key]=Math.max(p[key],key==='shield'?5:8);
      this.pop(p.x,p.y-28,powerups[key].name,powerups[key].color);
    }
    d.t=0;
    this.ring(p.x,p.y,powerups[key].color,54);
    this.sound('pickup');
  }
  computer(p,dt){
    if(threatened(this))return escapeAI(this,p);
    p.think-=dt;
    if(p.think>0)return p.ai;
    p.think=rand(.11,.23);
    let vx=(640-p.x)*.002,vy=(395-p.y)*.003, danger=0;
    let threat=Infinity;
    const help=p.hp<p.max*.45?nearest(p,this.drops,d=>d.key==='repair'&&d.t>0):null;
    const loot=nearest(p,this.drops,d=>d.t>0&&(d.key!=='repair'||p.hp<p.max*.8));
    const patient=p.role===2&&!this.race?mostUrgent(this,p):null;
    const goal=patient&&patient!==p&&dist(p,patient)>135?patient:help || (loot&&!reserveKit(this,p,loot)&&dist(loot,p)<(p.hp<50?550:260)?loot:null);
    if(goal) {
      const s=help?1.85:1.22;
      const k=s/Math.max(20,dist(p,goal));
      vx=(goal.x-p.x)*k;vy=(goal.y-p.y)*k;
    } else {
      vx+=Math.cos(this.time*.81+p.id*1.85)*.56;
      vy+=Math.sin(this.time*.7+p.id*1.85)*.56;
    }
    for(const m of this.enemies){
      const d=dist(m,p);
      if(d>185)continue;
      threat=Math.min(threat,d-m.r);
      const k=Math.pow((185-d)/109,2)/Math.max(1,d);
      vx+=(p.x-m.x)*k;vy+=(p.y-m.y)*k;
      if(d<103)danger++;
    }
    for(const b of this.shots){
      if(!b.bad)continue;
      const sx=p.x-b.x-b.vx*.2,sy=p.y-b.y-b.vy*.2;
      const d=Math.hypot(sx,sy);
      if(d<53){vx+=sx*.037;vy+=sy*.037;}
    }
    for(const z of this.zones.concat(this.fields)){
      const dx=p.x-z.x,dy=z.kind===3?0:p.y-z.y,d=Math.hypot(dx,dy);
      if(z.delay<.9&&d<z.r+28){vx+=dx===0?2:dx*2/d;vy+=dy*2/Math.max(1,d);}
    }
    for(const a of this.players){
      if(a===p||a.hp<=0) continue;
      const d=dist(a,p);
      if(d<94){const k=(94-d)/Math.max(d*65,1);vx+=(p.x-a.x)*k;vy+=(p.y-a.y)*k;}
    }
    if(p.x<130)vx+=(130-p.x)*.025;if(p.x>1150)vx-=(p.x-1150)*.025;
    if(p.y<185)vy+=(185-p.y)*.04;if(p.y>605)vy-=(p.y-605)*.04;
    if(!p.shield&&this.floorState!=='solid'){
      for(const g of this.gaps){
        const dx=p.x-g.x,dy=p.y-g.y,d=Math.hypot(dx,dy);
        if(d<105){
          const f=(105-d)*.048/Math.max(d,1);
          vx+=d?dx*f:3;vy+=dy*f;
        }
      }
    }
    const dodge=domainAI(this,p);
    if(dodge.hold){vx=vy=0;}else{vx+=dodge.x;vy+=dodge.y;}
    const speed=rand(.54,.88)/Math.max(1,Math.hypot(vx,vy));
    const ult=p.charge>=100&&(p.role===2?
      (this.race?[p]:this.players).some(a=>a.hp>0&&a.hp<a.max*(a.cpu?.58:.74)):this.enemies.some(e=>e.kind==='boss')||this.enemies.length>=4||threat<65);
    p.ai=steerAround(this,p,{ult,x:vx*speed,y:vy*speed,burst:!p.cooldown&&(dodge.burst||(danger>=2||threat<38)&&Math.random()<.63)});
    return p.ai;
  }
  move(p,u,dt){
    for(const k of ['ice','aidWait','stumble','fallLock','fire','flash','dash','cooldown','safe','rapid','split','shield','active','slow','drone','deploy','glow'])p[k]=Math.max(0,p[k]-dt);
    if(this.rest<=0){
      cpuMedic(this,p,dt);
      this.energize(p,dt*3.8);
      if(u.ult)this.ultimate(p);
      this.helpers(p,dt);
    }
    if(p.pushTime>0){applyPush(this,p,dt);if(!p.hp||p.fall>0)return;u={x:0,y:0};}
    if(p.ice>0&&!p.shield)u={x:0,y:0};
    const speed=this.speed*roles[p.role].speed*(p.slow>0?.54:1);
    if(u.burst&&!p.cooldown&&this.rest<=0)this.dash(p,u);
    const len=Math.hypot(u.x,u.y);
    p.moving=len>.05||p.dash>0;
    if(p.dash>0){
      p.x+=p.dx*760*dt;p.y+=p.dy*760*dt;
      this.particles(p.x,p.y,colors[p.id],2,72);
    }else if(p.moving&&!p.stumble){
      p.x+=u.x/Math.max(1,len)*speed*dt;p.y+=u.y/Math.max(1,len)*speed*dt;
      p.dx=u.x/len;p.dy=u.y/len;
    }
    p.x=clamp(p.x,66,1214);p.y=clamp(p.y,137,658);
    settlePlayer(this,p);if(!p.hp||p.fall>0)return;
    for(const d of this.drops) if(d.t>0 && dist(d,p)<37+55*this.stack[9] && (d.key!=='repair'||p.hp<p.max&&!reserveKit(this,p,d))) this.collect(p,d);
    const target=u.aim||nearest(p,this.enemies,m=>m.hp>0&&!m.locked&&!(m.phased>0));
    if(target){
      p.aim=Math.atan2(target.y-p.y,target.x-p.x);
      if(!p.fire&&!this.rest){
        const a=p.aim,offset=p.cpu?rand(-.048,.048):0;
        const nova=p.role===0&&p.active>0;
        const boosted=p.role===0&&p.skill&&++p.rounds%4===0;
        const fan=p.skill>=3?[-.46,-.31,-.15,0,.15,.31,.46]:[-.33,-.16,0,.16,.33];
        for(const off of nova?fan:p.split?[-.226,0,.226]:[0]){
          const dx=Math.cos(a+off+offset),dy=Math.sin(a+off+offset);
          this.shots.push({x:p.x+dx*17,y:p.y+dy*17,vx:dx*757,vy:dy*757,
            damage:this.damage*roles[p.role].power*(off?.78:1)*(boosted?1.8:1),player:p,color:boosted?'#ff8e46':nova?'#fff56e':roles[p.role].color,main:true,pierce:this.stack[10]+(boosted?1:0),life:1.84});
        }
        p.fire=this.interval*roles[p.role].rate*(p.cpu?1.14:1)*(nova?.48:p.rapid?.54:1);p.glow=.05;
        if(!p.cpu)this.sound('shot');
      }
    }else if(p.moving)p.aim=Math.atan2(p.dy,p.dx);
  }
  mob(m,dt){
    const p=nearest(m,this.players,q=>q.hp>0);
    if(!p) return;
    m.age+=dt;m.flash=Math.max(0,m.flash-dt);
    m.slow=Math.max(0,m.slow-dt);
    const boss=m.kind==='boss', orb=m.kind==='orb';
    if(boss)furyStep(this,m,dt);
    if(boss&&!m.locked){
      for(const key of ['glint','broken','exposed'])m[key]=Math.max(0,(m[key]||0)-dt);
    }
    if(m.locked||m.stun>0){m.stun=Math.max(0,m.stun-dt);return;}
    if(m.freeze>0){
      m.freeze=Math.max(0,m.freeze-dt);
      if(!m.freeze){this.particles(m.x,m.y,'#a8faff',12,144);this.sound('thaw');}
      return;
    }
    if(boss){
      if(m.pendingLeap&&this.domain?.age>=2.44){m.pendingLeap=false;beginLeap(this,m);return;}
      m.leap-=dt;
      if(m.leap<=0){beginLeap(this,m);return;}
    }else{
      if(threatened(this))return;
      if(creatureTick(this,m,p,dt))return;
    }
    // Aim the approach inside the arena even when the nearest player hugs the edge.
    const target=boss&&!m.entered?{x:clamp(p.x,160,1120),y:clamp(p.y,214,580)}:p;
    const d=dist(p,m),a=m.angle=Math.atan2(target.y-m.y,target.x-m.x);
    let speed=m.speed*(m.haste>0?1.52:1),side=m.wobble>0?170*Math.cos(12*m.age):0;
    if((orb||boss)&&m.entered){
      if(d<270){
        speed=orb?(d<202?-speed*.56:0):d<170?-speed*.35:speed*.25;
        side=Math.sin(m.age*1.8+m.phase)*52;
      }
      if(boss)m.fire-=dt;
      if(boss&&m.fire<=0){
        const final=boss&&this.final,rage=m.rage,w=this.wave;
        const phase=m.tier,turn=m.volley++;
        m.fire=m.chain?.68:final?1.49-phase*.195:rage?1.07:1.53;
        const kind=bossIndex(this);
        if(!turn||turn%4===0)this.pop(m.x,m.y-m.r*.55,signatures[kind][0],m.color);
        let n=[13,11,12,15,10,13,13,12,14,17,20,16,14,15,15][kind]+(rage?3:0);
        if(final&&phase===3)n+=4;
        if(m.chain)n+=5;
        for(let i=0;i<n;i++){
          let angle=a+TAU*i/n,v=147;
          const centered=i-(n-1)/2;
          switch(kind){
            case 0:angle+=turn%2*Math.PI/n;break;
            case 1:angle=a+centered*.2;v=165;break;
            case 2:v=i%2?193:120;break;
            case 3:angle=turn*.48+TAU*i/n;break;
            case 4:angle=a+centered*.34;v=122+16*Math.abs(centered);break;
            case 5:angle+=.28*Math.sin(turn);v=128+i%3*23;break;
            case 6:angle=a+(i%2?Math.PI:0)+(Math.floor(i/2)-2)*.27;break;
            case 7:angle+=turn*.45;v=i%2?100:203;break;
            case 8:v=178;angle+=.22*(turn%3);break;
            case 9:angle+=turn*.23;v=126+21*(i%3);break;
            case 10:angle=(i%2?1:-1)*turn*.22+TAU*i/n;v=i%2?158:112;break;
            case 11:angle=a+centered*(turn%2?.14:TAU/n);v=165;break;
            case 12:angle=turn*.39+i*TAU/n;v=i%2?222:126;break;
            case 13:angle=a+(i%3)*TAU/3+(Math.floor(i/3)-2)*.16;v=195;break;
            case 14:angle=a+centered*.24;v=135+10*Math.abs(centered);break;
          }
          v=Math.min(305,v*1.09+Math.min(w,18)*3);
          this.shots.push({x:m.x,y:m.y,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,
            bad:true,heavy:true,damage:10+Math.ceil(w*.72)+(final?3:0),color:m.color,life:6,style:kind===1?'slow':undefined,age:0});
        }
      }
    }
    if(boss&&m.rage)speed*=1.35;
    if(m.slow>0)speed*=.55;
    const dir=(!boss&&m.kind!=='dart'&&m.entered)?steerAround(this,m,{x:Math.cos(a),y:Math.sin(a)},true):null;
    m.x+=((dir?dir.x:Math.cos(a))*speed-Math.sin(a)*side+Math.cos(m.knockAngle)*m.knock)*dt;
    m.y+=((dir?dir.y:Math.sin(a))*speed+Math.cos(a)*side+Math.sin(m.knockAngle)*m.knock)*dt;
    m.knock*=Math.exp(-9*dt);
    const r=boss?m.r:m.r*.7;
    if(!m.entered && m.x>=48+r && m.x<=1232-r && m.y>=116+r && m.y<=678-r)m.entered=true;
    if(m.entered){
      m.x=clamp(m.x,48+r,1232-r);m.y=clamp(m.y,116+r,678-r);
    }
    if(d<=m.r+16){
      if(p.dash>0&&m.lastDash!==p){
        m.lastDash=p;this.hit(m,p,this.damage*2,true);
      }else this.hurt(p,m.damage);
      m.knockAngle=a+Math.PI;m.knock=boss?100:222;
    }else m.lastDash=null;
  }
  projectile(s,dt){
    if(s.bad&&s.style)steer(this,s,dt);
    if(s.bad&&s.heavy&&clipBolt(this,s,dt))return;
    s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;
    if(s.x<0||s.x>1280||s.y<62||s.y>720){s.life=0;return;}
    if(s.bad){
      for(const p of this.players){
        if(p.hp>0&&!p.fall&&dist(s,p)<(s.heavy?24:20)){
          if(p.shield>0&&p.role===1&&p.skill>=2){
            this.assistShot(p,p,1.25);this.ring(p.x,p.y,'#93dcff',47,.22);
          }
          if(!protectedNow(this,p)&&!p.safe){
            if(s.style==='slow'){p.slow=1.05;if(this.map===1)this.sound('crystal');}
            if(s.style==='curse')p.cooldown=Math.min(this.cool,p.cooldown+1.7);
          }
          this.hurt(p,s.damage);s.life=0;
          this.particles(s.x,s.y,s.color,4,73); break;
        }
      }
    }else{
      for(const m of this.enemies){
        if(m.hp<=0 || m.locked || m.phased>0 || Math.abs(s.x-m.x)>m.r+5 || dist(s,m)>m.r+5) continue;
        if(s.seen?.includes(m.id))continue;
        this.hit(m,s.player,s.damage);
        if(this.stack[6]&&s.main&&Math.random()<.25){
          const other=nearest(m,this.enemies,o=>o!==m&&o.hp>0);
          if(other&&dist(m,other)<300){
            this.arcs.push({x:m.x,y:m.y,u:other.x,v:other.y,t:.23,color:'#99eaff'});
            this.hit(other,s.player,s.damage);
          }
        }
        this.particles(s.x,s.y,s.color,3,64);
        if(s.pierce>0){(s.seen??=[]).push(m.id);s.pierce--;continue;}
        s.life=0;break;
      }
    }
  }
  step(dt,inputs){
    if(this.state!=='play')return;
    this.shake=Math.max(0,this.shake-dt*20);
    for(const p of this.players)p.fall=Math.max(0,p.fall-dt);
    for(const a of this.sparks){a.x+=a.vx*dt;a.y+=a.vy*dt;a.vy+=190*dt;a.t-=dt;}
    for(const a of this.texts){a.y-=dt*44;a.t-=dt;}
    for(const a of this.rings)a.t-=dt;
    for(const a of this.arcs)a.t-=dt;
    for(const a of this.drops)a.t-=dt;
    for(const k of ['rings','texts','sparks','drops','arcs'])this[k]=this[k].filter(a=>a.t>0);
    // Keep the decisive fall on screen before switching to the result panel.
    if(this.ending){
      if(this.players.some(p=>!p.hp&&p.fall>.22))return;
      this.ending=false;this.state='over';return;
    }
    if(this.phase==='clear'){
      this.rest=Math.max(0,this.rest-dt);
      if(this.rest===0){
        if(this.contest&&this.final){this.completed=true;finishContest(this);}
        else if(this.race)this.beginWave();else this.state='upgrade';
      }
      return;
    }
    this.time+=dt;this.elapsed+=dt;this.spawn(dt);floorStep(this,dt);
    supportDefense(this,inputs,dt);
    if(this.phase!=='warning'){this.environment(dt);fieldTick(this,dt);}
    for(const p of this.players){
      if(!p.hp)continue;
      p.survived=this.time;
      if(p.fall>0)continue;
      this.move(p,p.cpu?this.computer(p,dt):inputs[p.id]||{x:0,y:0},dt);
    }
    if(this.rest>0)return;
    claimPads(this,activePads(this));
    domainTick(this,dt);
    quakeTick(this,dt);
    for(let i=0;i<this.enemies.length;i++){
      const m=this.enemies[i];if(m.hp<=0)continue;
      this.mob(m,dt);
      if(m.locked)continue;
      for(let j=0;j<i;j++){
        const o=this.enemies[j], space=(o.r+m.r)*.9,dx=m.x-o.x,dy=m.y-o.y;
        if(o.locked||o.hp<=0||Math.abs(dx)>space||Math.abs(dy)>space) continue;
        const d=Math.sqrt(dx*dx+dy*dy);
        if(d<space&&d>.001){
          const f=(space-d)*.33/d;
          m.x+=dx*f;o.x-=dx*f;m.y+=dy*f;o.y-=dy*f;
        }
      }
    }
    for(const m of this.enemies)groundMob(this,m);
    for(const b of this.shots)if(b.life>0)this.projectile(b,dt);
    this.shots=this.shots.filter(b=>b.life>0);
    this.enemies=this.enemies.filter(m=>m.hp>0);
    const alive=this.living();
    if(this.contest&&!alive.length)finishContest(this);
    else if(alive.length<=(this.race&&!this.contest?1:0)){
      this.state='over';this.winner=alive[0]||null;
      this.sound(this.winner&&!this.winner.cpu?'win':'over');
    }else if(this.phase==='pack'&&!this.enemies.length&&!this.left)this.nextPhase();
    else if(this.phase==='boss'&&!this.enemies.some(m=>m.kind==='boss'))this.waveCleared();
    if(this.state==='over'&&this.players.some(p=>!p.hp&&p.fall>.22)){
      this.ending=true;this.state='play';
    }
  }
}

// Combat definitions are shared by the standalone client and the authoritative host.
const beastKinds=['drone','dart','tank','orb'];
const traits=[
 ['雙軌掃射','兩道平行光彈，往外側移動。'],
 ['蜂刺突襲','沿紅線加速突進，向側面閃避。'],
 ['鐵甲硬化','亮起藍盾時減傷，等護甲退去再出招。'],
 ['三叉火網','一次射出三發，穿過光彈間隙。'],
 ['狼群號令','嚎叫讓周圍同伴加速，別讓狼群靠近。'],
 ['凍翼雙刃','兩道冰刃會減速，提前移出夾角。'],
 ['極寒棘圈','在自己周圍結冰，離開藍色範圍。'],
 ['六角冰晶','向六方散射寒晶，命中會減速。'],
 ['餘燼自爆','被擊破後留下火種，離開爆炸圈。'],
 ['焰尾火徑','衝刺時沿途點火，繞過火痕。'],
 ['熔岩墜擊','在腳下召喚隕石，走出橘色圓圈。'],
 ['旋焰燈輪','放出四枚彎曲火球，保持距離。'],
 ['星位轉移','瞬移到側翼，留意紫色傳送環。'],
 ['交叉攔截','左右兩束光彈朝你交會，別停在原地。'],
 ['雙核十字','交替發出十字與斜向彈幕。'],
 ['衛星光環','八發光彈交錯偏轉，從外側穿過。'],
 ['分裂黏液','死亡時濺出四團黏液，避免貼身。'],
 ['折返斬','來回突進兩次，躲開原來的路線。'],
 ['毒網纏足','腳下張開減速蛛網，提早脫離。'],
 ['再生孢子','治療周圍受傷的怪物，優先擊破。'],
 ['擺尾撲咬','蛇行加速撲近，拉開距離。'],
 ['迴旋飛刃','光刃飛出後折返，小心身後。'],
 ['珊瑚壁壘','替附近同伴套上減傷護甲。'],
 ['連鎖放電','鎖定兩個位置放電，離開光圈。'],
 ['藤蔓牽引','拉近附近玩家，向外移動脫身。'],
 ['追蹤蜂針','蜂針短暫追蹤，急轉彎甩開。'],
 ['樹皮再生','定期回復自身生命，集中火力。'],
 ['三色毒霧','連續三片毒霧，往垂直方向離開。'],
 ['沙縛詛咒','命中後延長衝刺冷卻，避開黃光。'],
 ['鏡面反彈','彈丸遇牆反射一次，留意牆角。'],
 ['石像封印','石盾擋下前兩次命中，先打碎盾。'],
 ['黃沙十字','預告後十字爆裂，往斜角躲開。'],
 ['風壓吹離','陣風將附近玩家推開，遠離牆角。'],
 ['落雷俯衝','衝向目標後召雷，別留在原地。'],
 ['奔雷雙角','突進結束後朝兩側放電。'],
 ['雙旋風暴','兩串旋風向左右彎曲，留意弧線。'],
 ['暗影虛化','短暫化影免傷，現形後再攻擊。'],
 ['裂空羽刃','三枚羽刃先散開再折返。'],
 ['獄火護甲','護甲消退時炸開火環，先拉遠。'],
 ['虛空收束','光彈由外向內合攏，提早離開中心。']
];
const signatures=[
 ['赤瞳輪迴','兩圈彈幕交錯，移動到下一個空隙。'],
 ['冰羽扇','朝目標扇形散射，往兩側脫離。'],
 ['熔岩雙速','快慢火球交替，躲過快球後別停下。'],
 ['星軌螺旋','彈幕逐次旋轉，順著缺口繞行。'],
 ['深淵凝視','外側孢子飛得較快，避開扇形邊緣。'],
 ['潮汐波','彈幕左右擺動，三種速度交替。'],
 ['雙生毒蕊','朝前後兩側散射，移到側面。'],
 ['流沙星盤','快慢光彈旋轉交錯，遠離中心。'],
 ['雷翼連環','高速光環每三輪重置角度。'],
 ['日蝕龍息','三重速度的旋轉彈幕，別緊貼龍皇。'],
 ['冥海逆流','順逆兩股浪潮交錯，留意背後。'],
 ['星核聚爆','寬扇與環形交替，及早切換位置。']
];
const bossIndex=b=>b.final?9+(b.chapter-1)%3:b.map>9?b.map+2:b.map;
const threatened=b=>b.quake&&b.quake.t>0;
const coverAt=(p,q)=>q.covers.find(c=>(c.occupant==null||c.occupant===p.id)&&dist(p,c)<=c.r);
const guarded=(p,q)=>p.shield>0||!!coverAt(p,q);
const jumpDuration=1.06;
function beginLeap(b,m){
  const t=m.chain?1.25:b.final?1.8:1.95;
  const turn=(b.wave+m.jumps)%2, x=640,y=398;
  const covers=[];
  // The cyan pads lie on the far side of physical columns relative to the epicentre.
  for(const side of [-1,1]){
    for(const row of [-1,0,1]){
      const dx=side*(row?190+turn*42:425),dy=row?(178+turn*11)*row:(turn?36*side:-25*side);
      const l=Math.hypot(dx,dy);
      covers.push({x:x+dx,y:y+dy,ox:x+dx*(1-108/l),oy:y+dy*(1-108/l),r:b.final?24:27,occupant:null});
    }
  }
  b.domain=null;mend(b,1.1);b.escapeField=null;
  b.quake={x,y,fromX:m.x,fromY:m.y,t,total:t,covers,damage:Math.min(65,32+Math.floor(b.wave*1.4)+(b.final?9:0)),id:m.id};
  m.pendingLeap=false;m.jumps++;m.locked=true;m.freeze=0;m.knock=0;
  b.shots=b.shots.filter(s=>!s.bad);b.zones=[];b.fields=[];b.zoneWait=t+2.6;
  for(const p of b.players){cancelPush(p);p.slow=p.ice=p.frost=0;p.think=0;}
  b.sound('alarm');b.ring(m.x,m.y,'#ff8754',110,.42);
}
function walls(p,q){
  for(const c of q.covers){
    const dx=p.x-c.ox,dy=p.y-c.oy,d=Math.hypot(dx,dy);
    if(d<42){
      const a=d?Math.atan2(dy,dx):Math.atan2(c.y-c.oy,c.x-c.ox);
      p.x=c.ox+42*Math.cos(a);p.y=c.oy+42*Math.sin(a);
    }
  }
}
function escapeAI(b,p){
  const q=b.quake;
  const ult=p.role===1&&p.charge>=100&&q.t<2.1&&p.shield<=q.t;
  if(coverAt(p,q)||p.shield>q.t)return {x:0,y:0,ult};
  const goal=p.cpu?safeGoal(b,p,q):undefined;
  const target=routeToPad(b,p,goal);
  const d=Math.max(.1,dist(target,p));
  return {x:(target.x-p.x)/d,y:(target.y-p.y)/d,ult};
}
function quakeTick(b,dt){
  const q=b.quake;
  if(!q)return;
  const m=b.enemies.find(e=>e.id===q.id);
  if(!m){b.quake=null;return;}
  const last=q.t;q.t-=dt;
  if(last>jumpDuration&&q.t<=jumpDuration)b.sound('launch');
  if(last>0&&q.t<=0){
    claimPads(b,q);
    m.x=q.x;m.y=q.y;m.locked=false;m.knock=0;m.stun=.83;m.fire=.55;
    m.leap=b.final?(m.rage?3.25:4.6):m.rage?5:6.4;
    if(m.chain){
      m.chain--;m.stun=.29;m.fire=.34;
      if(m.chain)m.leap=b.final?2.35:2.55;
      else m.fury=0;
    }
    for(const p of b.living()){
      if(guarded(p,q)){
        p.safe=Math.max(.65,p.safe);
        b.pop(p.x,p.y,p.shield>0?'護盾抵擋':'掩護成功','#77ffcb');
        b.ring(p.x,p.y,'#72ffd7',64,.52);
      }else{
        b.hurt(p,q.damage,true);
        const a=dist(q,p)<1?p.id*TAU/b.players.length:Math.atan2(p.y-q.y,p.x-q.x);
        knockBack(b,p,a,Math.max(162,243-dist(q,p)*.14));
      }
      p.think=0;
    }
    b.sound('slam');b.shake=13;
    b.ring(m.x,m.y,'#fff4bf',767,.76);b.ring(m.x,m.y,'#ff8750',740,1.03);
    b.particles(q.x,q.y,'#ffc062',56,500);
  }
  if(q.t<=-.98)b.quake=null;
}
function traitColor(m){
  if(m.phased>0)return '#c29bff';
  if(m.armor>0||m.plates>0)return '#8fdfff';
  if(m.haste>0||m.rush>0)return '#ffb655';
  return '';
}
function announce(b,m){
  if(!b.shown.has(m.trait)){
    b.shown.add(m.trait);
    b.pop(m.x,m.y+8,traits[m.trait][0],maps[b.map][3]);
  }
}
function skillField(b,x,y,r,style,delay,duration,damage){
  if(b.fields.length>=22)return;
  b.fields.push({x:clamp(x,65,1215),y:clamp(y,139,655),r,style,delay,duration,wind:delay,damage});
}
function fieldTick(b,dt){
  for(const f of b.fields){
    if(f.delay>0){
      f.delay-=dt;
      if(f.delay<=0)b.ring(f.x,f.y,f.style==='chill'?'#68daff':'#ff975d',f.r,.28);
      continue;
    }
    f.duration-=dt;
    for(const p of b.players){
      if(!p.hp||dist(p,f)>f.r||protectedNow(b,p))continue;
      if(f.style==='chill'||f.style==='web')p.slow=Math.max(.55,p.slow);
      if(f.damage>0)b.hurt(p,f.damage);
    }
  }
  b.fields=b.fields.filter(f=>f.duration>0);
}
function hostile(b,o,a,v,style='plain',curve=0,color='#ff697e'){
  if(b.shots.length>=290)return;
  b.shots.push({x:o.x,y:o.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,age:0,curve,style,color,
    bad:true,life:style==='return'?2.8:4.5,damage:6+Math.min(18,Math.ceil(b.wave*.65))});
}
function steer(b,s,dt){
  s.age+=dt;
  if(s.style==='return'&&s.age>=.93&&!s.turned){
    s.turned=true;s.vx*=-1.1;s.vy*=-1.1;
  }
  if(s.style==='bounce'&&!s.turned&&(s.x<51||s.x>1229||s.y<120||s.y>675)){
    if(s.x<51||s.x>1229)s.vx*=-1;
    if(s.y<120||s.y>675)s.vy*=-1;
    s.turned=true;b.ring(s.x,s.y,s.color,20,.18);
  }
  if(s.curve||s.style==='home'&&s.age<1.25){
    const v=Math.hypot(s.vx,s.vy),a=Math.atan2(s.vy,s.vx);
    let rot=s.curve*dt;
    if(s.style==='home'){
      const p=nearest(s,b.players,p=>p.hp>0);
      if(p){const diff=Math.atan2(p.y-s.y,p.x-s.x)-a;rot=clamp(Math.atan2(Math.sin(diff),Math.cos(diff)),-dt*1.65,dt*1.65);}
    }
    s.vx=v*Math.cos(a+rot);s.vy=v*Math.sin(a+rot);
  }
}
function creatureDeath(b,m){
  if(threatened(b))return;
  if(m.trait===8){announce(b,m);skillField(b,m.x,m.y,65,'fire',.88,.25,14);}
  if(m.trait===16){
    announce(b,m);for(let j=0;j<4;j++)hostile(b,m,m.phase+j*Math.PI/2,151,'slow',0,'#a4ff67');
  }
}
function creatureTick(b,m,p,dt){
  const id=m.trait;
  for(const k of ['haste','armor','phased','wobble'])m[k]=Math.max(0,m[k]-dt);
  if(m.rush>0){
    m.rush-=dt;
    m.x=clamp(m.x+Math.cos(m.line)*m.v*dt,66,1214);
    m.y=clamp(m.y+Math.sin(m.line)*m.v*dt,135,660);
    if((id===9||id===49)&&m.trail<=0){skillField(b,m.x,m.y,32,'fire',.38,1.45,8);m.trail=.11;}
    m.trail-=dt;
    if(m.rush<=0){
      if(id===17&&!m.returning){m.line+=Math.PI;m.rush=.39;m.returning=true;}
      if(id===33)skillField(b,m.x,m.y,70,'spark',.65,.23,14);
      if(id===41)for(const s of [-1,1])hostile(b,m,m.line+s*1.57,221,'return',0,'#ffe586');
      if(id===45)skillField(b,m.x,m.y,84,'chill',.5,1.5,9);
      if(id===34)for(const s of [-1,1])hostile(b,m,m.line+s*1.57,212,'plain',0,'#faff80');
      
    }
    for(const q of b.living())if(dist(q,m)<m.r+15)b.hurt(q,m.damage);
    return true;
  }
  if(!m.entered||id===8||id===16||id===30)return false;
  if(m.blast>0){
    m.blast-=dt;
    if(m.blast<=0)skillField(b,m.x,m.y,105,'fire',.72,.27,16);
  }
  m.cast-=dt;
  if(m.cast>0)return false;
  if(m.wind<=0){
    m.wind=.38;m.line=Math.atan2(p.y-m.y,p.x-m.x);
    m.charging=[1,9,17,33,34,41,45,49].includes(id);
    if(m.charging)m.wind=.55;
    b.ring(m.x,m.y,m.color,m.r+17,m.wind);
    return true;
  }
  m.wind-=dt;
  if(m.wind>0)return true;
  m.charging=false;
  m.cast=2.9+rand(0,1.4);
  const a=m.line,x=m.x,y=m.y,d=dist(p,m),u=Math.cos(a),v=Math.sin(a);
  const tint=maps[b.map][3],friends=b.enemies.filter(o=>o.kind!=='boss'&&o.hp>0&&dist(m,o)<205);
  const shot=(angle,speed=178,style='plain',curve=0,o=m)=>hostile(b,o,angle,speed,style,curve,tint);
  const circleShots=(n,speed,type,turn=0,offset=0)=>{
    for(let j=0;j<n;j++)shot(a+offset+j*TAU/n,speed,type,turn);
  };
  const charge=(speed,t)=>{m.v=speed;m.rush=t;m.returning=false;m.trail=0;};
  const field=(at,r,style,delay,t,harm)=>skillField(b,at.x,at.y,r,style,delay,t,harm);
  const heal=(ally,n)=>{ally.hp=Math.min(ally.maxHp,ally.hp+n);b.ring(ally.x,ally.y,'#73ffae',36);};
  const buff=(key,duration)=>{
    for(const ally of friends){
      ally[key]=Math.max(ally[key],duration);
      if(m!==ally)b.arcs.push({x,y,u:ally.x,v:ally.y,t:.22,color:'#76dfec'});
    }
  };
  const wind=push=>{
    b.ring(x,y,'#9effff',264,.5);
    for(const q of b.living()){
      const l=dist(q,m);if(l>265||l<1||protectedNow(b,q)||q.dash>0)continue;
      q.x=clamp(q.x+push*(q.x-x)/l,66,1214);q.y=clamp(q.y+push*(q.y-y)/l,137,658);settlePlayer(b,q);
    }
  };
  announce(b,m);
  switch(id){
    case 0:for(const s of [-1,1])shot(a,194,'plain',0,{x:x-15*v*s,y:y+15*u*s});break;
    case 1:charge(510,.45);break;
    case 2:m.armor=1.65;break;
    case 3:for(let i=-1;i<=1;i++)shot(a+i*.32);break;
    case 4:buff('haste',1.65);break;
    case 5:for(const s of [-1,1])shot(a+s*.16,202,'slow');break;
    case 6:field(m,122,'chill',.63,2.15,0);break;
    case 7:circleShots(6,150,'slow');break;
    case 9:charge(396,.6);break;
    case 10:field(p,80,'fire',1.08,.36,19);break;
    case 11:circleShots(4,175,'curve',.72);break;
    case 12:{
      const s=y>397?1:-1;
      b.ring(x,y,tint,49);m.x=clamp(p.x-100*u,75,1205);m.y=clamp(p.y+156*s,147,650);
      if(dist(m,p)<115)m.x=clamp(p.x+(p.x<640?160:-160),75,1205);
      b.ring(m.x,m.y,tint,54);break;
    }
    case 13:for(const s of [-1,1])shot(a-Math.atan2(52*s,d),236,'plain',0,{x:x-52*v*s,y:y+52*u*s});break;
    case 14:circleShots(4,186,'plain',0,.785*(m.volley++%2));m.cast=1.25;break;
    case 15:for(let i=0;i<8;i++)shot(a+i*Math.PI/4,149,'curve',i%2?.44:-.44);break;
    case 17:charge(475,.39);break;
    case 18:field(p,78,'web',.72,2.3,0);break;
    case 19:for(const ally of friends)heal(ally,16+b.wave);break;
    case 20:m.haste=1.45;m.wobble=1.45;break;
    case 21:shot(a,271,'return');break;
    case 22:buff('armor',1.9);break;
    case 23:{
      field(p,64,'spark',.93,.24,13);
      const p2=nearest(m,b.players,q=>q.hp>0&&q!==p);
      field(p2||{x:p.x-114*v,y:p.y+114*u},64,'spark',1.16,.24,13);break;
    }
    case 24:wind(-72);break;
    case 25:shot(a,185,'home');break;
    case 26:heal(m,m.maxHp*.23);m.cast=2.05;break;
    case 27:for(let j=-1;j<=1;j++)field({x:p.x-j*88*v,y:p.y+j*88*u},53,'spore',1.02+j*.14,1.7,8);break;
    case 28:shot(a,205,'curse');break;
    case 29:shot(a,250,'bounce');break;
    case 31:for(let i=-2;i<=2;i++){
      field({x:p.x+66*i,y:p.y},42,'dust',1.14,.3,13);
      if(i)field({x:p.x,y:p.y+66*i},42,'dust',1.14,.3,13);
    }break;
    case 32:wind(82);break;
    case 33:charge(555,.39);break;
    case 34:charge(430,.52);break;
    case 35:for(const s of [-1,1])for(let i=0;i<3;i++)shot(a+s*(.3+i*.22),164+i*10,'curve',-.61*s);break;
    case 36:m.phased=.77;break;
    case 37:for(const s of [-1,0,1])shot(a+.35*s,251,'return');break;
    case 38:m.armor=m.blast=1.52;break;
    case 40:for(const s of [-1,0,1])shot(a+s*.32,157,'return',s*.4);break;
    case 41:charge(505,.51);break;
    case 42:field(p,93,'spark',1.12,.4,17);field(m,72,'spark',1.31,.34,15);break;
    case 43:for(const k of [-1,1])circleShots(5,149,'curve',k*.75,.31*k);break;
    case 44:for(const s of [-3,-1,1,3])shot(a+s*.15,211,'slow');break;
    case 45:charge(552,.42);break;
    case 46:m.armor=1.4;circleShots(7,196,'bounce');break;
    case 47:for(let i=0;i<5;i++)field({x:p.x+(i?113*Math.cos(i*Math.PI/2):0),y:p.y+(i?113*Math.sin(i*Math.PI/2):0)},41,'chill',.84,.42,11);break;
    case 48:m.phased=.67;for(const k of [-1,1])shot(a+k*.88,124,'home');break;
    case 49:charge(385,.72);break;
    case 50:wind(123);circleShots(6,138,'plain');break;
    case 51:for(const s of [-1,1])shot(a+s*1.57,154,'curve',s*1.12,{x:p.x+s*144,y:p.y-62});break;
    case 39:
      b.ring(p.x,p.y,tint,155,.66);
      for(let i=0;i<8;i++){
        const theta=i*TAU/8;
        shot(theta+Math.PI,135,'plain',0,{x:p.x+175*Math.cos(theta),y:p.y+175*Math.sin(theta)});
      }break;
  }
  return true;
}

// Plating blocks all damage to the core. Each rebuild is smaller than the initial shell.
function raiseGuard(b,m,initial=false){
  const scale=1+.7*(b.living().length-1);
  m.guardMax=Math.ceil(Math.max(278*scale,m.maxHp*(b.final?.31:.45))*(initial?1:.7));
  m.guard=m.guardMax;m.exposed=0;m.broken=0;
  m.stun=0;m.freeze=0;
  if(!initial){
    b.ring(m.x,m.y,'#65daff',m.r*2,.63);
    b.sound('guard');
  }
}
function damageGuard(b,m,amount,pulse){
  m.guard=Math.max(0,m.guard-amount*(pulse?2.5:1));
  m.glint=.11;
  if(m.guard>0){
    b.sound('tink');
    if(pulse)b.pop(m.x,m.y-m.r,'破甲 ×2.5','#87f6ff');
    return;
  }
  m.exposed=3.5;m.broken=.68;m.glint=0;m.stun=1.1;
  b.shake=5;b.sound('shatter');
  b.ring(m.x,m.y,'#9feaff',m.r*2.6,.49);
  b.particles(m.x,m.y,'#81f8ff',32,245);
  b.pop(m.x,m.y-m.r*.55,'破防！傷害 +35%','#ffe080');
}

// Solid terrain. Low boss attacks hit the cover, ordinary shots fly above it.
function stageBlocks(map,wave){
  const layout=[
    [240,224,0,0],[182,251,55,1],[300,220,-58,0],[238,254,-85,1],[290,244,32,1],
    [184,223,-76,1],[218,252,75,0],[256,221,-36,1],[293,229,86,0],[243,249,0,1],[206,225,66,1],[263,268,-12,0],[308,242,-80,1]
  ][map];
  const [x,y,offset,flip]=layout,blocks=[];
  function pair(cx,cy,w,h,skin){
    blocks.push({x:cx,y:cy,w,h,skin},{x:1280-cx,y:796-cy,w,h,skin});
  }
  pair(x,y,34,27,flip);
  pair(1280-(flip?440-x:x),y,flip?27:34,flip?34:27,1-flip);
  pair(640+offset,209,offset?29:47,25,flip);
  if(wave>=3)pair(427,396,26,26,1-flip);
  if(wave>=7)pair(142,396,23,29,flip);
  return blocks;
}
function blockContact(o,c,r){
  return Math.abs(o.x-c.x)<c.w+r&&Math.abs(o.y-c.y)<c.h+r;
}
function repelBlock(o,c,r){
  if(!blockContact(o,c,r))return;
  const dx=o.x-c.x,dy=o.y-c.y;
  if(c.w+r-Math.abs(dx)<c.h+r-Math.abs(dy))o.x=c.x+(dx>=0?1:-1)*(c.w+r);
  else o.y=c.y+(dy>=0?1:-1)*(c.h+r);
}
function fitActor(b,o,r=15){
  for(const c of b.blocks)repelBlock(o,c,r);
  o.x=clamp(o.x,66,1214);o.y=clamp(o.y,137,658);
}
function resetFloor(b){
  b.pits=[];b.blocks=stageBlocks(b.map,b.wave);
  b.gaps=[];b.floorClock=3.35;b.floorState='solid';b.floorRound=0;b.escapeField=null;
}
function mend(b,wait){
  b.gaps=[];b.floorClock=wait;b.floorState='solid';
}
function chooseTiles(b){
  const count=4+Math.floor(Math.random()*5);
  const living=b.living();
  if(!living.length)return [];
  const cells=[];
  for(let row=-3;row<=3;row++)for(let col=-7;col<=7;col++){
    const g={x:640+col*72,y:398+row*72};
    if(edgePit(b,g,43)||b.domain?.covers?.some(c=>Math.abs(g.x-c.x)<68&&Math.abs(g.y-c.y)<68))continue;
    if(b.blocks.every(c=>!blockContact(g,c,47)))cells.push(g);
  }
  const selected=[];
  function take(anchor){
    const next=nearest(anchor,cells,g=>selected.every(h=>dist(g,h)>104));
    if(next)selected.push(next);
  }
  for(let i=0;i<Math.min(living.length,1+Math.floor(b.wave/3));i++)take(living[(b.floorRound+i)%living.length]);
  // Scatter the remainder across quadrants so a single hole can always be dashed over.
  for(let j=0;j<count*2&&selected.length<count;j++){
    const q=(b.floorRound+j)%4;
    take({x:rand(128,575)+(q%2)*575,y:rand(176,362)+Math.floor(q/2)*214});
  }
  while(selected.length<count){
    const candidates=cells.filter(g=>selected.every(h=>dist(g,h)>104));
    if(!candidates.length)break;
    selected.push(candidates[Math.floor(rand(0,candidates.length))]);
  }
  b.floorRound++;return selected;
}
function gapAt(b,o,edge=0){
  return edgePit(b,o,edge)||b.floorState==='open'&&b.gaps.find(g=>Math.abs(o.x-g.x)<36+edge&&Math.abs(o.y-g.y)<36+edge);
}
function safeLand(b,o,g){
  const targets=[];
  for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
    const spot={x:g.x+x*58,y:g.y+y*58};
    fitActor(b,spot);
    if(!gapAt(b,spot,13)&&(!threatened(b)||b.quake.covers.every(c=>Math.hypot(spot.x-c.ox,spot.y-c.oy)>42)))targets.push(spot);
  }
  const safe=nearest(o,targets);
  if(safe){o.x=safe.x;o.y=safe.y;return;}
  // Fallback for future maps with more closely spaced obstacles.
  for(let y=150;y<655;y+=22)for(let x=80;x<1210;x+=22){
    const s={x,y};if(!gapAt(b,s,13)&&b.blocks.every(c=>!blockContact(s,c,15)))targets.push(s);
  }
  Object.assign(o,nearest(o,targets));
}
function settlePlayer(b,p){
  fitActor(b,p);
  if(threatened(b)){walls(p,b.quake);fitActor(b,p);}
  const g=gapAt(b,p);
  if(!g||p.dash>0||p.fall>0)return;
  cancelPush(p);p.fallX=g.x;p.fallY=g.y;safeLand(b,p,g);
  if(!p.hp)return;
  p.think=0;p.stumble=0;p.fall=.61;p.moving=false;
  const damage=Math.min(32,16+Math.floor(b.wave*.9));
  b.ring(g.x,g.y,'#ffa056',57,.35);b.particles(g.x,g.y,'#ff985f',13);
  if(!p.fallLock&&!p.shield){b.sound('sink');b.hurt(p,damage,false,'墜落 ');p.fallLock=1.25;}
  p.safe=Math.max(p.safe,.9);
}
function floorStep(b,dt){
  if(threatened(b)||b.phase==='warning')return;
  b.floorClock-=dt;
  if(b.floorClock>0)return;
  if(b.floorState==='solid'){
    b.gaps=chooseTiles(b);
    b.floorState='warn';b.floorClock=b.warningLength=Math.max(1.35,2.04-b.wave*.04);
    b.sound('crack');
  }else if(b.floorState==='warn'){
    b.floorState='open';b.floorClock=b.openLength=Math.min(5,3.45+.12*b.wave);
    b.sound('sink');b.shake=Math.max(b.shake,3);
    for(const g of b.gaps)b.particles(g.x,g.y,'#ff995a',10,98);
    for(const obj of [...b.drops,...b.turrets,...b.players.filter(p=>!p.hp)]){
      const g=gapAt(b,obj,6);if(g)safeLand(b,obj,g);
    }
  }else mend(b,Math.max(1.25,2.65-b.wave*.13));
}
function safeDrop(b,o){
  fitActor(b,o);
  const g=gapAt(b,o,6);
  if(g)safeLand(b,o,g);
  return o;
}
function groundMob(b,m){
  if(!m.entered||m.kind!=='drone'&&m.kind!=='tank')return;
  const r=Math.ceil(m.r*.68);
  for(const c of b.blocks)repelBlock(m,c,r);
  if(b.floorState==='open')for(const g of b.gaps)repelBlock(m,{...g,w:36,h:36},r*.46);
}
// Follow a wall tangent if the intended heading runs into a box. Preserve input magnitude.
function steerAround(b,p,u,ground=false){
  const speed=Math.hypot(u.x,u.y);
  if(speed<.01)return u;
  const vx=u.x/speed,vy=u.y/speed;
  let near=104,obstacle;
  function check(c,w,h){
    const dx=c.x-p.x,dy=c.y-p.y;
    const d=dx*vx+dy*vy;
    if(d<=0||d>=near)return;
    const off=Math.abs(dx*vy-dy*vx);
    if(off>=Math.abs(vy)*w+Math.abs(vx)*h)return;
    obstacle=c;near=d;
  }
  for(const c of b.blocks)check(c,c.w+19,c.h+19);
  for(const g of b.pits)check(g,54,54);
  if(b.floorState==='open'||!ground&&b.floorState==='warn')
    for(const g of b.gaps)check(g,52,52);
  if(!obstacle)return u;
  const x=obstacle.x-p.x,y=obstacle.y-p.y;
  const side=x*vy-y*vx>=0?1:-1,angle=Math.atan2(y,x)+side*1.28;
  return {...u,x:Math.cos(angle)*speed,y:Math.sin(angle)*speed};
}
// Shared distance field to the six shelter pads. Rebuilt once for each new slam,
// kept out of the network snapshots. Each cell points to a reachable next step.
function shelterField(b,goal){
  const nodes=[],queue=[],nx=52,ny=24;
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const n={x:78+i*22,y:145+j*22,i,j,cost:Infinity};
    n.free=!edgePit(b,n,5)&&!b.blocks.some(c=>blockContact(n,c,18))&&b.quake.covers.every(c=>Math.hypot(n.x-c.ox,n.y-c.oy)>46);
    if(n.free&&(goal?[goal]:b.quake.covers).some(c=>dist(n,c)<c.r-6)){n.cost=0;queue.push(n);}
    nodes.push(n);
  }
  for(let k=0;k<queue.length;k++){
    const n=queue[k];
    for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){
      const i=n.i+di,j=n.j+dj;
      if(i<0||i>=nx||j<0||j>=ny||!di&&!dj)continue;
      const t=nodes[j*nx+i],cost=n.cost+(di&&dj?1.414:1);
      if(!t.free||t.cost<=cost+.001)continue;
      if(di&&dj&&(!nodes[j*nx+n.i].free||!nodes[n.j*nx+i].free))continue;
      t.cost=cost;t.next=n;queue.push(t);
    }
  }
  return {nodes,nx,ny};
}
function clearSegment(b,p,n){
  const dx=n.x-p.x,dy=n.y-p.y;
  for(const c of b.blocks){
    const left=c.x-c.w-14.99,right=c.x+c.w+14.99,top=c.y-c.h-14.99,bottom=c.y+c.h+14.99;
    if(Math.max(p.x,n.x)<left||Math.min(p.x,n.x)>right||Math.max(p.y,n.y)<top||Math.min(p.y,n.y)>bottom)continue;
    if(!dx||!dy)return false;
    const x1=(left-p.x)/dx,x2=(right-p.x)/dx,y1=(top-p.y)/dy,y2=(bottom-p.y)/dy;
    if(Math.max(0,Math.min(x1,x2),Math.min(y1,y2))<=Math.min(1,Math.max(x1,x2),Math.max(y1,y2)))return false;
  }
  for(const g of b.pits){
    const t=clamp(((g.x-p.x)*dx+(g.y-p.y)*dy)/(dx*dx+dy*dy||1),0,1);
    if(Math.abs(p.x+t*dx-g.x)<37&&Math.abs(p.y+t*dy-g.y)<37)return false;
  }
  for(const c of b.quake.covers){
    const t=clamp(((c.ox-p.x)*dx+(c.oy-p.y)*dy)/(dx*dx+dy*dy||1),0,1);
    if((p.x+t*dx-c.ox)**2+(p.y+t*dy-c.oy)**2<41.99**2)return false;
  }
  return true;
}
function routeToPad(b,p,goal){
  const key=b.quake.covers.indexOf(goal);
  b.escapeField??={};
  const {nodes,nx,ny}=b.escapeField[key]??=shelterField(b,goal);
  const col=Math.round((p.x-78)/22),row=Math.round((p.y-145)/22);
  let best,score=Infinity;
  for(let j=Math.max(0,row-2);j<=Math.min(ny-1,row+2);j++)
    for(let i=Math.max(0,col-2);i<=Math.min(nx-1,col+2);i++){
      const n=nodes[j*nx+i];if(!Number.isFinite(n.cost))continue;
      const cost=n.cost*22+dist(n,p);
      if(cost>=score)continue;
      if(!clearSegment(b,p,n))continue;
      score=cost;best=n;
    }
  if(!best)best=nearest(p,nodes,n=>Number.isFinite(n.cost)&&clearSegment(b,p,n))||nearest(p,nodes,n=>Number.isFinite(n.cost));
  if(!best)return goal||nearest(p,b.quake.covers);
  return best.next&&dist(best,p)<9?best.next:best;
}

// Every pilot earns their own role's upgrades in addition to the shared team pick.
const milestones=[1,3,6];
const roleSkills=[
 [['穿甲連射','每 4 輪有一輪增傷 80%，多穿透一個目標。'],
  ['疾速裝填','衝刺後獲得 2.4 秒速射。'],
  ['七星彈幕','流星彈幕升為七道光束，持續 8 秒。']],
 [['合金外殼','受到的傷害降低 20%，包含地震與墜落。'],
  ['鏡面力場','護盾擋下敵方光彈時，向最近的敵人反射光束。'],
  ['移動堡壘','守護力場延長至 7 秒，可抵擋地震。']],
 [['生命共鳴','每 10 秒替生命比例最低的隊員回復 3 點。'],
  ['急救衝刺','衝刺時為附近隊員與自己補 3 點，冷卻 8 秒。'],
  ['生命曙光','生命脈衝強化，存活隊員回復 16 點。']],
 [['雙聯哨兵','哨兵每次從左右兩側同時射出兩道光束。'],
  ['常駐僚機','本局獲得一架常駐護衛機，哨兵多留 3 秒。'],
  ['蜂群風暴','大招改為召喚 6 架護衛機，持續 12 秒。']],
 [['冰霜衝刺','衝刺時凍結附近小怪 1.5 秒。'],
  ['碎冰增幅','對被減速或冰凍的敵人多造成 30% 傷害。'],
  ['永凍領域','絕對零度延長至 6 秒，施放傷害加倍。']]
];
const skillLevel=cleared=>milestones.filter(w=>cleared>=w).length;
const squadOf=(b,p)=>b.race?[p]:b.players;
const droneCount=(b,p)=>b.stack[7]+(p.role===3?Number(p.skill>=2)+(p.active>0?(p.skill>=3?6:4):0):0);
function repairPulse(b,p,q,points){
  if(p.role!==2||!p.hp||!q.hp||q.hp>=q.max||b.state!=='play'||b.phase==='clear'||(b.race&&p!==q))return;
  const healed=Math.min(points,q.max-q.hp);
  q.hp+=healed;
  b.pop(q.x,q.y,'+'+healed,'#76ffbd');
  b.ring(q.x,q.y,'#5cffa7',45,.45);
  if(q!==p)b.arcs.push({x:p.x,y:p.y,u:q.x,v:q.y,t:.34,color:'#59ffc8'});
}
function medicPulse(b,p,dt){
  p.pulseWait-=dt;
  if(p.pulseWait>0)return;
  const q=squadOf(b,p).filter(v=>v.hp>0&&v.hp<v.max).sort((a,c)=>a.hp/a.max-c.hp/c.max)[0];
  if(q){repairPulse(b,p,q,3);p.pulseWait=10;}
}
function dashSkill(b,p){
  if(!p.skill)return;
  if(p.role===0&&p.skill>=2)p.rapid=Math.max(p.rapid,2.4);
  if(p.role===2&&p.skill>=2&&!p.aidWait){
    p.aidWait=8;
    b.ring(p.x,p.y,'#55ffbc',182,.46);
    for(const q of squadOf(b,p))if(dist(p,q)<=182)repairPulse(b,p,q,3);
  }
  if(p.role===4){
    b.ring(p.x,p.y,'#9cefff',b.radius+32,.5);
    for(const m of b.enemies){
      if(m.hp>0&&m.kind!=='boss'&&dist(m,p)<b.radius+m.r+32){
        m.freeze=Math.max(1.5,m.freeze);b.sound('crystal');
      }
    }
  }
}

// Boss arena actions. The host owns every centre, timer, contact and displacement.
const domains=[
 ['亡魂追獵','紅骷髏會追人，迎面衝刺擊碎它們。','#ff7167'],
 ['霜牢冰帶','連續站在冰帶上會結凍，橫向脫離。','#78edff'],
 ['熔岩足印','腳下留下熔岩，持續移動別走回頭路。','#ff9c42'],
 ['軌道切割','光牆橫掃全場，從移動缺口穿過。','#cc98ff'],
 ['盲域凝視','黑暗中眼球從邊緣射擊，別原地停留。','#b3ff71'],
 ['雙渦逆潮','渦心會吸人，朝外側衝刺脫身。','#53fff1'],
 ['荊棘囚籠','藤圈逐漸縮小，從沒有尖刺的缺口離開。','#b2fa66'],
 ['黃沙颶風','風沙遮眼，避開沙堆，進綠圈躲颶風。','#ffcc64'],
 ['無影落雷','落雷沒有範圍提示，聽到雷聲立即移動。','#a5cfff'],
 ['日蝕龍焰','龍焰會旋轉，躲在路障背後避開光束。','#ff6696'],
 ['滅頂巨浪','躲進路障背浪側的小藍圈，每圈限一人。','#63fbff'],
 ['星核坍縮','引力拉向中心，衝刺穿過收縮的光環。','#fce784']
];
const turnDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const inDune=(p,d)=>((p.x-d.x)/d.rx)**2+((p.y-d.y)/d.ry)**2<1;
const onIce=(p,r)=>r.bands.some(x=>Math.abs(p.x-x)<57);
function tideCover(b,p,r){return !!coverAt(p,r);}
function castDomain(b,m){
  const k=bossIndex(b),living=b.living();
  if(!living.length)return;
  const anchor=living[m.jumps%living.length];
  const r=b.domain={k,age:0,dir:m.jumps%2?-1:1,x:m.x,y:m.y,n:0,next:.35,items:[],dunes:[],struck:[]};
  const mirror=r.dir;
  switch(k){
    case 0:
      for(let i=0;i<3;i++){
        const a=m.angle+i*TAU/3;
        r.items.push({x:clamp(m.x+77*Math.cos(a),65,1215),y:clamp(m.y+77*Math.sin(a),135,655),a:i*TAU/3});
      }
      break;
    case 1:
      r.start=clamp(anchor.x,175,1105);r.bands=[];break;
    case 3:case 10:
      r.x=mirror>0?33:1247;r.y=398;if(k===10)r.covers=wavePads(b,mirror);break;
    case 6:
      r.x=clamp(anchor.x,252,1028);r.y=clamp(anchor.y,266,530);
      r.gate=Math.atan2(398-r.y,640-r.x);r.radius=244;break;
    case 7:{
      r.gust=2.05;r.covers=windPads(b);
      const points=[[203,346],[359,536],[451,231],[627,400],[837,560],[924,293],[1111,442]];
      for(let i=0;i<points.length;i++){
        const [x,y]=points[i];
        r.dunes.push({x:mirror>0?x:1280-x,y,rx:i===3?95:83,ry:i===3?46:39});
      }
      for(let i=0;i<2;i++)r.items.push({x:i?1068:212,y:i?577:219,spin:i?1:-1});
      break;
    }
    case 8:r.next=.28;break;
    case 9:r.angle=Math.atan2(anchor.y-m.y,anchor.x-m.x)-.54*mirror;break;
    case 11:r.x=640;r.y=398;r.radius=640;break;
  }
  b.sound(k===7?'sand':k===8?'static':k===4||k===11?'eclipse':'domain');
  b.pop(m.x,m.y-m.r*.4,domains[k][0],domains[k][2]);
}
function shiftHero(b,p,vx,vy,dt){
  if(protectedNow(b,p)||p.dash>0||p.hp<=0)return;
  p.x+=vx*dt;p.y+=vy*dt;settlePlayer(b,p);
}
function domainTick(b,dt){
  if(b.phase!=='boss'||threatened(b))return;
  const m=b.enemies.find(v=>v.kind==='boss'&&v.hp>0);
  if(!m||m.locked)return;
  if(!b.domain){
    if(m.stun>0||m.freeze>0)return;
    castDomain(b,m);
  }
  const r=b.domain;
  if(!r)return;
  const pl=b.living();if(!pl.length)return;
  claimPads(b,activePads(b));
  const k=r.k,t=r.age+=dt,dir=r.dir;
  const hit=(p,value)=>{if(p.hp>0&&!p.dash)b.hurt(p,value+Math.min(12,Math.floor(b.wave/3)));};
  const cycle=wait=>{if(t<r.next||m.freeze>0)return false;r.next=t+wait;r.n++;return true;};
  const phase=m.chain?1.45:m.rage?1.12:1;
  if(k>=12)return extraDomain(b,r,m,dt,pl,hit,cycle);
  switch(k){
    case 0:
      for(const s of r.items){
        const q=nearest(s,pl,p=>p.hp>0);if(!q)break;
        const a=Math.atan2(q.y-s.y,q.x-s.x)+Math.sin(t*5+s.a)*.43;
        const v=t<.55?75:phase*197;
        s.x=clamp(s.x+Math.cos(a)*v*dt,55,1225);s.y=clamp(s.y+Math.sin(a)*v*dt,122,671);
        if(dist(q,s)<33&&t>.38){
          if(!q.dash&&!q.shield)hit(q,13);
          else b.sound('break');
          b.particles(s.x,s.y,'#ff8351',9);s.gone=true;
        }
      }
      r.items=r.items.filter(s=>!s.gone);break;
    case 1:
      r.bands=[-1,0,1].map(i=>r.start+dir*88*Math.sin(t*.98)+i*323);
      for(const p of pl){
        if(!p.shield&&!p.dash&&onIce(p,r)){
          p.slow=Math.max(p.slow,.12);p.frost+=dt;
          if(p.frost>=.88&&!p.ice){
            p.ice=.59;p.frost=0;hit(p,10);b.sound('crystal');b.ring(p.x,p.y,'#a3ffff',52);
          }
        }else p.frost=Math.max(0,p.frost-3*dt);
      }break;
    case 2:
      if(cycle(.79/phase))for(const p of pl)r.items.push({x:p.x,y:p.y,start:t});
      r.items=r.items.filter(g=>t-g.start<2.52);
      for(const g of r.items)if(t-g.start>.51)for(const p of pl)if(dist(p,g)<47)hit(p,12);
      break;
    case 3:{
      const progress=Math.max(0,t-.27)*.318;
      const u=1-Math.abs(progress%2-1);
      r.x=dir===1?42+1196*u:1238-1196*u;r.y=399+151*Math.sin(t*1.64);
      for(const p of pl)if(t>.36&&Math.abs(p.x-r.x)<23&&Math.abs(p.y-r.y)>69)hit(p,17);
      break;
    }
    case 4:
      if(cycle(.63/phase)){
        const p=pl[(r.n-1)%pl.length],i=r.n%4;
        const o={x:i<2?(i?64:1216):clamp(p.x+Math.sin(r.n)*148,88,1192),y:i<2?clamp(p.y+Math.cos(r.n)*145,154,638):i===2?132:660};
        const a=Math.atan2(p.y-o.y,p.x-o.x);
        r.items=[{...o,start:t}];
        for(const offset of [-.23,0,.23])hostile(b,o,a+offset,268,'plain',0,'#c3ff68');
      }break;
    case 5:
      r.items=[-1,1].map(sign=>({x:640+sign*(192+88*Math.cos(t*1.65)),y:398+sign*138*Math.sin(t*1.95),sign}));
      for(const p of pl){
        const s=nearest(p,r.items),d=Math.max(1,dist(p,s));if(d>234)continue;
        const a=Math.atan2(s.y-p.y,s.x-p.x)+s.sign*.45;
        if(t>.37)shiftHero(b,p,Math.cos(a)*(178-d*.44),Math.sin(a)*(178-d*.44),dt);
        if(t>.57&&d<49)hit(p,14);
      }break;
    case 6:
      r.radius=Math.max(16,244-78*Math.max(0,t-.36));
      r.gate+=dir*.52*dt;
      for(const p of pl)if(t>.45&&Math.abs(dist(r,p)-r.radius)<20&&Math.abs(turnDelta(Math.atan2(p.y-r.y,p.x-r.x),r.gate))>.54){
        hit(p,16);if(!p.shield&&!p.dash)p.slow=.38;
      }break;
    case 7:
      for(const s of r.items){
        const q=nearest(s,pl);
        const a=Math.atan2(q.y-s.y,q.x-s.x)+s.spin*(.36+.62*Math.sin(t*2.8));
        const v=phase*(t<.45?89:186);
        s.x=clamp(s.x+Math.cos(a)*v*dt,69,1211);s.y=clamp(s.y+Math.sin(a)*v*dt,161,650);
      }
      const sweep=r.gust>0&&r.gust<=dt;
      r.gust=Math.max(0,r.gust-dt);
      if(sweep){b.sound('sand');b.shake=7;b.ring(640,398,'#ffdf72',711,.51);}
      for(const p of pl){
        if(p.shield||p.hp<=0)continue;
        if(hasStation(b,p)){
          if(sweep){p.safe=Math.max(p.safe,.58);b.pop(p.x,p.y,'避風成功','#94ffd8');}
          continue;
        }
        if(sweep){
          const a=Math.atan2(p.y-398,p.x-640);
          knockBack(b,p,a,202);b.pop(p.x,p.y,'颶風擊退','#ffd291');continue;
        }
        if(p.dash||p.pushTime>0)continue;
        if(r.dunes.some(s=>inDune(p,s)))p.slow=Math.max(p.slow,.24);
        const s=nearest(p,r.items),d=dist(p,s);
        if(t>.46&&d<104){
          const a=Math.atan2(p.y-s.y,p.x-s.x)+s.spin*1.04;
          if(d<49){hit(p,13);knockBack(b,p,a,147);}
          else shiftHero(b,p,Math.cos(a)*136,Math.sin(a)*136,dt);
        }
      }break;
    case 8:
      if(cycle(1.03/phase)){
        b.sound('static');
        for(const p of pl)r.items.push({x:p.x,y:p.y,at:t+.58,fired:false});
      }
      for(const z of r.items)if(!z.fired&&t>=z.at){
        z.fired=true;b.sound('strike');b.particles(z.x,z.y,'#96dfff',11,180);
        for(const p of pl)if(dist(p,z)<60)hit(p,15);
      }
      r.items=r.items.filter(z=>t-z.at<.32);break;
    case 9:
      r.x=m.x;r.y=m.y;r.angle+=dir*dt*(.72+.12*m.tier);
      r.reach=[0,1,2].map(j=>{
        const a=r.angle+TAU*j/3;
        return coverDistance(b,r.x,r.y,Math.cos(a),Math.sin(a),1390,4);
      });
      for(const p of pl){
        const d=dist(r,p),a=Math.atan2(p.y-r.y,p.x-r.x);
        const offset=(a-r.angle)*3;
        const ray=((Math.round((a-r.angle)*3/TAU)%3)+3)%3;
        if(t>.68&&d>m.r&&d<r.reach[ray]&&Math.abs(Math.atan2(Math.sin(offset),Math.cos(offset)))*d/3<21)hit(p,16);
      }break;
    case 10:{
      const u=clamp((t-.56)/2.74,0,1);
      r.x=dir===1?14+1252*u:1266-1252*u;
      for(const p of pl)if(t>.56&&u<1&&Math.abs(p.x-r.x)<46&&!r.struck.includes(p.id)){
        r.struck.push(p.id);
        if(tideCover(b,p,r)){b.pop(p.x,p.y,'掩護成功','#6dffd9');continue;}
        if(!p.shield&&!p.dash){hit(p,24);p.slow=.49;knockBack(b,p,dir>0?0:Math.PI,196);}
      }break;
    }
    case 11:
      r.radius=645-((t*215)%624);
      for(const p of pl){
        const a=Math.atan2(r.y-p.y,r.x-p.x),d=dist(p,r);
        if(d>18)shiftHero(b,p,89*Math.cos(a),89*Math.sin(a),dt);
        if(t>.36&&(Math.abs(d-r.radius)<24||d<49))hit(p,15);
      }break;
  }
}
function domainAI(b,p){
  let x=0,y=0,burst=false;const r=b.domain;
  const out=(s,radius,power)=>{
    const d=Math.max(1,dist(s,p));
    if(d<radius){x+=(p.x-s.x)*power/d;y+=(p.y-s.y)*power/d;}
  };
  if(!r||p.shield)return {x,y,burst};
  if(r.k===7){
    if(coverAt(p,r))return {hold:true};
    const goal=safeGoal(b,p,r);
    if(goal)return {x:clamp((goal.x-p.x)*.055,-3,3),y:clamp((goal.y-p.y)*.055,-3,3),burst:false};
  }
  switch(r.k){
    case 0:case 2:case 5:case 7:
      for(const s of r.items)out(s,[139,0,102,0,0,211,0,146][r.k],1.75);
      if(r.k===7)for(const d of r.dunes)if(inDune(p,d))out(d,100,1.1);
      break;
    case 1:for(const cx of r.bands)if(Math.abs(cx-p.x)<77)x+=cx>p.x?-1.7:1.7;break;
    case 3:if(Math.abs(p.x-r.x)<190){y=clamp((r.y-p.y)*.024,-2.8,2.8);burst=Math.abs(p.x-r.x)<60&&Math.abs(p.y-r.y)>74;}break;
    case 6:if(dist(p,r)<r.radius+12){x=Math.cos(r.gate)*2.3;y=Math.sin(r.gate)*2.3;}break;
    case 8:if(r.items.some(z=>!z.fired)){x=Math.cos(p.aim+1.5)*2;y=Math.sin(p.aim+1.5)*2;}break;
    case 9:{const a=Math.atan2(p.y-r.y,p.x-r.x)+r.dir*1.57;x=Math.cos(a)*1.5;y=Math.sin(a)*1.5;break;}
    case 10:{
      if(!r.struck.includes(p.id)){
        if(tideCover(b,p,r))return {hold:true};
        const spot=safeGoal(b,p,r);if(!spot)break;
        x=clamp((spot.x-p.x)*.3,-2,2);y=clamp((spot.y-p.y)*.3,-2,2);
        burst=Math.abs(r.x-p.x)<82;
      }break;
    }
    case 12:{const a=Math.atan2(p.y-r.y,p.x-r.x)+1.57*r.dir;x=2*Math.cos(a);y=2*Math.sin(a);
      burst=r.items.some(s=>dist(p,r)<s.l+20&&Math.abs(turnDelta(s.a,a-1.57*r.dir))*dist(p,r)<45);break;}
    case 13:case 14:for(const o of r.items)out(o,119,2.1);break;
    case 11:out(r,310,1.8);burst=Math.abs(dist(r,p)-r.radius)<57;break;
  }
  return {x,y,burst};
}

// Four edges stay open during the boss fight, independently of timed cracks.
function borderPits(b){
  const pits=[];
  const add=(x,y)=>{
    if(b.blocks.every(c=>!blockContact({x,y},c,38)))pits.push({x,y});
  };
  for(const y of [152,644])for(const x of [72,326,522,640,758,954,1208])add(x,y);
  for(const x of [72,1208])for(const y of [264,398,532])add(x,y);
  return pits;
}
function edgePit(b,o,edge=0){
  return b.phase==='boss'&&b.pits.find(g=>Math.abs(g.x-o.x)<36+edge&&Math.abs(g.y-o.y)<36+edge);
}
function cancelPush(p){p.pushTime=p.pushX=p.pushY=0;}
function knockBack(b,p,a,length){
  if(!p.hp||protectedNow(b,p))return;
  p.dash=0;p.pushTime=.34;p.pushX=Math.cos(a)*length;p.pushY=Math.sin(a)*length;
  p.think=0;
  b.particles(p.x,p.y,'#ffcc84',8,105);
}
function applyPush(b,p,dt){
  if(protectedNow(b,p)){cancelPush(p);return;}
  const step=Math.min(dt,p.pushTime);
  const part=(p.pushTime**2-(p.pushTime-step)**2)/(.34**2);
  const count=Math.max(1,Math.ceil(Math.hypot(p.pushX,p.pushY)*part/7));
  for(let i=0;i<count&&p.pushTime>0&&p.hp;i++){
    p.x+=p.pushX*part/count;p.y+=p.pushY*part/count;
    settlePlayer(b,p);
  }
  p.pushTime=Math.max(0,p.pushTime-step);
}
const makePad=(x,y,r=27)=>({x,y,r,occupant:null});
function windPads(b){
  return [[332,313],[640,304],[948,313],[332,481],[640,492],[948,481]].map(([x,y])=>makePad(x,y));
}
function wavePads(b,dir){
  const pads=[];
  for(const c of b.blocks){
    const p=makePad(c.x+dir*(c.w+42),c.y,26);
    if(p.x<90||p.x>1190||edgePit(b,p,26)||!b.blocks.every(o=>!blockContact(p,o,29))||pads.some(q=>dist(p,q)<62))continue;
    pads.push(p);
  }
  return pads;
}
function activePads(b){
  if(threatened(b))return b.quake;
  const r=b.domain;
  if(r&&((r.k===7)||(r.k===10&&r.age<3.3)))return r;
  return null;
}
// Keep the first occupant until they leave. Break a simultaneous tie by distance, then slot.
function claimPads(b,event){
  if(!event)return;
  const living=b.living();
  for(const c of event.covers){
    const inside=living.filter(p=>!p.fall&&dist(c,p)<=c.r);
    let winner=inside.find(p=>p.id===c.occupant)||nearest(c,inside);
    c.occupant=winner?.id??null;
    if(winner)clearForce(winner);
    for(const p of inside){
      if(p===winner||p.dash||p.pushTime>0)continue;
      const a=dist(p,c)>.01?Math.atan2(p.y-c.y,p.x-c.x):Math.atan2(-p.dy,-p.dx);
      p.x=c.x+Math.cos(a)*(c.r+4);p.y=c.y+Math.sin(a)*(c.r+4);
      settlePlayer(b,p);
    }
  }
}
function safeGoal(b,p,event){
  if(!event.goals)event.goals={};
  // Assign separate shelters before moving. Minimise the longest run in a clustered squad.
  if(event===b.quake&&!Object.keys(event.goals).length){
    const bots=b.players.filter(o=>o.cpu&&o.hp>0&&!o.fall&&!coverAt(o,event)&&o.shield<=event.t);
    const open=event.covers.filter(c=>c.occupant==null&&!b.players.some(o=>o.hp>0&&!o.fall&&dist(o,c)<=c.r));
    const plan={};let cost=Infinity;
    function assign(i,sum,worst){
      if(sum+worst*2>=cost)return;
      if(i===bots.length){event.goals={...plan};cost=sum+worst*2;return;}
      const bot=bots[i];
      for(const c of open){
        const index=event.covers.indexOf(c);
        if(Object.values(plan).includes(index))continue;
        const distance=dist(c,bot)+(clearSegment(b,bot,c)?0:52);
        plan[bot.id]=index;assign(i+1,sum+distance,Math.max(worst,distance));delete plan[bot.id];
      }
    }
    if(open.length>=bots.length)assign(0,0,0);
  }
  const free=c=>c.occupant==null||c.occupant===p.id;
  const assigned=event.covers[event.goals[p.id]];
  if(assigned&&free(assigned))return assigned;
  const choices=event.covers.filter(free);
  const goal=nearest(p,choices,c=>!b.players.some(q=>q!==p&&q.hp&&q.cpu&&event.covers[event.goals[q.id]]===c))||nearest(p,choices);
  event.goals[p.id]=event.covers.indexOf(goal);
  return goal;
}

// Resolve the station owner on the host. A visual overlap with a claimed circle is not enough.
const deflectSpan=1.25,deflectDelay=14;
function hasStation(b,p){
  const pad=activePads(b);
  return !!(pad&&p.hp>0&&!p.fall&&pad.covers.some(c=>c.occupant===p.id&&dist(p,c)<=c.r));
}
function protectedNow(b,p){return p.shield>0||hasStation(b,p);}
function clearForce(p){
  cancelPush(p);p.slow=p.frost=p.ice=0;
}
function supportDefense(b,inputs,dt){
  claimPads(b,activePads(b));
  for(const p of b.players){
    p.deflectCD=Math.max(0,p.deflectCD-dt);
    if(p.hp<=0||p.fall>0||p.deflectCD>0||p.shield>0||hasStation(b,p))continue;
    const risk=threatened(b)?b.quake.t:b.domain?.gust;
    const use=p.cpu?(risk>0&&risk<.22):inputs[p.id]?.defend;
    if(!use)continue;
    p.shield=deflectSpan;p.deflectCD=deflectDelay;clearForce(p);
    b.sound('guard');b.ring(p.x,p.y,'#69faff',74,.36);
    b.pop(p.x,p.y-30,'防禦 1.25 秒','#83ffda');
  }
}
// Slab intersection gives the same stopping point for the damage test and the rendered beam.
function coverDistance(b,x,y,dx,dy,limit,pad=0){
  let result=limit;
  for(const c of b.blocks){
    let lo=0,hi=result;
    const w=c.w+pad,h=c.h+pad;
    if(Math.abs(dx)<1e-8){if(Math.abs(x-c.x)>w)continue;}
    else{
      const u=(c.x-x-w)/dx,v=(c.x-x+w)/dx;
      lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
    }
    if(lo>hi)continue;
    if(Math.abs(dy)<1e-8){if(Math.abs(y-c.y)>h)continue;}
    else{
      const u=(c.y-y-h)/dy,v=(c.y-y+h)/dy;
      lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
    }
    if(lo<=hi&&lo>1e-6)result=lo;
  }
  return result;
}
function clipBolt(b,s,dt){
  const length=Math.hypot(s.vx,s.vy)*dt;if(!length)return false;
  const dx=s.vx*dt/length,dy=s.vy*dt/length;
  const stop=coverDistance(b,s.x,s.y,dx,dy,length+.001,6);
  if(stop>length)return false;
  s.x+=stop*dx;s.y+=stop*dy;s.life=0;
  b.ring(s.x,s.y,'#ffdf80',16,.13);b.particles(s.x,s.y,'#ffe482',4,72);return true;
}
function furyHit(m,damage){
  if(m.kind==='boss'&&!m.chain)m.fury=Math.min(100,m.fury+Math.max(0,damage)*72/m.maxHp);
}
function furyStep(b,m,dt){
  if(m.chain||m.locked||m.hp<=0)return;
  m.fury=Math.min(100,m.fury+(m.rage?13:b.final?11:9)*dt);
  if(m.fury<100)return;
  m.chain=b.final?3:2;
  m.fire=Math.min(m.fire,.18);m.leap=Math.min(m.leap,1.18);
  b.pop(m.x,m.y-42,'怒氣爆發  ×'+m.chain,'#ff9862');
  b.ring(m.x,m.y,'#ff522d',158,.53);b.sound('alarm');
}

// Only a living competitor earns points. Ties share the same position.
function earnedDamage(p,amount){
  if(p.hp<=0||amount<=0)return;
  p.pointsRemainder+=amount;
  const n=Math.floor(p.pointsRemainder/5);p.pointsRemainder-=n*5;p.score+=n;
}
function rankRows(players,byStage=false){
  const diff=byStage?(a,b)=>b.stages-a.stages||b.score-a.score:(a,b)=>b.score-a.score||b.stages-a.stages;
  const rows=[...players].sort(diff);
  let rank=0;
  return rows.map((p,i)=>{
    if(!i||diff(p,rows[i-1]))rank=i+1;
    return {...p,place:rank};
  });
}
function finishContest(b){
  b.state='over';const rows=rankRows(b.players);
  b.winner=rows[1]?.place===1?null:b.players[rows[0].id];
  b.sound(b.winner&&!b.winner.cpu?'win':'over');
}
function mostUrgent(b,medic){
  const candidates=b.players.filter(p=>p.hp>0&&p.hp<p.max*(p.cpu?.67:.85)&&!p.fall);
  return candidates.sort((a,c)=>Number(a.cpu)-Number(c.cpu)||a.hp/a.max-c.hp/c.max)[0];
}
function cpuMedic(b,p,dt){
  if(p.role!==2||!p.cpu||b.race||!p.hp||b.phase==='clear'||b.phase==='warning')return;
  p.medWait=Math.max(0,p.medWait-dt);
  if(p.medWait||b.aidTimer>b.time)return;
  const target=mostUrgent(b,p);
  if(!target||target.cpu)return;
  repairPulse(b,p,target,8);p.medWait=7;b.aidTimer=b.time+7;
  b.pop(target.x,target.y-28,'醫療支援','#8effcf');b.sound('pickup');
}
function reserveKit(b,p,d){
  return d.key==='repair'&&p.cpu&&!b.race&&p.hp>p.max*.25&&b.players.some(q=>!q.cpu&&q.hp>0&&q.hp<q.max*.7&&dist(q,d)<285);
}
traits.push(
 ['擺錘回力','三顆銅彈飛回原路，別急著折返。'],['發條突進','先側移躲開直衝，再避開兩側的飛針。'],
 ['停時地雷','放下延遲爆炸的齒輪，離開金圈。'],['齒輪連發','兩圈彎曲飛彈旋轉，穿過空隙。'],
 ['晶霜碎片','散射四道冰彈，碰觸會減速。'],['折射衝撞','沿直線衝刺，終點會留下冰霜。'],
 ['水晶折鏡','披甲後射出會反彈的晶片。'],['菱鏡封鎖','腳下與四周出現晶簇，往斜角走。'],
 ['鬼步穿牆','短暫隱形，消失前留下兩顆追蹤燈。'],['狐火突襲','衝過後留下鬼火，別沿著軌跡走。'],
 ['妖鼓震盪','推開近身玩家，小心邊緣的坑洞。'],['百鬼夜行','招引兩側燈火從背後夾擊。']
);
signatures.push(['逆時齒輪','避開轉動的長短指針。'],['晶簇散射','側移躲過三面晶片。'],['千燈飛焰','在扇形彈幕間穿梭。']);
domains.push(
 ['末日鐘擺','雙針反向旋轉，可躲在路障後面。','#ffce65'],
 ['碎晶迴廊','晶柱會整排炸開，穿過沒有晶簇的缺口。','#73fcff'],
 ['鬼火遊行','紫紅燈籠上下擺動，從燈隙穿過。','#ff82ad']
);
function extraDomain(b,r,m,dt,pl,hit,cycle){
  const t=r.age;
  if(r.k===12){
    r.x=640;r.y=398;
    r.items=[{a:r.dir*t*1.38,l:462},{a:-r.dir*t*.92+2.5,l:280}];
    for(const arm of r.items)arm.l=coverDistance(b,r.x,r.y,Math.cos(arm.a),Math.sin(arm.a),arm.l,3);
    if(t>.85)for(const arm of r.items){
      const dx=Math.cos(arm.a),dy=Math.sin(arm.a);
      for(const p of pl){
        const u=clamp((p.x-r.x)*dx+(p.y-r.y)*dy,20,arm.l);
        if(Math.hypot(p.x-r.x-u*dx,p.y-r.y-u*dy)<22)hit(p,17);
      }
    }
  }
  if(r.k===13){
    if(cycle(1.3)){
      const target=pl[(r.n-1)%pl.length],vertical=r.n%2===1;
      const n=vertical?7:15,skip=(r.n*3+1)%n;
      for(let i=0;i<n;i++)if(i!==skip){
        r.items.push({x:vertical?target.x:115+i*75,y:vertical?173+i*75:target.y,start:t});
      }
      b.sound('crystal');
    }
    r.items=r.items.filter(c=>t-c.start<1.37);
    for(const c of r.items)if(t-c.start>.82)for(const p of pl)if(dist(p,c)<43)hit(p,16);
  }
  if(r.k===14){
    const u=1-Math.abs((t*.345)%2-1);
    r.items=Array.from({length:5},(_,i)=>({
      x:640+r.dir*(1190*u-595)+Math.sin(i*2+t*4)*41,
      y:147+i*125+38*Math.sin(t*3.4+i*.55)
    }));
    for(const c of r.items)for(const p of pl)if(t>.38&&dist(p,c)<40)hit(p,18);
  }
}

module.exports={Battle,roles,maps,upgrades,traits,signatures,roleSkills,milestones,domains,routesPool,rankRows};
