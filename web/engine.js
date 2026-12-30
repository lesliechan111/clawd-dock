'use strict';
(() => {
const cv=document.getElementById('c'); let ctx=cv.getContext('2d');
const native=window.webkit?.messageHandlers?.clawd;
const R=(a=1,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a);
const clamp=(v,a,b)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t, pick=a=>a[Math.random()*a.length|0];
const TAU=Math.PI*2, rnd=i=>{const v=Math.sin(i*127.1+3.7)*43758.5453;return v-Math.floor(v)};

// —— 配置（由原生端或 demo 注入）——
const cfg={W:900,H:300,dockX:200,dockW:493,top:39,tile:21,large:128,mag:true,u:3,scene:'snow',power:1,wind:0,fx:1,quiet:true,festive:null};
let P=1.5, S, t=0, paused=false, hoverV=0;
const mouse={x:-999,y:-999,px:-999,py:-999,vx:0,vy:0,inDock:false,near:false,down:false,still:0};
let hover=0, hoverX=0;           // 程序坞放大程度
let parts=[], props=[], balls=[], minis=[], clouds=[], flies=[], bolts=[], land=[], ripples=[];
let flash=0, flashX=0, hot=0, shake=0, gust=0, fogHoles=[], hitNow=null, spawnAcc=0;
const art={}; const A=(k,...a)=>art[k+a]??=typeof ART[k]==='function'?ART[k](...a):ART[k];

// —— 场景 ——
const isXmas=()=>{if(cfg.festive!=null)return cfg.festive;const d=new Date();return d.getMonth()===11&&d.getDate()>=10&&d.getDate()<=31};
const SCENES={
  snow:{name:'雪',ground:'snow',thick:5,props:()=>[['pine',.1],['snowman',.27],...(isXmas()?[['gift',.17,'#d8483f','#ffe08a'],['gift',.9,'#4f86c9','#fff']]:[])],ball:'snowball'},
  sunny:{name:'晴',ground:'sand',thick:3,props:()=>[['parasol',.13],['star',.24],['castle',.86]],ball:'ball'},
  night:{name:'晴夜',ground:'moss',thick:2,props:()=>[['tent',.14],['fire',.29],['flower',.9,'#9fb4ff','#fff3b8']]},
  cloudy:{name:'多云',ground:'grass',thick:2,props:()=>[['mill',.1],['flower',.2,'#ff9fb2','#ffe08a'],['flower',.235,'#fff','#ffc83d'],['flower',.83,'#ffc83d','#f58b5c'],['flower',.92,'#c9a6f5','#ffe08a']],ball:'football',clouds:['#ffffff','#cfdaea','#ffffff',4]},
  rain:{name:'雨',ground:'water',thick:2,props:()=>[['mush',.09],['frog',.2],['boat',.8]],clouds:['#aebbd0','#8797b1','#c9d4e4',6]},
  thunder:{name:'雷雨',ground:'water',thick:2,props:()=>[['rod',.1],['crate',.88]],clouds:['#6c7690','#4c5570','#8d97b0',6]},
  wind:{name:'大风',ground:'leaves',thick:2,props:()=>[['tree',.11],['pile',.25],['mill',.9]]},
  fog:{name:'雾',ground:'moss',thick:2,props:()=>[['lamp',.1],['bush',.22],['sign',.88]]},
};

// —— 程序坞轮廓：放大时像波浪一样鼓起 ——
// 放大曲线量自真实录屏：离鼠标 r（静止坐标）的图标，尺寸 = 原尺寸 + 增量·cos(π/2·r/R)，R 约 3 格
const PAD=7, HP=Math.PI/2; const pitch=()=>cfg.tile+2, magR=()=>pitch()*3.05;
let L=0,RR=0,mX=0,A0=0,B0=0,K=0; const fd=new Float32Array(1200),tmp=new Float32Array(1200); let fn=0;
const dOf=r=>r+K*Math.sin(HP*Math.min(1,r/magR()));            // 静止距离 → 放大后的距离
function rOf(d){const R=magR();if(d>=R+K)return d-K;let a=0,b=R;for(let i=0;i<14;i++){const m=(a+b)/2;dOf(m)<d?a=m:b=m}return(a+b)/2}
const soft=v=>(v+Math.sqrt(v*v+30))/2;
function ledge(){
  const a=cfg.dockX,b=a+cfg.dockW,on=cfg.mag&&hover>.0005,R=magR(),G=(cfg.large-cfg.tile)*hover;
  A0=a+PAD;B0=b-PAD;mX=clamp(hoverX,A0,B0);K=on?G/pitch()*R/HP:0;fn=0;
  if(on){ // 每帧建一次高度表：图标可见上沿比格子低约两成
    const rest=soft(.825*cfg.tile-cfg.tile-4.6);fn=Math.min(fd.length-1,Math.ceil(R+K+pitch()*.4)+2);let r=0;
    for(let d=0;d<=fn;d++){while(dOf(r)<d)r+=.25;const q=Math.max(0,r-pitch()*.32)/R,sz=cfg.tile+(q>=1?0:G*Math.cos(HP*q));fd[d]=Math.max(0,soft(.825*sz-cfg.tile-4.6)-rest)}
    for(let n=0;n<2;n++){let q=0;const w=9;for(let d=-w;d<=w;d++)q+=fd[Math.abs(d)];tmp.set(fd);for(let d=0;d<=fn;d++){fd[d]=q/(2*w+1);q+=(tmp[Math.min(fn,d+w+1)])-tmp[Math.abs(d-w)]}} // 磨圆山脚
  }
  L=Math.max(4,mX-dOf(mX-A0)-PAD);RR=Math.min(cfg.W-4,mX+dOf(B0-mX)+PAD);
}
const bump=x=>{if(!fn)return 0;const d=Math.abs(x-mX),i=d|0;return i>=fn?0:lerp(fd[i],fd[i+1],d-i)};
const inside=x=>x>=L&&x<=RR;
function edge(x){ // 程序坞上沿 y
  if(!inside(x))return cfg.H;
  const r=Math.min(13,cfg.tile*.55),d=Math.min(x-L,RR-x);
  const c=d<r?r-Math.sqrt(r*r-(r-d)**2):0;
  return cfg.H-cfg.top+c-bump(x);
}
// 物件的位置用 0–1 的静止坐标记，换算时和图标走同一条曲线，所以会牢牢跟着图标
const tx=k=>{const x=cfg.dockX+cfg.dockW*k,c=clamp(x,A0,B0),d=c-mX;return mX+Math.sign(d)*dOf(Math.abs(d))+x-c};
const xt=x=>{const lo=L+PAD,hi=RR-PAD,c=clamp(x,lo,hi),d=c-mX;return clamp((mX+Math.sign(d)*rOf(Math.abs(d))+x-c-cfg.dockX)/cfg.dockW,0,1)};
const xl=x=>(x-L)/(RR-L); // 雪面厚度用的线性坐标
const N=360; let hs=new Float32Array(N);
const th=x=>{if(!inside(x))return 0;const d=Math.min(x-L,RR-x);return hs[clamp(xl(x)*N|0,0,N-1)]*P*clamp(d/14,0,1)};
const gy=x=>edge(x)-th(x);
const noise=i=>Math.sin(i*.11+1)*.5+Math.sin(i*.037+2)*.6+Math.sin(i*.23)*.25;
const target=i=>Math.max(1,S.thick+noise(i)*(S.ground==='snow'?1.7:S.ground==='sand'?1:0));

// —— 粒子 ——
function add(o){if(parts.length<520*cfg.fx)parts.push(Object.assign({x:0,y:0,vx:0,vy:0,g:0,drag:0,life:1,s:1,c:'#fff',k:'px',a:0},o,{max:o.life||1}))}
function burst(x,y,n,cols,sp=90,o={}){n*=cfg.fx;for(let i=0;i<n;i++){const a=R(TAU),v=R(.3,1)*sp;add({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-sp*.35,g:220,life:R(.4,.9),s:R()<.3?2:1,c:pick(cols),...o})}}
const COL={snow:['#fff','#dcebfb','#b9d2ee'],sunny:['#ffd34d','#fff3c0','#7fd0ec'],night:['#ffe9a8','#fff','#a9b8ff'],cloudy:['#fff','#ffb5c5','#bfe3a5'],
  rain:['#8ec5ee','#cfe8fa','#5fa3d8'],thunder:['#ffe45c','#fff','#a9c8ff'],wind:['#e08a3c','#c8553a','#f0b545'],fog:['#eef3f6','#cfdbe0','#ffe9a8']};

// —— Clawd ——
const crab={x:0,y:0,vx:0,vy:0,dir:1,st:'idle',tm:1,ph:0,air:false,sq:0,sqv:0,rot:0,blink:2,happy:0,pet:0,held:false,arm:0,xray:0,born:0,goal:0,scale:1};
const U=()=>cfg.u;
function hop(c,v){if(!c.air){c.vy=-v;c.air=true;c.y-=1;c.sqv=3}}
function think(c){
  const r=R(); c.tm=R(1.4,3.5); c.arm=0;
  if(mouse.still>45&&c===crab){c.st='sleep';c.tm=6;return}
  if(r<.5){c.st='walk';c.goal=R(.06,.94);c.tm=9}
  else if(r<.66)c.st='idle'; else if(r<.78){c.st='wave';c.tm=1.8}
  else if(r<.88){c.st='dance';c.tm=2.6}
  else if(balls[0]&&!balls[0].held){c.st='chase';c.tm=6} else c.st='idle';
}
function stepCrab(c,dt){
  c.blink-=dt;if(c.blink<-.13)c.blink=R(1.5,4.5);
  c.happy=Math.max(0,c.happy-dt);c.xray=Math.max(0,c.xray-dt);
  c.sqv+=(-c.sq*260-c.sqv*14)*dt;c.sq+=c.sqv*dt;
  if(c.held){
    const k=1-Math.exp(-dt*22),ox=c.x,oy=c.y;
    c.x=lerp(c.x,mouse.x,k);c.y=lerp(c.y,mouse.y+U()*6,k);
    c.vx=lerp(c.vx,(c.x-ox)/dt,.3);c.vy=lerp(c.vy,(c.y-oy)/dt,.3);
    c.rot=lerp(c.rot,clamp(c.vx*.0016,-.7,.7),.2);c.air=true;c.ph+=dt*14;return;
  }
  const g=gy(c.x);
  if(c.air){
    c.vy+=900*dt;c.x+=c.vx*dt;c.y+=c.vy*dt;c.rot*=Math.exp(-dt*5);c.ph+=dt*10;
    if(cvW&&(c.x<cvX+U()*8||c.x>cvX+cvW-U()*8)){c.x=clamp(c.x,cvX+U()*8,cvX+cvW-U()*8);c.vx*=-.5}
    const g2=gy(c.x);
    if(c.y>=g2&&c.vy>=0){
      const v=c.vy;c.y=g2;c.air=false;c.sqv=clamp(v*.022,1,9);
      if(v>150)landFx(c,v); c.vy=0;c.vx*=.25;
      if(!inside(c.x)){c.st='climb';c.tm=20}
    }
    return;
  }
  c.y=g;c.vx*=Math.exp(-dt*6);c.rot*=Math.exp(-dt*8);
  c.tm-=dt;
  if(!inside(c.x)){ // 掉到桌面上了，自己跳回来
    c.st='climb';const left=c.x<L;const e=left?L-U()*9:RR+U()*9;c.dir=left?1:-1;
    if(Math.abs(c.x-e)<6||(left?c.x>e:c.x<e)){const h=cfg.top+40+bump(left?L+30:RR-30);const v=Math.sqrt(2*900*h);c.vx=c.dir*(U()*9+34)/(v/900*1.45);c.vy=-v;c.air=true;c.y-=2;c.st='idle';c.tm=1;c.sqv=3}
    else{c.x+=c.dir*60*dt;c.ph+=dt*13} return;
  }
  // 顺着放大波浪滑下来
  const sl=(gy(c.x+6)-gy(c.x-6))/12;
  if(Math.abs(sl)>.3||(hover>.4&&Math.abs(c.x-hoverX)<cfg.large*.95)){let s=c.x<hoverX?-1:1;if((s<0?c.x-L:RR-c.x)<cfg.large*.9)s=-s;if(hover<.4)s=Math.sign(sl);c.vx+=s*(500*Math.abs(sl)+700)*dt;c.dir=s;c.arm=1;c.ph+=dt*9;c.rot=lerp(c.rot,Math.atan(sl)*.5,.2);c.st='slide';c.tm=.3}
  c.x+=c.vx*dt; if(c.x<L+U()*5||c.x>RR-U()*5){c.x=clamp(c.x,L+U()*5,RR-U()*5);c.vx=0}
  let sp=0;
  if(c.st==='walk'){const gx=tx(c.goal);if(Math.abs(gx-c.x)<4)c.tm=0;else sp=Math.sign(gx-c.x)*30}
  else if(c.st==='chase'){const b=balls[0];if(!b||b.held)c.tm=0;else{const d=b.x-c.x;if(Math.abs(d)<U()*8+b.r){b.vx+=Math.sign(d)*R(90,190);b.vy-=R(60,150);b.air=true;c.sqv=3;c.tm=0;burst(b.x,b.y,6,COL[cfg.scene],60)}else sp=Math.sign(d)*52}}
  else if(c.st==='follow'){const f=c.lead,d=f.x-f.dir*U()*(9+c.idx*5)-c.x;if(Math.abs(d)>5)sp=clamp(d*2.5,-75,75)}
  else if(c.st==='wave')c.arm=1;
  else if(c.st==='dance'){c.dir=Math.sin(t*7)>0?1:-1;c.arm=Math.sin(t*7)>0?1:2;c.sq=Math.sin(t*14)*.09}
  else if(c.st==='sleep'){if(mouse.still<1){c.st='idle';c.tm=1;hop(c,150)}else if(R()<dt*.8)add({x:c.x+U()*5,y:c.y-U()*11,vx:7,vy:-14,life:2.2,k:'z',c:'#8fa0c8'})}
  if(cfg.scene==='wind'&&c.st!=='sleep')sp+=Math.sin(t*1.7)*5+gust*22;
  if(sp){c.dir=Math.sign(sp);c.x+=sp*dt;c.ph+=dt*Math.abs(sp)*.24;
    if(R()<dt*5)step(c)}
  if(cfg.scene==='snow'){const i=xl(c.x)*N|0;for(let j=-4;j<=4;j++)if(hs[i+j]>2.6)hs[i+j]-=dt*2.2}
  if(c.tm<=0&&c.st!=='follow')think(c);
}
function step(c){const s=S.ground,col={snow:'#e3eefb',sand:'#e8c07a',water:'#9fcdf0',grass:'#86bd62',moss:'#6d9a7c',leaves:'#d98238'}[s];
  add({x:c.x-c.dir*U()*4,y:c.y-1,vx:-c.dir*R(8,24),vy:-R(18,42),g:160,life:.4,c:col}); if(s==='water')ring(c.x,c.y)}
function landFx(c,v){shake=Math.min(3,v*.004);burst(c.x,c.y-2,clamp(v*.04,5,22),COL[cfg.scene],clamp(v*.28,50,140));
  if(S.ground==='water')for(let i=-1;i<2;i++)ring(c.x+i*9,c.y);
  if(S.ground==='snow'&&inside(c.x)){const i=xl(c.x)*N|0;for(let j=-12;j<=12;j++)if(i+j>=0&&i+j<N)hs[i+j]=Math.max(1.5,hs[i+j]-(12-Math.abs(j))*.3)}}
function ring(x,y){if(ripples.length<40)ripples.push({x,y,l:0})}

const labelA=(x,m)=>clamp((Math.abs(x-hoverX)-38)/34,m,1); // 鼠标上方是图标名称的位置
function box(x,y,w,h,c){const u=U();ctx.fillStyle=c;ctx.fillRect(x*u,y*u,w*u,h*u)}
function drawCrab(c){
  const u=U()*c.scale,night=c.st==='sleep';
  ctx.save();if(hover>0&&!c.held)ctx.globalAlpha=1-(1-labelA(c.x,.2))*hover;ctx.translate(Math.round(c.x*2)/2,Math.round(c.y*2)/2+.5);ctx.rotate(c.rot);
  const jitter=cfg.scene==='thunder'&&!c.air?Math.round(Math.sin(t*46))*.4:0; ctx.translate(jitter,0);
  ctx.scale(c.scale*(1+c.sq*.8),c.scale*(1-c.sq));
  const moving=['walk','chase','climb','follow','slide'].includes(c.st)||c.air||c.held;
  const bob=moving?(Math.floor(c.ph*2)%2)*.5:Math.sin(t*2.4)>.3?.5:0, by=-10+bob+(night?1.5:0);
  const body=c.xray>0&&Math.floor(c.xray*22)%2?'#23263a':C.clawd, xr=body!==C.clawd;
  // 腿
  [-5,-3,2,4].forEach((x,i)=>{const up=moving&&Math.sin(c.ph*TAU/2+i*Math.PI*.5*(i>1?3:1))>.2?.8:0;
    box(x+(moving?Math.cos(c.ph*Math.PI+i*1.57)*.4:0),-2,1,2-up,xr?'#fff':C.clawdLo)});
  // 身体
  box(-6,by,12,8,body);if(!xr){box(-6,by+7.5,12,.5,C.clawdLo)}
  // 手
  const la=(c.arm===1&&c.dir<0)||c.arm===2||c.air||c.held,ra=(c.arm===1&&c.dir>0)||c.air||c.held||c.arm===2&&0;
  const wv=(c.arm||c.air)?Math.round(Math.sin(t*13))*.5:0;
  box(-8,by+(la?1+wv:4),2,2,body);box(6,by+(ra?1-wv:4),2,2,body);
  if(xr){box(-4,by+5,8,.5,'#fff');box(-3,by+6,6,.5,'#fff');box(-.5,by+4,1,3,'#fff')}
  // 眼睛（追着鼠标看）
  const dx=mouse.x-c.x,dy=mouse.y-(c.y-6*u),d=Math.hypot(dx,dy)||1,far=mouse.x<-900;
  const ex=far?c.dir*.5:clamp(dx/d*.9,-1,1)*.75,ey=far?0:clamp(dy/d,-1,1)*.5;
  const shades=cfg.scene==='sunny',ink=xr?'#fff':C.ink;
  if(c.happy>0){for(const x of[-4,3]){box(x-.5,by+3,.5,.5,ink);box(x,by+2.5,1,.5,ink);box(x+1,by+3,.5,.5,ink)}
    if(!xr){box(-5.5,by+4.3,1,.5,'#f0a08c');box(4.5,by+4.3,1,.5,'#f0a08c')}}
  else if(night||c.blink<0){box(-4.2,by+3.2,1.5,.5,ink);box(2.8,by+3.2,1.5,.5,ink)}
  else if(c.held){for(const x of[-4.5,2.5]){box(x,by+2,2,2,'#fff');box(x+.5+ex*.6,by+2.5+ey*.6,1,1,ink)}box(-.5,by+5,1,1,ink)}
  else if(!shades){box(-4+ex,by+2+ey,1,2,ink);box(3+ex,by+2+ey,1,2,ink)}
  if(c===crab||c.hat)dress(c,by,xr);
  ctx.restore();
}
function dress(c,by,xr){
  const s=cfg.scene,f=c.dir,fl=Math.sin(t*(s==='wind'?15:4)); // 飘动
  const flip=fn=>{ctx.save();if(f<0)ctx.scale(-1,1);fn();ctx.restore()};
  if(s==='snow'){
    box(-6.5,by+5.5,13,1.5,'#d8483f');box(-6.5,by+6.5,13,.5,'#b53932');
    flip(()=>{box(-5,by+7,2,2+(fl>0?.5:0),'#d8483f');box(-5,by+8.5+(fl>0?.5:0),2,.5,'#ffe9e2')});
    if(isXmas())flip(()=>{box(-5.5,by-1,11,1.5,'#fff');box(-5.5,by+.2,11,.3,'#d5e3f2');box(-4.5,by-2.5,8.5,1.5,'#d8483f');box(-4.5,by-4,6,1.5,'#d8483f');box(-5.5,by-5,4.5,1.5,'#d8483f');box(-6.5,by-4+(fl>.3?.5:0),1.5,1.5,'#d8483f');box(-8,by-3+(fl>.3?.5:0),2,2,'#fff');box(1.5,by-2.5,2.5,1.5,'#b53932')});
    else{box(-5,by-.5,10,1.5,'#f1f6fd');box(-4.5,by-3,9,2.5,'#4f86c9');box(-3.5,by-3.5,7,.5,'#4f86c9');for(const x of[-3,-.5,2])box(x,by-3,1,2.5,'#6ea3e0');box(-1,by-5,2,2,'#fff')}
  }else if(s==='sunny'){
    box(-8,by-.5,16,1,'#e9bf68');box(-8,by+.2,16,.3,'#cb9b45');box(-4.5,by-3,9,2.5,'#f3cf7f');box(-4.5,by-1.4,9,.9,'#d8483f');box(-3.5,by-3.5,7,.5,'#f3cf7f');
    if(c.happy<=0){box(-5.5,by+1.8,11,.6,C.ink);box(-5,by+2,4,2,C.ink);box(1,by+2,4,2,C.ink);const g=(t*2.2%5)-1;if(g<2.5&&g>=0){box(-5+g,by+2.4,.7,.7,'#8fd3f5');box(1+g,by+2.4,.7,.7,'#8fd3f5')}}
  }else if(s==='night'){
    flip(()=>{box(-5.5,by-.5,11,1.2,'#eef1ff');box(-4.5,by-2,8.5,1.5,'#5b6fc0');box(-5,by-3.5,6.5,1.5,'#5b6fc0');box(-7,by-4,4,1.5,'#5b6fc0');box(-8,by-3+(fl>0?.5:0),1.5,2,'#5b6fc0');box(-8.5,by-1+(fl>0?.5:0),2,2,'#ffe08a');box(-2,by-3,1,1,'#ffe08a');box(1.5,by-1.7,1,1,'#ffe08a')});
  }else if(s==='cloudy'){
    box(-4.5,by-2,9,2,'#4f86c9');box(-3.5,by-3,7,1,'#4f86c9');box(-1.5,by-3,3,3,'#ffc83d');box(-5.5,by-.5,11,.7,'#d8483f');box(-.25,by-4.5,.5,1.5,'#55607a');
    const w=Math.abs(Math.cos(t*(c.air?34:9)))*4.5+.6;box(-w,by-5,w,.7,'#d8483f');box(0,by-5,w,.7,'#ffc83d');
  }else if(s==='rain'){
    box(-7,by-.5,14,1,'#e9b322');box(-5,by-2.5,10,2,'#ffce3d');box(-4,by-3.5,8,1,'#ffce3d');box(-6,by+5,12,3,'#ffce3d');box(-.25,by+5,.5,3,'#e9b322');
    flip(()=>{const k=fl*.15;box(6.8,by-6,.6,11,'#7a5a4a');box(5.8,by+5,1.2,.6,'#7a5a4a');
      for(let i=0;i<16;i++){const d=(i-7.5)/8,h=Math.sqrt(1-d*d)*5;box(-1.2+i,by-6-h+k,1.05,h+(i%4<2?.5:0),i%8<4?'#e0605a':'#fff4ea')}box(6.5,by-12+k,1,1.2,'#7a5a4a')});
  }else if(s==='thunder'){
    box(-6.5,by-.5,13,1,'#e8a91f');box(-5,by-3,10,2.5,'#ffc83d');box(-3.5,by-3.8,7,.8,'#ffc83d');box(-.7,by-4.2,1.4,3.7,'#ffe08a');
    box(-3.5,by-2.5,1.5,.6,'#fff3c4');
  }else if(s==='wind'){
    box(-5.5,by-.5,11,1.3,'#7a5138');box(-5,by-2.5,10,2,'#94643f');box(-4,by-3.2,8,.7,'#94643f');box(-4.5,by-2,4,2,'#c9cfdb');box(.5,by-2,4,2,'#c9cfdb');box(-4,by-1.6,3,1.2,'#7fc4e6');box(1,by-1.6,3,1.2,'#7fc4e6');
    box(-6.5,by+5.5,13,1.5,'#3f9b8f');for(let i=0;i<9;i++)box(-7.5-i,by+5+Math.sin(t*14-i*.8)*(.25+i*.12),1.05,1.6,i%3?'#3f9b8f':'#8ed6c8');
  }else if(s==='fog'){
    box(-7,by-.5,14,.9,'#7d6a45');box(-4.5,by-3,9,2.5,'#a68f5f');box(-3.5,by-3.6,7,.6,'#a68f5f');box(-4.5,by-1.3,9,.8,'#5d4c30');
    flip(()=>{box(8,by+3+fl*.2,.5,2,'#4b5468');box(6.8,by+5+fl*.2,3,3.6,'#3a4256');box(7.3,by+5.6+fl*.2,2,2.4,'#ffe08a')});
  }
}

// —— 装饰道具 ——
function spr(im,x,y,o={}){ctx.save();ctx.translate(Math.round(x*2)/2,Math.round(y*2)/2);if(o.rot)ctx.rotate(o.rot);if(o.sx||o.sy)ctx.scale(o.sx||1,o.sy||1);
  if(o.a!=null)ctx.globalAlpha*=o.a;ctx.drawImage(im,-im.width*P/2,o.mid?-im.height*P/2:-im.height*P,im.width*P,im.height*P);ctx.restore()}
const glows={};
function glow(x,y,r,rgb,a){let c=glows[rgb];if(!c){c=glows[rgb]=document.createElement('canvas');c.width=c.height=64;const q=c.getContext('2d'),g=q.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,`rgba(${rgb},1)`);g.addColorStop(1,`rgba(${rgb},0)`);q.fillStyle=g;q.fillRect(0,0,64,64)}
  const o=ctx.globalAlpha,sm=ctx.imageSmoothingEnabled;ctx.globalAlpha=o*Math.min(1,a);ctx.imageSmoothingEnabled=true;ctx.drawImage(c,x-r,y-r,r*2,r*2);ctx.globalAlpha=o;ctx.imageSmoothingEnabled=sm}
const SIZE={snowman:[20,33],fire:[17,18],pine:[27,36]};
function psize(p){const s=SIZE[p.k];if(s)return s;const i=A(p.k,...p.a);return[i.width,i.height]}
function drawProp(p,dt){
  const x=tx(p.t),ww=psize(p)[0]*P*.3,y=(Math.max(gy(x-ww),gy(x+ww))+gy(x))/2+P; p.x=x;p.y=y;
  p.wv+=(-p.w*170-p.wv*7)*dt;p.w+=p.wv*dt;p.cd=Math.max(0,p.cd-dt);
  const al=labelFade(x);
  ctx.save();ctx.globalAlpha=al;const o={rot:p.w*.25,sx:1+p.w*.12,sy:1-p.w*.18};
  const wind=cfg.scene==='wind';
  if(p.k==='pine'){spr(A('pine',isXmas()),x,y,o);
    if(isXmas())ART.pineLights.forEach(([a,b],i)=>{const on=(Math.floor(t*(p.cd?9:1.6))+i)%3;const c=['#ff6b5e','#ffd34d','#7cc8ff','#ff9fd0'][(i+(p.n||0))%4];
      const lx=x+(a-13.5)*P+p.w*(36-b)*-.1,ly=y-(36-b)*P;if(on===0)glow(lx+P/2,ly+P/2,7,'255,220,140',.5);ctx.fillStyle=on===2?'#a8894a':c;ctx.fillRect(lx,ly,P*1.3,P*1.3)})}
  else if(p.k==='snowman'){spr(A('snowBody'),x,y,o);p.hv+=700*dt;p.h+=p.hv*dt;if(p.h>0){p.h=0;p.hv=p.hv>90?-p.hv*.35:0}
    spr(A('snowHead'),x,y-P*13.5+p.h,{rot:p.w*.3+p.h*.012})}
  else if(p.k==='fire'){const b=1+p.cd*.6;glow(x,y-U()*3,U()*14*b+Math.sin(t*9)*2,'255,160,70',.34*(.5+.5*veil));spr(A('logs'),x,y,o);
    for(let i=-4;i<=4;i++){const h=Math.round((6-Math.abs(i)*1.1+Math.sin(t*11+i*1.9)*1.6+Math.sin(t*17+i)*1.2)*1.5*b);if(h<=0)continue;
      ctx.fillStyle='#f0702e';ctx.fillRect(x+i*P,y-4*P-h*P,P,h*P);ctx.fillStyle='#ffb23d';ctx.fillRect(x+i*P,y-4*P-h*.62*P,P,h*.62*P);if(Math.abs(i)<3){ctx.fillStyle='#fff0b0';ctx.fillRect(x+i*P,y-4*P-h*.3*P,P,h*.3*P)}}
    if(R()<dt*7*b)add({x:x+R(-5,5),y:y-20,vx:R(-8,8),vy:-R(20,46),life:R(.6,1.3),c:pick(['#ffb23d','#ff7f3d'])})}
  else if(p.k==='mill'){spr(A('mill'),x,y,o);p.sp=lerp(p.sp||0,(wind?7:1.1)+p.cd*14+gust*6,dt*2);p.an=(p.an||0)+p.sp*dt;
    ctx.save();ctx.translate(x,y-P*20);ctx.rotate(p.an);const b=A('blade');for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);ctx.drawImage(b,-2.5*P,-15*P,5*P,15*P)}ctx.fillStyle='#8a5a3c';ctx.fillRect(-P*1.5,-P*1.5,P*3,P*3);ctx.restore()}
  else if(p.k==='lamp'){const f=p.off?0:.85+Math.sin(t*23)*.04;spr(A('lamp'),x,y,o);if(f)glow(x,y-P*28,U()*16,'255,224,140',.5*f*(.5+.5*veil));else{ctx.fillStyle='#3a425699';ctx.fillRect(x-3.5*P,y-32*P,8*P,7*P)}}
  else if(p.k==='frog'){p.hv+=600*dt;p.h+=p.hv*dt;if(p.h>0){if(p.hv>60){ring(x,y);p.w=.5}p.h=0;p.hv=0}if(!p.hv&&R()<dt*.25)p.hv=-150;spr(A('frog'),x,y+p.h,o)}
  else if(p.k==='boat'){spr(A('boat'),x+Math.sin(t*.5)*14,y+Math.sin(t*2)*1.2+1,{...o,rot:o.rot+Math.sin(t*1.6)*.07})}
  else if(p.k==='tree'||p.k==='flower'){spr(A(p.k,...p.a),x,y,{...o,rot:o.rot+Math.sin(t*(wind?6:1.6)+p.t*30)*(wind?.045:.05)+gust*.12});if(wind&&p.k==='tree'&&R()<dt*5)leaf(x+R(-15,15),y-R(25,48))}
  else spr(A(p.k,...p.a),x,y,o);
  ctx.restore();
}
function poke(p){
  p.wv+=9;p.cd=1.4;p.n=(p.n||0)+1;const x=p.x,y=p.y-psize(p)[1]*P*.6;
  if(p.k==='snowman'){p.hv=-230;burst(x,y,14,COL.snow)}
  else if(p.k==='pine'){burst(x,y,20,isXmas()?['#fff','#ff6b5e','#ffd34d','#7cc8ff']:COL.snow,110)}
  else if(p.k==='gift'){burst(x,y,26,['#ff6b5e','#ffd34d','#7cc8ff','#9fe08a','#ff9fd0'],150);if(minis.length<5)mini(x,p.y-12)}
  else if(p.k==='fire')burst(x,y,24,['#ffb23d','#ff7f3d','#fff0b0'],120,{g:-60});
  else if(p.k==='frog'){p.hv=-260}
  else if(p.k==='lamp'){p.off=!p.off;burst(x,y-8,8,['#ffe08a'],60)}
  else if(p.k==='rod')zap(x,p.y-36*P);
  else if(p.k==='pile'||p.k==='tree')for(let i=0;i<22*cfg.fx;i++)leaf(x+R(-16,16),y,R(-90,130),-R(40,170));
  else burst(x,y,16,COL[cfg.scene],100);
}
function mini(x,y){const c={...crab,x,y,vx:R(-60,60),vy:-220,air:true,scale:.5,st:'follow',idx:minis.length+1,lead:crab,held:false,life:40,hat:minis.length%2===0,rot:0,happy:1,sq:0,sqv:0};minis.push(c)}

