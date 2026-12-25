// 原生应用里的迷你画布：把绘图指令记进一段共享内存（CMD），由 Stage.swift 一次画完。浏览器预览不用它
'use strict';
var window=globalThis;
(() => {
let n=0,ids=0,target=-1; const MAX=CMD.length-64;
const flush=()=>{if(n){__exec(n);n=0}target=-1}; // 每批都重新指明画布：屏幕那块上屏后要换新缓冲
const colors=new Map();
function color(s){ // → [0xRRGGBB, 透明度]
  let c=colors.get(s);if(c)return c;let m;
  if(m=/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s)){let h=m[1];if(h.length<5)h=[...h].map(x=>x+x).join('');c=[parseInt(h.slice(0,6),16),h.length>6?parseInt(h.slice(6),16)/255:1]}
  else if(m=/^rgba?\(([^)]+)\)$/.exec(s)){const v=m[1].split(',').map(Number);c=[v[0]<<16|v[1]<<8|v[2],v[3]===undefined?1:v[3]]}
  if(!c||c.some(Number.isNaN))throw new Error('不认识的颜色 '+s);
  if(colors.size>2000)colors.clear();colors.set(s,c);return c;
}
class Grad{constructor(x,y,r){this.x=x;this.y=y;this.r=r;this.s=[]}addColorStop(o,c){this.s.push([o,...color(c)])}}
const fresh=()=>({m:[1,0,0,1,0,0],globalAlpha:1,fillStyle:'#000',strokeStyle:'#000',lineWidth:1,lineJoin:'miter',imageSmoothingEnabled:true,globalCompositeOperation:'source-over'});
const KEYS=Object.keys(fresh());
class Ctx{
  constructor(c){this.canvas=c;this.st=[];this.path=[];this.dirty=true;Object.assign(this,fresh())}
  reset(){this.st=[];this.path=[];this.dirty=true;Object.assign(this,fresh())}
  // 每条绘图指令之前：切换画布、更新坐标变换
  on(){if(n>MAX)flush();const c=this.canvas;if(target!==c.id){target=c.id;CMD[n++]=1;CMD[n++]=c.id;this.dirty=true}
    if(this.dirty){this.dirty=false;CMD[n++]=2;const m=this.m;for(let i=0;i<6;i++)CMD[n++]=m[i]}}
  save(){const o={};for(const k of KEYS)o[k]=this[k];this.st.push(o)}
  restore(){const o=this.st.pop();if(o){Object.assign(this,o);this.dirty=true}}
  setTransform(a,b,c,d,e,f){this.m=[a,b,c,d,e,f];this.dirty=true}
  mul(a,b,c,d,e,f){const m=this.m;this.m=[m[0]*a+m[2]*b,m[1]*a+m[3]*b,m[0]*c+m[2]*d,m[1]*c+m[3]*d,m[0]*e+m[2]*f+m[4],m[1]*e+m[3]*f+m[5]];this.dirty=true}
  translate(x,y){this.mul(1,0,0,1,x,y)} scale(x,y){this.mul(x,0,0,y,0,0)} rotate(a){const c=Math.cos(a),s=Math.sin(a);this.mul(c,s,-s,c,0,0)}
  clearRect(x,y,w,h){this.on();CMD[n++]=3;CMD[n++]=x;CMD[n++]=y;CMD[n++]=w;CMD[n++]=h}
  fillRect(x,y,w,h){
    const f=this.fillStyle,a=this.globalAlpha,out=this.globalCompositeOperation==='destination-out'?1:0;if(a<=0)return;this.on();
    if(f instanceof Grad){CMD[n++]=5;CMD[n++]=x;CMD[n++]=y;CMD[n++]=w;CMD[n++]=h;CMD[n++]=a;CMD[n++]=out;CMD[n++]=f.x;CMD[n++]=f.y;CMD[n++]=f.r;CMD[n++]=f.s.length;for(const s of f.s){CMD[n++]=s[0];CMD[n++]=s[1];CMD[n++]=s[2]}return}
    const c=color(f);CMD[n++]=4;CMD[n++]=x;CMD[n++]=y;CMD[n++]=w;CMD[n++]=h;CMD[n++]=c[0];CMD[n++]=c[1]*a;CMD[n++]=out;
  }
  drawImage(im,x,y,w=im.width,h=im.height){if(this.globalAlpha<=0)return;this.on();CMD[n++]=6;CMD[n++]=im.id;CMD[n++]=x;CMD[n++]=y;CMD[n++]=w;CMD[n++]=h;CMD[n++]=this.globalAlpha;CMD[n++]=this.imageSmoothingEnabled?1:0;CMD[n++]=this.globalCompositeOperation==='destination-out'?1:0}
  createRadialGradient(x0,y0,r0,x,y,r){return new Grad(x,y,r)} // 只用到同心、从 0 开始的渐变
  beginPath(){this.path=[]} moveTo(x,y){this.path.push(x,y)} lineTo(x,y){this.path.push(x,y)}
  stroke(){const p=this.path,c=color(this.strokeStyle);if(p.length<4)return;this.on();if(n+p.length>MAX)flush();CMD[n++]=7;CMD[n++]=c[0];CMD[n++]=c[1]*this.globalAlpha;CMD[n++]=this.lineWidth;CMD[n++]=p.length/2;for(const v of p)CMD[n++]=v}
}
class Canvas{
  constructor(){this.id=ids++;this.w=300;this.h=150;this.style={};this.g=null;this.size()}
  size(){if(n>MAX)flush();CMD[n++]=8;CMD[n++]=this.id;CMD[n++]=this.w;CMD[n++]=this.h;target=-1;this.g?.reset()}
  get width(){return this.w} set width(v){this.w=Math.floor(v);this.size()}
  get height(){return this.h} set height(v){this.h=Math.floor(v);this.size()}
  getContext(){return this.g??=new Ctx(this)}
}
const main=new Canvas(); // 编号 0 就是屏幕上的那块
globalThis.document={getElementById:()=>main,createElement:()=>new Canvas()};
globalThis.webkit={messageHandlers:{clawd:{postMessage:o=>__post(o)}}};
let raf=null,timers=new Map(),tid=0;
globalThis.requestAnimationFrame=f=>{raf=f;__raf();return 1};
globalThis.setTimeout=(f,ms)=>{timers.set(++tid,f);__timer(tid,ms||0);return tid};
globalThis.clearTimeout=i=>{timers.delete(i)};
globalThis.__fire=i=>{const f=timers.get(i);timers.delete(i);f?.()};
globalThis.__tick=ms=>{const f=raf;raf=null;try{f?.(ms)}finally{flush()}return raf!==null};
globalThis.__flush=flush;
globalThis.__left=()=>parseFloat(main.style.left)||0;
})();
