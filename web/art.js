// 像素美术：全部由代码栅格化，1 格 = P 点
const C = { clawd:'#D97757', clawdLo:'#BF6243', ink:'#1F1A18' };
function mk(w,h,fn){
  const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d');
  const o={
    r(x,y,w,h,col){g.fillStyle=col;g.fillRect(x,y,w,h);return o},
    clr(x,y,w,h){g.clearRect(x,y,w,h);return o},
    disc(cx,cy,r,col,lo,hi){ // 带左上受光的圆
      for(let y=Math.floor(cy-r);y<=cy+r;y++)for(let x=Math.floor(cx-r);x<=cx+r;x++){
        const dx=x+.5-cx,dy=y+.5-cy; if(dx*dx+dy*dy>r*r)continue;
        const s=(dx+dy*1.3)/r; g.fillStyle=lo&&s>.72?lo:hi&&s<-.95?hi:col; g.fillRect(x,y,1,1);} return o},
    tri(cx,y,h,half,col,lo){for(let i=0;i<h;i++){const k=Math.round(half*(i+1)/h);
        o.r(cx-k,y+i,k*2+1,1,col); if(lo)o.r(cx+Math.ceil(k*.4),y+i,k-Math.ceil(k*.4)+1,1,lo);}return o},
    map(x,y,rows,pal){rows.forEach((s,j)=>[...s].forEach((ch,i)=>{if(pal[ch])o.r(x+i,y+j,1,1,pal[ch])}));return o}
  };
  fn(o); return c;
}
const ART = {
  // —— 雪 ——
  pine(lights){return mk(27,36,o=>{
    o.r(12,31,3,5,'#7a4b34');
    o.tri(13,4,10,6,'#3f8f63','#2f7350').tri(13,10,11,9,'#3f8f63','#2f7350').tri(13,18,13,12,'#3f8f63','#2f7350');
    [[9,13],[6,20],[2,30],[17,20],[20,30],[11,7]].forEach(([x,y])=>o.r(x,y,4,1,'#fff').r(x+1,y-1,2,1,'#eaf4ff'));
    if(lights)o.r(12,1,3,3,'#ffd34d').r(13,0,1,5,'#ffd34d').r(11,2,5,1,'#ffd34d');
    else o.r(12,3,3,2,'#fff');
  })},
  pineLights:[[13,9],[10,12],[16,14],[8,17],[13,18],[18,20],[6,25],[11,25],[16,26],[20,28],[9,29],[14,30]],
  snowBody:()=>mk(20,20,o=>{o.disc(10,13,7,'#fbfdff','#c6d9ef','#ffffff');
    o.r(9,10,1,1,'#33405a').r(9,13,1,1,'#33405a').r(0,8,4,1,'#8a5a3c').r(1,7,1,1,'#8a5a3c').r(16,8,4,1,'#8a5a3c').r(18,7,1,1,'#8a5a3c')}),
  snowHead:()=>mk(16,17,o=>{o.disc(8,10,5,'#fbfdff','#c6d9ef','#ffffff');
    o.r(6,8,1,2,'#27304a').r(10,8,1,2,'#27304a').r(8,10,4,1,'#f08a3c').r(5,11,1,1,'#f5b3ab');
    o.r(4,3,8,3,'#3a62a8').r(5,2,6,1,'#3a62a8').r(3,5,10,2,'#e9f0fb').r(7,0,2,2,'#e9f0fb').r(4,15,9,2,'#d8483f').r(10,15,2,2,'#b53932')}),
  gift:(a,b)=>mk(11,11,o=>{o.r(0,4,11,7,a).r(0,3,11,2,a).r(5,3,2,8,b).r(0,5,11,1,'#0002').r(3,1,2,2,b).r(7,1,2,2,b).r(5,2,2,1,b)}),
  snowball:()=>mk(13,13,o=>o.disc(6.5,6.5,6,'#f7fbff','#bdd3ec','#ffffff')),
  // —— 沙滩 ——
  parasol:()=>mk(33,34,o=>{o.r(16,4,1,30,'#f3efe6').r(17,4,1,30,'#cbbfa8');
    for(let x=0;x<33;x++){const d=(x-16)/16.5,h=Math.sqrt(1-d*d)*12;const k=Math.floor((x+1)/5.5)%2;
      o.r(x,14-Math.round(h),1,Math.round(h)+(x%6<3?1:0),k?'#fffaf0':'#ef5f57'); if(x>24)o.r(x,14-Math.round(h),1,Math.round(h),'#0001')}
    o.r(16,0,2,3,'#ffd34d')}),
  castle:()=>mk(23,19,o=>{const s='#e8c07a',d='#cb9b55';
    o.r(2,9,19,10,s).r(2,17,19,2,d).r(0,5,6,14,s).r(17,5,6,14,s).r(8,4,7,8,s);
    [0,2,4,17,19,21].forEach(x=>o.r(x,4,1,1,s));[8,10,12,14].forEach(x=>o.r(x,3,1,1,s));
    o.r(5,6,1,13,d).r(22,6,1,13,d).r(10,13,3,6,'#8f6435').r(2,8,1,2,'#8f6435').r(19,8,1,2,'#8f6435').r(11,6,1,2,'#8f6435').r(11,0,1,4,'#7a5a3a').r(12,0,4,2,'#3aa6d8')}),
  ball:()=>mk(13,13,o=>{for(let y=0;y<13;y++)for(let x=0;x<13;x++){const dx=x-6,dy=y-6;if(dx*dx+dy*dy>40)continue;
    const k=Math.floor((Math.atan2(dy,dx)+Math.PI)/(Math.PI/3))%6;o.r(x,y,1,1,['#ef5f57','#fffaf0','#3aa6d8','#fffaf0','#ffc83d','#fffaf0'][k])}o.r(6,6,1,1,'#fff')}),
  star:()=>mk(9,8,o=>o.map(0,0,['....a....','...aaa...','aaaabaaaa','.aabaaba.','..aabaa..','..aaaaa..','.aaa.aaa.','.a.....a.'],{a:'#f58b5c',b:'#ffc39f'})),
  sun:()=>mk(23,23,o=>{o.disc(11.5,11.5,7.5,'#ffcf45','#f9ab2e','#ffe58c');o.r(8,10,1,2,C.ink).r(14,10,1,2,C.ink).r(10,14,3,1,C.ink).r(9,13,1,1,C.ink).r(13,13,1,1,C.ink).r(7,13,1,1,'#f58b5c').r(15,13,1,1,'#f58b5c')}),
  // —— 晴夜 ——
  moon:()=>mk(19,19,o=>{o.disc(9.5,9.5,8.5,'#ffe9a8','#f1cc78','#fff6d6');
    for(let y=0;y<19;y++)for(let x=0;x<19;x++){const a=x+.5-13.5,b=y+.5-7;if(a*a+b*b<48)o.clr(x,y,1,1)}}),
  tent:()=>mk(33,22,o=>{for(let i=0;i<20;i++){const k=Math.round(i*.8);o.r(16-k,2+i,k*2+1,1,i%7<1?'#4c8a83':'#5fa79d');}
    for(let i=0;i<15;i++){const k=Math.round(i*.42);o.r(16-k,7+i,k*2+1,1,i<3?'#ffce73':'#ffdf9c')}
    o.r(16,0,1,3,'#7a4b34').r(17,0,4,2,'#ef5f57').r(16,8,1,14,'#d79f4e')}),
  logs:()=>mk(17,6,o=>o.r(1,3,15,3,'#7a4b34').r(3,1,11,3,'#94603f').r(1,3,2,3,'#d3a273').r(14,3,2,3,'#d3a273').r(0,5,2,1,'#6d6a70').r(15,5,2,1,'#6d6a70')),
  // —— 草地 ——
  flower:(p,q)=>mk(7,12,o=>o.r(3,5,1,7,'#4e9a4a').r(4,8,2,1,'#4e9a4a').r(1,9,2,1,'#4e9a4a').r(2,0,3,7,p).r(0,2,7,3,p).r(2,2,3,3,q)),
  mill:()=>mk(17,30,o=>{for(let i=0;i<22;i++){const k=3+Math.round(i*.18);o.r(8-k,8+i,k*2+1,1,'#fbf4e6').r(8+k-1,8+i,2,1,'#dfd0b8')}
    o.tri(8,1,7,6,'#d8604f','#b84a3c').r(7,23,3,7,'#8a5a3c').r(7,14,3,3,'#6fb1d6')}),
  blade:()=>mk(5,15,o=>o.r(2,0,1,15,'#8a5a3c').r(0,1,4,10,'#fffdf5').r(0,1,4,1,'#cfbfa4').r(0,5,4,1,'#e5d8c0').r(2,1,1,11,'#a9764f')),
  football:()=>mk(11,11,o=>o.disc(5.5,5.5,5,'#fff','#cfd6e2').r(4,4,3,3,'#333a4a').r(1,3,1,2,'#333a4a').r(9,3,1,2,'#333a4a').r(3,9,2,1,'#333a4a').r(7,9,1,1,'#333a4a')),
  cloud:(a,b,h)=>mk(42,19,o=>{[[9,12,6],[17,8,7.5],[27,8,6.5],[34,12,5.5]].forEach(([x,y,r])=>{o.disc(x,y,r,h);});[[9,13,6],[17,9.5,7.5],[27,9.5,6.5],[34,13,5.5]].forEach(([x,y,r])=>o.disc(x,y,r-.4,a));o.r(8,11,27,6,a).r(5,16,32,2,b).r(8,18,27,1,b)}),
  // —— 雨 ——
  mush:()=>mk(15,14,o=>{o.r(5,7,5,7,'#fbf0df').r(9,7,1,7,'#dcc9ae');for(let i=0;i<7;i++){const k=[3,5,6,7,7,7,6][i];o.r(7-k,i,k*2+1,1,'#e0503f')}o.r(3,2,2,2,'#fff').r(9,1,2,2,'#fff').r(11,4,2,2,'#fff').r(6,4,2,1,'#fff')}),
  frog:()=>mk(14,11,o=>o.r(2,3,10,7,'#6fbf5a').r(1,6,12,4,'#6fbf5a').r(2,1,3,3,'#6fbf5a').r(9,1,3,3,'#6fbf5a').r(3,1,1,2,C.ink).r(10,1,1,2,C.ink).r(4,8,6,2,'#d8efb2').r(4,6,6,1,'#3f8a3c').r(0,9,4,2,'#58a647').r(10,9,4,2,'#58a647')),
  boat:()=>mk(19,13,o=>{for(let i=0;i<7;i++)o.r(9-i,i,i+1,1,'#fff').r(10,i,i,1,'#d5dff0');o.r(0,7,19,1,'#fff');for(let i=0;i<5;i++)o.r(1+i,8+i,17-i*2,1,i<2?'#f4f8ff':'#d5dff0')}),
  // —— 雷 ——
  rod:()=>mk(15,36,o=>{o.r(7,2,1,30,'#9aa3b8').r(8,2,1,30,'#6d768d').r(6,0,4,3,'#ffd34d');
    for(let i=0;i<4;i++)o.r(5-i%2,9+i*6,6+i%2*2,2,'#c9744d');o.r(2,31,11,5,'#59627a').r(2,31,11,1,'#7d88a3').r(6,32,2,2,'#ffd34d').r(7,33,2,2,'#ffd34d')}),
  crate:()=>mk(13,15,o=>o.r(0,2,13,13,'#3f485e').r(4,0,2,2,'#c4ccdc').r(8,0,2,2,'#c4ccdc').r(0,2,13,3,'#ffce3d').map(4,6,['..aa.','.aa..','aaaa.','..aa.','.aa..','.a...'],{a:'#ffce3d'})),
  // —— 雾 ——
  lamp:()=>mk(13,36,o=>o.r(6,10,2,24,'#4b5468').r(3,33,8,3,'#3a4256').r(2,2,10,2,'#3a4256').r(5,0,4,2,'#3a4256').r(3,4,8,7,'#ffe08a').r(5,5,4,5,'#fff6cf').r(2,11,10,1,'#3a4256')),
  sign:()=>mk(19,19,o=>o.r(8,5,2,14,'#7a4b34').r(1,2,15,7,'#b98052').r(16,3,2,5,'#b98052').r(18,4,1,3,'#b98052').r(1,8,16,1,'#94603f').r(4,5,9,1,'#6b4129')),
  bush:()=>mk(23,13,o=>{[[6,8,5.5],[12,6,6],[18,8,5]].forEach(([x,y,r])=>o.disc(x,y,r,'#6d9a86','#4e7a68','#8fb8a4'));o.r(2,10,19,3,'#6d9a86').r(9,6,1,1,'#e87d74').r(14,8,1,1,'#e87d74').r(5,9,1,1,'#e87d74')}),
  // —— 风 ——
  tree:()=>mk(33,36,o=>{o.r(15,18,3,18,'#7a4b34').r(18,18,1,18,'#5f3826').r(10,20,5,1,'#7a4b34').r(18,22,5,1,'#7a4b34');
    [[9,13,7],[17,8,8],[25,14,7],[17,16,7]].forEach(([x,y,r])=>o.disc(x,y,r,'#e08a3c','#c0662c','#f4b45a'))}),
  pile:()=>mk(25,10,o=>{for(let x=0;x<25;x++){const h=Math.round(Math.sin((x+1)/26*Math.PI)*8+(x*7%3)-1);for(let y=0;y<h;y++)o.r(x,9-y,1,1,['#e08a3c','#c8553a','#f0b545','#b86a34'][(x*5+y*3+(x*y)%4)%4])}}),
};