// —— 天气 ——
function leaf(x,y,vx=R(40,110),vy=R(-20,25)){add({x,y,vx,vy,g:26,drag:.4,life:R(2.5,4.5),k:'leaf',c:pick(['#e08a3c','#c8553a','#f0b545','#a9743a']),a:R(TAU)})}
function zap(x,y,a=1){ // 闪电：从云里劈到 (x,y)
  const y0=Math.max(18,Math.min(cfg.H-cfg.top-sk()-bump(x)*.75,y-28)),pts=[[x+R(-40,40),y0]];const n=9;for(let i=1;i<=n;i++)pts.push([lerp(pts[0][0],x,i/n)+(i<n?R(-13,13):0),lerp(y0,y,i/n)]);
  const br=[];for(let i=3;i<7;i+=2){let[a,b]=pts[i];const q=[[a,b]];for(let j=0;j<3;j++)q.push([a+=R(-16,16),b+=R(6,14)]);br.push(q)}
  bolts.push({pts,br,l:.32,a});flash=a;flashX=x;shake=3;burst(x,y,16,COL.thunder,130);hot=Math.max(hot,t+.9);
  for(const c of[crab,...minis])if(Math.abs(c.x-x)<48){c.xray=.9;c.st='idle';c.tm=1.2;hop(c,230)}else if(!c.held)hop(c,110);
}
// 天空只到 Clawd 头顶上一点，不去压着窗口底部的内容
const sk=()=>U()*22+10, reach=()=>sk()+20+bump(mouse.x);
// 平时越高的天气越淡，碰到程序坞或 Clawd 才恢复；鼠标停在这片区域说明正在用下面的窗口，再淡一些
let veil=1,veilTo=1,lively=4;
const dim=y=>lerp(1,veil,clamp((cfg.H-cfg.top-12-y)/26,0,1));
function setVeil(dt,on){
  lively=on?1.2:Math.max(0,lively-dt);veilTo=!cfg.quiet||lively>0?1:mouse.near?.15:.35;
  veil+=(veilTo-veil)*(1-Math.exp(-dt*(veilTo>veil?9:3.5)));
}
const gyOr=x=>gy(clamp(x,L+16,RR-16));
const labelFade=x=>hover>0?1-(1-labelA(x,.08))*hover:1; // 给图标名称让位
function weather(dt){
  const s=cfg.scene,x0=cfg.dockX-70,x1=cfg.dockX+cfg.dockW+70,w=x1-x0,H=cfg.H,base=H-cfg.top,pw=cfg.power*cfg.fx,top=sk();
  const windy=cfg.wind*.6; spawnAcc+=dt;
  const rate=n=>R()<n*dt*pw*w/600;
  if(s==='snow'){for(let i=0;i<2;i++)if(rate(13)){const x=R(cfg.dockX-26,cfg.dockX+cfg.dockW+22);add({x,y:gyOr(x)-R(sk()*.8,sk()+8),vx:R(-6,10)+windy,vy:R(16,36),life:12,k:'flake',s:pick([1,1,1,2,2,3]),a:R(TAU)})}
    for(let i=0;i<N;i+=1)if(hs[i]<target(i))hs[i]+=dt*.12}
  else if(s==='rain'||s==='thunder'){for(let i=0;i<4;i++)if(rate(s==='rain'?34:44)&&clouds.length){const c=pick(clouds);add({x:c.x+R(-26,26)*c.z,y:c.y+U()*2.5+(cfg.H-cfg.top-c.base)-bump(c.x)*.75,vx:-14+windy,vy:R(250,330),g:120,life:2,k:'drop'})}
    if(s==='thunder'&&R()<dt*.11*pw)zap(R()<.55&&props[0]?props[0].x:R(cfg.dockX+30,x1-100),R()<.55&&props[0]?props[0].y-36*P:base-6,veil)}
  else if(s==='sunny'){if(rate(1.6))add({x:R(x0+60,x1-60),y:base-R(4,30),vx:R(-5,5),vy:-R(7,18),life:R(1.2,2.6),k:'twk',c:'#ffd34d'})}
  else if(s==='cloudy'){if(rate(1.6))add({x:x0,y:base-R(10,top),vx:R(16,34),vy:R(-6,4),life:14,k:'seed',a:R(TAU)})}
  else if(s==='wind'){if(rate(8))leaf(x0-10,base-R(6,top),R(90,190));if(rate(3))add({x:x0,y:base-R(12,top),vx:R(260,380),life:1.7,k:'gust',s:R(22,54)});}
  else if(s==='night'){if(R()<dt*.09)add({x:R(x0+120,x1-20),y:base-top-R(0,12),vx:-210,vy:40,life:.8,k:'shoot'})}
  gust=Math.max(0,gust-dt*1.2);
  // 云
  for(const c of clouds){c.x+=(c.v+windy*.2+gust*70)*dt;if(c.x>x1+20)c.x=x0-20;c.p=Math.max(0,c.p-dt*2)
    const fade=clamp((c.x-x0+20)/60,0,1)*clamp((x1+20-c.x)/60,0,1);
    spr(A('cloud',...S.clouds.slice(0,3)),c.x+jx(c),c.y+(cfg.H-cfg.top-c.base)-bump(c.x)*.75+Math.sin(t+c.b)*2,{mid:1,a:fade*.96*veil*labelFade(c.x),sx:c.z*(1+c.p*.2),sy:c.z*(1-c.p*.25)})}
}
const jx=c=>c.p>0?Math.sin(t*50)*c.p*2:0;
function sky(dt){
  const base=cfg.H-cfg.top,rx=RR-34,top=sk(),va=veil*labelFade(rx);
  if(cfg.scene==='sunny'){const y=base-top-bump(rx)*.75+Math.sin(t*.8)*2;sunPos=[rx,y];ctx.save();ctx.globalAlpha=va;glow(rx,y,U()*14,'255,214,90',.34);ctx.save();ctx.translate(rx,y);ctx.rotate(t*.25);ctx.fillStyle='#ffc53d';for(let i=0;i<8;i++){ctx.rotate(TAU/8);const k=(i%2?3:4.5)+Math.sin(t*3+i)*.7;ctx.fillRect(-P,-14*P-k*P*.3,P*2,k*P*.8)}ctx.restore();spr(A('sun'),rx,y,{mid:1});ctx.restore()}
  if(cfg.scene==='night'){const y=base-top-bump(rx)*.75+Math.sin(t*.6)*2;sunPos=[rx,y];ctx.save();ctx.globalAlpha=va;glow(rx,y,U()*13,'255,235,170',.28);spr(A('moon'),rx,y,{mid:1});ctx.restore();
    for(let i=0;i<26;i++){const x=cfg.dockX-30+rnd(i+9)*(cfg.dockW+60),sy=base-top*(.5+rnd(i*5+2)*.65),a=dim(sy)*(.35+.65*Math.abs(Math.sin(t*(.6+i%5*.2)+i)));ctx.globalAlpha=a;ctx.fillStyle=i%4?'#ffe9a8':'#b9c6ff';ctx.fillRect(x,sy,P,P);if(i%6===0){ctx.fillRect(x-P,sy,P*3,P);ctx.fillRect(x,sy-P,P,P*3)}ctx.globalAlpha=1}
    for(const f of flies){const near=mouse.near&&!mouse.inDock,gx=near?mouse.x+Math.cos(t*1.7+f.b)*22:f.hx+Math.sin(t*.5+f.b)*40,gy2=near?mouse.y+Math.sin(t*2.1+f.b*2)*16:base-28-14*Math.sin(t*.8+f.b*3);
      f.x=lerp(f.x,gx,dt*1.6);f.y=lerp(f.y,gy2,dt*1.6);const a=.5+.5*Math.sin(t*3+f.b*5);glow(f.x,f.y,9,'220,255,120',.65*a);ctx.fillStyle='#f3ffb0';ctx.globalAlpha=.4+.6*a;ctx.fillRect(f.x-P/2,f.y-P/2,P,P);ctx.globalAlpha=1}}
}
let sunPos=null;
function fog(dt){
  if(cfg.scene!=='fog')return; if(!fogC){fogC=document.createElement('canvas');fogX=fogC.getContext('2d')}
  const q=4,top=sk(),oy=Math.max(0,Math.floor(cfg.H-cfg.top-top*1.4-8)),w=Math.ceil(cvW/q),h=Math.ceil((cfg.H-oy)/q); // 只画程序坞上方这一条
  if(fogC.width!==w||fogC.height!==h){fogC.width=w;fogC.height=h;fogN=0}
  if(--fogN<=0||hover>0||crab.air){fogN=busy()?4:2; // 雾飘得很慢，隔几帧重画一次就够
    const g=fogX,m=ctx;g.globalCompositeOperation='source-over';g.globalAlpha=1;g.clearRect(0,0,w,h);ctx=g; // glow 用的是现成的光团，比每帧现算渐变省得多
    const base=(cfg.H-cfg.top-oy)/q,va=.2+.8*veil,n=clamp(Math.ceil(cfg.dockW/20),20,70);
    for(let i=0;i<n;i++){const sp=(i%2?1:-1)*(2+i%3),span=cfg.dockW+80,x=(cfg.dockX-40+(((i*span/n+t*sp)%span)+span)%span)/q,y=base-(4+(i*37%17)/17*top*.42)/q+Math.sin(t*.4+i),r=top*(.6+i%4*.1)/q;
      const e=clamp(Math.min(x*q-cfg.dockX+50,cfg.dockX+cfg.dockW+50-x*q)/60,0,1);glow(x-cvX/q,y,r,'226,234,239',.36*e*va)}
    g.globalCompositeOperation='destination-out';
    const hole=(x,y,r,a)=>glow((x-cvX)/q,(y-oy)/q,r/q,'0,0,0',a);
    hole(crab.x,crab.y-16,56,.85);for(const f of fogHoles)hole(f.x,f.y,f.r*(1.3-f.l*.3),clamp(f.l,0,1));ctx=m}
  fogHoles=fogHoles.filter(f=>(f.l-=dt)>0);
  ctx.drawImage(fogC,cvX,oy,w*q,h*q);glow(crab.x+crab.dir*U()*8,crab.y-U()*4,40,'255,224,140',.4);
}
let fogC,fogX,fogN=0;

