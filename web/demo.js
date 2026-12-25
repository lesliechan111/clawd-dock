// 浏览器预览：模拟一个程序坞。原生应用里不会运行
if(!window.webkit?.messageHandlers?.clawd){
  const q=new URLSearchParams(location.search);document.body.classList.add('demo');
  const D={tile:21,n:20,W:0},mock=document.getElementById('mock'),bar=document.getElementById('bar');
  const cols=['#58b4f5','#8a8f9a','#f4f4f6','#f4f4f6','#e9ecff','#f4f4f6','#f4f4f6','#22242a','#f7f7f7','#5b6cf0','#2b2320','#fff','#ffd75e','#3ecf62','#fff','#f7f7f7','#3b9bf2','#20c997','#fff','#d3d6dd'];
  cols.forEach(c=>{const i=document.createElement('i');i.style.background=c;mock.append(i)});
  const u=+q.get('u')||3;
  const fit=()=>{const W=innerWidth,w=493;Clawd.config({W,H:300,dockX:(W-w)/2,dockW:w,top:39,u,scene:Clawd.cfg.scene})};
  const set=s=>{Clawd.config({scene:s});document.body.classList.toggle('dark',['night','thunder'].includes(s));[...bar.children].forEach(b=>b.classList.toggle('on',b.dataset.s===s))};
  for(const[k,s]of Object.entries(Clawd.SCENES)){const b=document.createElement('button');b.textContent=s.name;b.dataset.s=k;b.onclick=()=>set(k);bar.append(b)}
  fit();set(q.get('s')||'snow');addEventListener('resize',fit);
  const y0=()=>innerHeight-300;
  addEventListener('mousemove',e=>Clawd.mouse(e.clientX,e.clientY-y0(),e.clientY>innerHeight-39&&Math.abs(e.clientX-innerWidth/2)<250));
  addEventListener('mousedown',e=>{if(e.target.tagName!=='BUTTON'&&e.clientY>y0())Clawd.down(e.clientX,e.clientY-y0())});addEventListener('mouseup',()=>Clawd.up());
  const lay=()=>{requestAnimationFrame(lay);const s=Clawd.state(),t=21,dx=(innerWidth-493)/2,k=(s.RR-s.L)/493;mock.style.left=s.L+'px';mock.style.width=s.RR-s.L+'px';mock.style.height='34px';
    [...mock.children].forEach((e,i)=>{const sz=21;e.style.width=e.style.height=sz+'px';e.style.left=(6.5+i*23+(i>10?10:0)+(i>17?10:0))*k+'px'})};lay();
}