// —— 地面 ——
const GP={snow:['#ffffff','#eef6ff','#c4d8ee'],sand:['#f7dda0','#ecc67f','#cf9f5a'],grass:['#a4d47a','#7fb95c','#568f45'],moss:['#7fae8c','#5d8d72','#41695a'],water:['#d5ecfb','#8fc3ea','#5c97cc'],leaves:['#f0b545','#e08a3c','#a9572f']};
let gC=null,gX=null,gKey='',gN=0; // 静止时地面画进缓存，隔几帧才重画
function ground(dt){
  if(hover===0&&!geoMoving()){
    const h=56,y0=Math.round(cfg.H-cfg.top)-38,key=[cfg.scene,P,L,RR,cfg.top,cvW,DPR].join();
    if(!gC){gC=document.createElement('canvas');gX=gC.getContext('2d')}
    if(key!==gKey||--gN<=0){
      if(gC.width!==cvW*DPR||gC.height!==h*DPR){gC.width=cvW*DPR;gC.height=h*DPR}
      gX.setTransform(DPR,0,0,DPR,-cvX*DPR,-y0*DPR);gX.clearRect(cvX,y0,cvW,h);const m=ctx;ctx=gX;paintGround();ctx=m;gKey=key;gN=S.ground==='water'?3:8}
    ctx.drawImage(gC,cvX,y0,cvW,h);
  }else{gKey='';paintGround()}
  ripples=ripples.filter(r=>(r.l+=dt*1.8)<1);for(const r of ripples){ctx.globalAlpha=1-r.l;ctx.fillStyle='#fff';const w=2+r.l*11;ctx.fillRect(r.x-w,r.y,P*2,P);ctx.fillRect(r.x+w-P*2,r.y,P*2,P)}ctx.globalAlpha=1;
}
function paintGround(){
  const p=GP[S.ground],g=S.ground;ctx.globalAlpha=g==='water'?.86:1;
  // 列数固定，放大时整片地面跟着拉伸；起伏时逐渐放开像素网格，按物理像素移动
  const n=Math.round(cfg.dockW/P),sw=(RR-L)/n,free=Math.min(1,hover*8),snap=v=>Math.round(lerp(Math.round(v/P)*P,v,free)*2)/2;
  for(let i=1;i<n;i++){const x=Math.round((L+i*sw)*2)/2,wd=Math.round((L+(i+1)*sw)*2)/2-x,e=edge(x),k=th(x);if(k<P*.5||wd<=0)continue;
    let top=k;if(g==='water')top=k*.8+Math.sin(x*.12+t*3)*P*.35;
    if(g==='grass'||g==='moss'){const h=rnd(i>>1);top+=h<.16?P*2:h<.45?P:0}
    if(g==='leaves')top+=rnd(i>>1)<.35?P:0;
    const y=snap(e-top),hang=(g==='snow'?1+Math.max(0,Math.round(noise(i*2.3)*1.6+.6)):1)*P,b=snap(e)+hang;
    if(g==='leaves'){ctx.fillStyle=p[rnd(i>>1)*3|0];ctx.fillRect(x,y,wd,b-y);ctx.fillStyle=p[rnd(i*3+1)*3|0];ctx.fillRect(x,y+P,wd,P)}
    else{ctx.fillStyle=p[1];ctx.fillRect(x,y,wd,b-y);ctx.fillStyle=p[0];ctx.fillRect(x,y,wd,P);ctx.fillStyle=p[2];ctx.fillRect(x,b-P,wd,P);
      if(g==='sand'&&i*13%17===0)ctx.fillRect(x,y+P,P,P);if(g==='snow'&&(i*29%61)===0&&Math.sin(t*2+i)>.6){ctx.fillStyle='#8fc0f5';ctx.fillRect(x,y+P,P,P)}}
  }
  ctx.globalAlpha=1;
}

// —— 球 ——
function stepBall(b,dt){
  if(b.held){const ox=b.x,oy=b.y;b.x=lerp(b.x,mouse.x,.5);b.y=lerp(b.y,mouse.y+b.r,.5);b.vx=lerp(b.vx,(b.x-ox)/dt,.3);b.vy=lerp(b.vy,(b.y-oy)/dt,.3);b.air=true}
  else{b.vy+=700*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;const g=gy(b.x);
    if(b.x<cvX+b.r+2||b.x>cvX+cvW-b.r-2){b.x=clamp(b.x,cvX+b.r+2,cvX+cvW-b.r-2);b.vx*=-.7}
    if(b.y>=g){if(b.vy>90&&S.ground!=='water')burst(b.x,g,3,COL[cfg.scene],40);b.y=g;b.vy=b.vy>50?-b.vy*b.e:0;b.vx*=Math.exp(-dt*(cfg.scene==='snow'?1.6:.9));
      if(inside(b.x)){const sl=(gy(b.x+5)-gy(b.x-5))/10;b.vx+=clamp(sl,-1,1)*400*dt}
      else{b.out=(b.out||0)+dt;if(b.out>5){b.out=0;b.x=tx(R(.4,.7));b.y=60;b.vx=0;b.vy=0}}}
    b.rot+=b.vx*dt/b.r;
    const d=Math.hypot(mouse.x-b.x,mouse.y-(b.y-b.r)); // 鼠标划过就能踢
    if(mouse.near&&d<b.r+5&&Math.hypot(mouse.vx,mouse.vy)>140){b.vx+=clamp(mouse.vx*.25,-260,260);b.vy-=60+Math.min(160,Math.abs(mouse.vy)*.2)}
    b.vx=clamp(b.vx,-420,420);
  }
  spr(A(b.k),b.x,b.y-b.r,{mid:1,rot:Math.round(b.rot*6)/6});
}

// —— 主循环 ——
const WX=new Set(['flake','drop','leaf','seed','gust','shoot','twk']); // 属于天气、平时要变淡的粒子
function drawParts(dt){
  const base=cfg.H-cfg.top;
  parts=parts.filter(p=>{
    p.life-=dt;if(p.life<=0)return false;
    p.vy+=p.g*dt;if(p.drag){const k=Math.exp(-p.drag*dt);p.vx*=k;p.vy*=k}
    if(mouse.near&&!mouse.inDock&&'flake leaf seed drop'.includes(p.k)){const dx=p.x-mouse.x,dy=p.y-mouse.y,d=Math.hypot(dx,dy)||1;
      if(p.k==='drop'){if(d<24&&dy<0){add({x:p.x,y:p.y,vx:dx*4,vy:-R(20,50),g:260,life:.4,c:'#cfe8fa'});return false}}
      else if(d<52){const f=(1-d/52)*(cfg.scene==='wind'?700:420)*dt;p.vx+=(dx/d-dy/d*1.1)*f+mouse.vx*dt*.5;p.vy+=(dy/d+dx/d*1.1)*f+mouse.vy*dt*.5}}
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    const fade=Math.min(1,p.life/(p.max*.35),clamp(p.y/70,0,1)),k=p.k;
    ctx.globalAlpha=k!=='flake'?fade:Math.min(fade,clamp((sk()+8-(gyOr(p.x)-p.y))/26,0,1),clamp((gyOr(p.x)+14-p.y)/14,0,1),clamp((p.x-L+34)/30,0,1),clamp((RR+34-p.x)/30,0,1));if(WX.has(k))ctx.globalAlpha*=dim(p.y);const al=ctx.globalAlpha;ctx.fillStyle=p.c;
    if(k==='px'){ctx.fillRect(p.x,p.y,p.s*P,p.s*P)}
    else if(k==='flake'){p.a+=dt;p.x+=Math.sin(p.a*1.6)*9*dt;p.vy=lerp(p.vy,34,dt*.8);p.vx=lerp(p.vx,5+cfg.wind*.5,dt*.8);const s=p.s*P;
      ctx.fillStyle='#a9c6e6';if(s>P*2.5){ctx.fillRect(p.x-s/2,p.y-P/2,s,P);ctx.fillRect(p.x-P/2,p.y-s/2,P,s);ctx.fillStyle='#fff';ctx.fillRect(p.x-P/2,p.y-P/2,P,P)}else{ctx.fillRect(p.x+.6,p.y+.6,s,s);ctx.fillStyle='#fff';ctx.fillRect(p.x,p.y,s,s)}
      if(p.y>gy(p.x)){if(inside(p.x)){const i=xl(p.x)*N|0;for(let j=-2;j<3;j++)if(hs[i+j]<target(i)+1.6)hs[i+j]+=.09*p.s}return false}}
    else if(k==='drop'){ctx.fillStyle='#6fb0e4';ctx.fillRect(p.x,p.y,P*.8,P*5);ctx.fillStyle='#d3eafb';ctx.fillRect(p.x,p.y+P*4,P*.8,P*1.5);
      let g=gy(p.x);if(cfg.scene==='rain'&&!crab.held){const ux=crab.x+crab.dir*U()*6.8,uy=crab.y-U()*16,d=Math.abs(p.x-ux);if(d<U()*8)g=Math.min(g,uy-U()*4*Math.sqrt(1-(d/U()/8)**2)+U()*1.5)}
      if(p.y+P*5>g){for(let i=0;i<2;i++)add({x:p.x,y:g-1,vx:R(-36,36),vy:-R(30,70),g:300,life:.28,c:'#b5dbf5'});if(R()<.3&&Math.abs(g-gy(p.x))<1&&inside(p.x))ring(p.x,g);return false}}
    else if(k==='leaf'){p.a+=dt*5;p.vy+=Math.sin(p.a)*50*dt;const s=Math.abs(Math.cos(p.a))*P*2.4+P;ctx.fillRect(p.x-s/2,p.y,s,P*2);ctx.fillRect(p.x-s/2+P,p.y-P,s*.6,P*4);if(p.y>gy(p.x)-2){p.y=gy(p.x)-2;p.vy=-R(10,60)}}
    else if(k==='seed'){p.a+=dt*2;p.vy=lerp(p.vy,Math.sin(p.a)*9,dt);ctx.fillStyle='#fff';ctx.fillRect(p.x-P*1.5,p.y-P,P*3,P);ctx.fillRect(p.x-P*.5,p.y-P*2,P,P*3);ctx.fillStyle='#a08a66';ctx.fillRect(p.x-P*.3,p.y+P,P*.6,P*2)}
    else if(k==='gust'){ctx.globalAlpha=al*.6;ctx.fillStyle='#9fb6c4';for(let i=0;i<p.s;i+=P)ctx.fillRect(p.x-i,p.y+Math.sin((p.x-i)*.03)*4,P,P*.7)}
    else if(k==='shoot'){for(let i=0;i<16;i++){ctx.globalAlpha=al*(1-i/16);ctx.fillStyle='#ffe9a8';ctx.fillRect(p.x+i*2.4,p.y-i*.8,P,P)}}
    else if(k==='twk'){const s=Math.abs(Math.sin(p.life*4))*2;ctx.fillRect(p.x-s*P,p.y,s*2*P+P,P);ctx.fillRect(p.x,p.y-s*P,P,s*2*P+P)}
    else if(k==='heart'){['.a.a.','aaaaa','aaaaa','.aaa.','..a..'].forEach((r,j)=>[...r].forEach((q,i)=>q==='a'&&ctx.fillRect(p.x+(i-2.5)*P+Math.sin(p.life*5)*2,p.y+(j-2)*P,P+.2,P+.2)))}
    else if(k==='z'){['aaaa','..a.','.a..','aaaa'].forEach((r,j)=>[...r].forEach((q,i)=>q==='a'&&ctx.fillRect(p.x+i*P,p.y+j*P,P+.2,P+.2)))}
    else if(k==='ring'){const r=(1-p.life/p.max)*p.s;ctx.fillStyle=p.c;for(let i=0;i<22;i++){const a=i/22*TAU;ctx.fillRect(p.x+Math.cos(a)*r,p.y+Math.sin(a)*r,P,P)}}
    else if(k==='throw'){spr(A('snowball'),p.x,p.y,{mid:1,sx:.55,sy:.55});if(p.life<.06){hot=Math.max(hot,t+.9);burst(p.x,p.y,24,COL.snow,130);add({x:p.x,y:p.y,life:.4,k:'ring',s:30,c:'#b9d2ee'})}}
    return p.x>-60&&p.x<cfg.W+80&&p.y<cfg.H+10;
  });ctx.globalAlpha=1;
}
function drawBolts(dt){
  flash=Math.max(0,flash-dt*3.4);
  if(flash>0){ // 只照亮落雷附近，并且整团都在画布内：范围小、没有硬边，也不和系统的窗口动画抢资源
    const y=cfg.H-cfg.top-sk()*.6,r=Math.min(sk()*1.7,y,Math.max(50,Math.min(flashX-cvX,cvX+cvW-flashX)));glow(flashX,y,r,'205,220,255',flash*.5)}
  bolts=bolts.filter(b=>(b.l-=dt)>0);
  for(const b of bolts){if(Math.floor(b.l*30)%3===0)continue;ctx.globalAlpha=b.a;for(const[w,c]of[[7,'rgba(150,185,255,.4)'],[3,'#ffe45c'],[1.4,'#fff']]){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.lineJoin='miter';for(const q of[b.pts,...b.br]){ctx.beginPath();q.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke()}}}
  ctx.globalAlpha=1;
}
let trail=0;
function mouseFx(dt){
  const sp=Math.hypot(mouse.vx,mouse.vy);mouse.still=sp>3?0:mouse.still+dt;
  if(!mouse.near||mouse.inDock||veil<.6){trail=0;return} trail+=sp*dt; const s=cfg.scene,x=mouse.x,y=mouse.y;
  while(trail>11){trail-=11;const o={x:x+R(-4,4),y:y+R(-4,4),vx:R(-14,14),vy:R(-14,14),life:R(.4,.9)};
    if(s==='thunder'){const a=R(TAU),r=R(8,20);add({...o,x:x+Math.cos(a)*r,y:y+Math.sin(a)*r,c:pick(COL.thunder),life:.22,s:2})}
    else if(s==='fog')fogHoles.push({x,y,r:46,l:1.5});
    else if(s==='wind'){if(R()<.5)leaf(x,y,mouse.vx*.3,mouse.vy*.3)}
    else if(s==='snow'||s==='night'||s==='sunny')add({...o,k:'twk',c:pick(s==='snow'?['#a9c9ee','#fff']:['#ffd34d','#fff3c0'])});
    else add({...o,g:s==='rain'?200:0,c:pick(COL[s])})}
  if(inside(x)&&y>gy(x)-3&&y<edge(x)+4&&sp>30){ // 扫雪 / 拨水
    const i=xl(x)*N|0;for(let j=-5;j<=5;j++)if(hs[i+j]>1.2&&(S.ground==='snow'||S.ground==='sand'))hs[i+j]-=.5*(1-Math.abs(j)/6);
    if(R()<.5)add({x,y:gy(x),vx:mouse.vx*.18+R(-20,20),vy:-R(30,90),g:240,life:.6,s:2,c:pick(COL[s])});if(S.ground==='water'&&R()<.3)ring(x,gy(x))}
}
function hit(x,y){
  const u=U();if(Math.abs(x-crab.x)<u*8.5&&y<crab.y+3&&y>crab.y-u*13)return crab;
  for(const m of minis)if(Math.abs(x-m.x)<u*5&&y<m.y+2&&y>m.y-u*7)return m;
  for(const b of balls)if(Math.hypot(x-b.x,y-b.y+b.r)<b.r+3)return b;
  for(const p of props){const[w,h]=psize(p);if(Math.abs(x-p.x)<w*P*.42&&y<p.y&&y>p.y-h*P*.95)return p}
  if(sunPos&&veil>.6&&Math.hypot(x-sunPos[0],y-sunPos[1])<14&&(cfg.scene==='sunny'||cfg.scene==='night'))return{sun:1};
  return null;
}
function clickSky(x,y){
  const s=cfg.scene;add({x,y,life:.5,k:'ring',s:24,c:COL[s][2]});
  if(s==='snow'){const T=.42,x0=crab.x+Math.sign(x-crab.x||1)*U()*7,y0=crab.y-U()*7,G=700;crab.dir=Math.sign(x-crab.x)||1;crab.st='wave';crab.arm=1;crab.tm=.7;crab.sqv=3;add({x:x0,y:y0,vx:(x-x0)/T,vy:(y-y0)/T-G*T/2,g:G,life:T+.05,k:'throw'})}
  else if(s==='thunder')zap(x,y);
  else if(s==='wind'){gust=1.6;for(let i=0;i<26*cfg.fx;i++)leaf(x+R(-20,20),y+R(-15,15),R(60,260),R(-90,40))}
  else if(s==='fog'){fogHoles.push({x,y,r:130,l:3.2});burst(x,y,14,COL.fog,90,{g:0})}
  else if(s==='night'){for(let j=0;j<2;j++){const c=pick(['#ff9fb2','#ffd34d','#8fd3f5','#b9a6ff','#9fe08a']);for(let i=0;i<26*cfg.fx;i++){const a=i/26*TAU,v=(j?55:105)*R(.85,1.1);add({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,g:60,drag:1.8,life:R(.7,1.3),c,s:j?1:2})}}crab.happy=1.2}
  else{burst(x,y,20,COL[s],120);if(s==='cloudy')for(const c of clouds)if(Math.hypot(c.x-x,c.y-y)<50)c.p=1;if(s==='cloudy')for(let i=0;i<8;i++)add({x,y,vx:R(-60,70),vy:R(-60,20),drag:1,life:4,k:'seed',a:R(TAU)});if(s==='rain'&&inside(x))ring(x,gy(x))}
}
let grab=null,downAt=0,downX=0,downY=0,lastClick=0;
function down(x,y){
  const n=new Set(parts);press(x,y);
  let l=.9;for(const p of parts)if(!n.has(p))l=Math.max(l,p.life);hot=Math.max(hot,t+Math.min(l,2.5)); // 特效播完之前保持满帧，中途降帧会像卡了一下
}
function press(x,y){
  mouse.x=x;mouse.y=y;mouse.down=true;mouse.still=0;const h=hit(x,y);downAt=t;downX=x;downY=y;
  if(!h){if(y<edge(x)-1||!inside(x))clickSky(x,y);return}
  if(h.sun){burst(...sunPos,30,COL[cfg.scene],150,{g:0});crab.happy=2;return}
  if(h===crab||h.lead||h.r){grab=h;return}
  poke(h);
}
function up(){
  mouse.down=false;const h=grab;grab=null;if(!h)return;const tap=t-downAt<.3&&Math.hypot(mouse.x-downX,mouse.y-downY)<6;h.held=false;
  if(!tap){h.vx=clamp(h.vx,-520,520);h.vy=clamp(h.vy,-620,500);return}
  if(h.r){h.vx+=(h.x-mouse.x)*14+R(-40,40);h.vy=-230;burst(h.x,h.y-h.r,8,COL[cfg.scene]);return}
  h.happy=1.4;h.st=h.lead?'follow':'dance';h.tm=1.5;hop(h,270);burst(h.x,h.y-U()*6,14,COL[cfg.scene],110);
  for(let i=0;i<3;i++)add({x:h.x+R(-16,16),y:h.y-U()*20*(h.scale||1),vx:R(-12,12),vy:-R(60,90),drag:1,life:1.2,k:'heart',c:pick(['#ff7d8f','#ff5d73'])});
  if(h===crab&&t-lastClick<.45&&minis.length<5)mini(crab.x,crab.y-U()*10);lastClick=t;
}
function frame(dt){
  t+=dt;
  mouse.vx=lerp(mouse.vx,(mouse.x-mouse.px)/dt,.4);mouse.vy=lerp(mouse.vy,(mouse.y-mouse.py)/dt,.4);if(mouse.px<-900)mouse.vx=mouse.vy=0;mouse.px=mouse.x;mouse.py=mouse.y;
  mouse.near=mouse.x>cvX&&mouse.x<cvX+cvW&&mouse.y>cfg.H-cfg.top-reach()&&mouse.y<cfg.H;
  // 临界阻尼弹簧：起步和收尾都没有顿挫，也不会过冲
  {const w=21,to=mouse.inDock&&cfg.mag?1:0,e=hover-to,q=(hoverV+w*e)*dt,k=Math.exp(-w*dt);hoverV=(hoverV-w*q)*k;hover=to+(e+q)*k;
    if(!to&&hover<.0005&&Math.abs(hoverV)<.01)hover=hoverV=0}
  if(mouse.inDock)hoverX=hover<.03?mouse.x:lerp(hoverX,mouse.x,1-Math.exp(-dt*70));
  {for(const q of GK)if(goal[q]!==undefined){const k=1-Math.exp(-dt*(glide&&q==='top'?14:45)),e=goal[q]-cfg[q];if(q==='top'&&!e)glide=false;cfg[q]=Math.abs(e)<.05?goal[q]:cfg[q]+e*k}}
  const riders=[crab,...minis,...balls];for(const o of riders)o.k0=!o.held&&inside(o.x)&&o.y>gy(o.x)-3?xt(o.x):null;
  ledge();for(const o of riders)if(o.k0!=null)o.x=tx(o.k0);
  if(grab&&!grab.held&&Math.hypot(mouse.x-downX,mouse.y-downY)>5)grab.held=true;
  if(grab===crab&&crab.held)crab.st='idle';
  const h=grab||(mouse.near&&!mouse.inDock?hit(mouse.x,mouse.y):null);
  if(!!h!==!!hitNow){native?.postMessage({hit:!!h});cv.style.cursor=h?'grab':''}hitNow=h;
  if(h&&(h===crab||h.lead)&&!h.held){const s=Math.hypot(mouse.vx,mouse.vy);h.pet+=s*dt;if(h.pet>70){h.pet=0;h.happy=1;if(h.st!=='follow'){h.st='idle';h.tm=1.6}add({x:h.x+R(-10,10),y:h.y-U()*17*h.scale,vx:R(-8,8),vy:-R(20,36),life:1.3,k:'heart',c:'#ff7d8f'})}}
  if(!h||!('k'in h))lastP=null;else if(h!==lastP&&h.wv!==undefined){lastP=h;h.wv+=2.5}
  setVeil(dt,mouse.inDock||!!h);mouseFx(dt);
  fit();ctx.setTransform(DPR,0,0,DPR,-cvX*DPR,0);ctx.clearRect(cvX,0,cvW,cfg.H);ctx.imageSmoothingEnabled=false;
  shake=Math.max(0,shake-dt*9);if(shake)ctx.translate(0,Math.sin(t*55)*shake*.4); // 顺滑地震一下；逐帧随机抖看起来像卡顿
  sky(dt);weather(dt);
  for(const p of props)drawProp(p,dt);
  for(const b of balls)stepBall(b,dt);
  minis=minis.filter(m=>(m.life-=dt)>0||(burst(m.x,m.y-6,14,COL[cfg.scene]),false));
  for(const m of minis){stepCrab(m,dt);if(!m.air&&!m.held&&m.st!=='climb')m.st='follow';drawCrab(m)}
  stepCrab(crab,dt);drawCrab(crab);
  ground(dt);drawParts(dt);ctx.imageSmoothingEnabled=true;fog(dt);drawBolts(dt);
}
let lastP=null,DPR=0,last=0;
// 开销主要来自每一帧的上屏，而不是绘制，所以没人理它时要少出帧：先降到约 24 帧，45 秒后约 15 帧
let fps=0,fpsN=0,fpsT=0,raf=0,nap=0,away=0;
const wake=()=>{if(nap){clearTimeout(nap);nap=0}if(!raf)raf=requestAnimationFrame(loop)};
const busy=()=>(mouse.near||mouse.inDock)&&mouse.still<.6||Math.abs(hoverV)>.01||geoMoving()||crab.air||crab.held||flash>0||t<hot||Math.abs(veilTo-veil)>.04||minis.some(m=>m.air||m.held)||balls.some(b=>b.held||Math.abs(b.vx)>30||b.vy);
function loop(n){
  raf=0;if(paused||!S){last=0;return} // 恢复时由 wake 重新启动
  const dt=last?clamp((n-last)/1000,.001,.04):.016;last=n;frame(dt);away=busy()||mouse.near?0:away+dt;
  fpsN++;if(n-fpsT>1000){fps=Math.round(fpsN*1000/(n-fpsT));fpsN=0;fpsT=n}
  if(busy())wake();else nap=setTimeout(()=>{nap=0;wake()},away>45?62:40);
}
let cvX=0,cvW=0,cvH=0; // 画布只盖住程序坞附近，不用整屏宽
function fit(){
  const need=cfg.dockW+2*((cfg.mag?(cfg.large-cfg.tile)*1.95:0)+80),w=Math.min(cfg.W,Math.ceil(need/200)*200),d=Math.max(2,window.devicePixelRatio||1);
  if(d===DPR&&cvH===cfg.H&&cvW<=cfg.W&&(w===cvW||w<cvW&&(hover>0||geoMoving())))return;
  DPR=d;cvW=w;cvH=cfg.H;cvX=Math.round(clamp(cfg.dockX+cfg.dockW/2-w/2,0,cfg.W-w));
  cv.width=w*DPR;cv.height=cvH*DPR;cv.style.left=cvX+'px';cv.style.width=w+'px';cv.style.height=cvH+'px';gKey='';
}
const geoMoving=()=>GK.some(q=>goal[q]!==undefined&&goal[q]!==cfg[q]);
function build(){
  S=SCENES[cfg.scene];P=cfg.u/2;ledge();parts=[];bolts=[];ripples=[];fogHoles=[];sunPos=null;gust=0;lively=4; // 刚换天气时先完整亮相几秒
  for(let i=0;i<N;i++)hs[i]=target(i)*(S.ground==='snow'?.75:1);
  props=S.props().map(([k,q,...a])=>({k,t:q,a,w:0,wv:R(3,7),cd:0,h:0,hv:0,x:tx(q),y:0}));
  balls=S.ball?[{k:S.ball,x:tx(.68),y:cfg.H-cfg.top-70,vx:R(-30,30),vy:0,rot:0,r:A(S.ball).width*P/2,e:S.ball==='snowball'?.3:.62}]:[];
  const base=cfg.H-cfg.top;
  clouds=S.clouds?Array.from({length:S.clouds[3]},(_,i)=>({x:cfg.dockX+(i+.5)*cfg.dockW/S.clouds[3]+R(-12,12),y:base-sk()-R(0,U()*3),base,v:R(3,8),z:R(.8,1.15),b:R(9),p:0})):[];
  flies=cfg.scene==='night'?Array.from({length:9},(_,i)=>({x:tx(R()),y:base-30,hx:tx((i+.5)/9),b:R(TAU)})):[];
}
const GK=['dockX','dockW','top','tile'],goal={};let glide=false; // 程序坞自动弹出、收起时，地面跟着缓缓升降
window.Clawd={
  SCENES,cfg,crab,frame,
  config(o){o={...o};const c=Object.keys(o).some(k=>['scene','u','festive'].includes(k)&&o[k]!==cfg[k])||!S,sz=o.W!==undefined&&(o.W!==cfg.W||o.H!==cfg.H)||!S;
    if(S&&o.top!==undefined&&Math.abs(o.top-cfg.top)>20)glide=true;for(const q of GK)if(o[q]!==undefined){goal[q]=o[q];if(S)delete o[q]}Object.assign(cfg,o);if(sz)cvW=0;wake();if(!S||c){const first=!S;build();if(first){crab.x=tx(.5);crab.y=30;crab.air=true}else{hop(crab,220);crab.happy=1;burst(crab.x,crab.y-U()*6,26,COL[cfg.scene],140)}}},
  mouse(x,y,d){mouse.x=x;mouse.y=y;mouse.inDock=!!d;if(d||y>cfg.H-cfg.top-reach()&&x>cvX&&x<cvX+cvW||hover>0){mouse.still=0;wake()}}, down(x,y){down(x,y);wake()},up(){up();wake()},
  pause(b){paused=b;if(!b)wake()}, wake, mini(){mini(crab.x,crab.y-20)}, state:()=>({fps,top:cfg.top,scene:cfg.scene,x:crab.x,y:crab.y,st:crab.st,parts:parts.length,veil,hover,L,RR,t}),
};
wake();native?.postMessage({ready:true});
})();
