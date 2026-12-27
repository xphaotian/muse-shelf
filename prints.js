'use strict';
// Deterministic, local artwork. Drawing happens only for visible covers.
const coverCache=new Map();
function artSeed(id){let h=2166136261;for(const ch of id)h=Math.imul(h^ch.charCodeAt(0),16777619);return (h^(h>>>16))>>>0}
function drawPrint(id,width=1080){
 let seed=artSeed(id);
 function R(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 const palettes=['122e32 8db8a9 ffce82','2a283d b88792 ffd69a','192f48 70adaf f5eab4','f0d29b bf6a44 253739','17352d 82a877 ffda98','403551 ba8396 ffd2b3','e7c8ad 7c999b b1381d','172639 668da2 eca766','833e30 f6ad70 ffe5a7','242338 8296c2 ffd2a2','ede1bc 6c998c 203637','203646 8bafbf f2c487'];
 const [bg,mid,sun]=palettes[Math.floor(R()*palettes.length)].split(' ').map(c=>'#'+c);
 const kind=Math.floor(R()*6),pi=Math.PI,tau=2*pi,{cos,sin}=Math;
 const c=document.createElement('canvas');c.width=width;c.height=width*.54;
 const g=c.getContext('2d',{willReadFrequently:true});g.scale(width/1000,width/1000);
 const wash=g.createLinearGradient(0,0,100,540);wash.addColorStop(0,bg);wash.addColorStop(1,mid);
 g.fillStyle=wash;g.fillRect(0,0,1000,542);
 function dot(x,y,r,color){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,tau);g.fill()}
 function line(points,color,lw,fill){
  g.beginPath();for(const [x,y] of points)g.lineTo(x,y);
  if(fill){g.fillStyle=fill;g.fill()}
  if(lw){g.strokeStyle=color;g.lineWidth=lw;g.stroke()}
 }
 const cx=440+R()*230,cy=235+R()*52,phase=R()*tau;
 if(kind===0||kind===1){
  const sx=350+R()*415,sy=155+65*R();dot(sx,sy,68+R()*56,sun);
  for(let i=0;i<170;i++){g.globalAlpha=.3+R()*.7;dot(1000*R(),R()*245,.4+R(),sun)}
  for(let i=0;i<9;i++){
   const a=phase+i*.74+R(),freq=125+R()*110;
   const points=[];let noise=0;
   for(let x=-4;x<=1004;x+=2){
    noise=.82*noise+(R()-.5)*10;
    let y=212+i*45+57*sin(x/freq+a)+27*sin(x/56-i+a)+7*sin(x/12+i)+noise;
    if(i===0)y=Math.max(y,sy-50);if(i>4)y-=R()*R()*i*2.2;
    points.push([x,y]);
   }
   points.push([1004,542],[-4,542]);g.globalAlpha=1;line(points,null,0,mid);g.globalAlpha=.12+i*.11;line(points,null,0,bg);
  }
  if(kind===0){g.globalAlpha=.82;for(let i=0;i<5;i++){let x=sx-110-i*27,y=sy-24+R()*34;line([[x-8,y-5],[x,y],[x+8,y-4]],sun,1.8)}}
 }else if(kind===2||kind===3){
  dot(cx+70,160,100,sun);
  const drift=R()*.8+1,amp=R()*45+62;
  for(let i=0;i<94;i++){
   const pts=[];
   for(let x=-4;x<=1004;x+=4){const y=242+i*4.6+amp*sin(x/180+i*.021+phase)+35*sin(x/60*drift+i*.04)+9*cos(x/29+i*.01);pts.push([x,y])}
   line([...pts,[1004,550],[-4,550]],null,0,bg);line(pts,i%6===0?mid:sun,1.7);
  }
 }else{
  const spin=(.58+R()*.54)*pi,minor=52+R()*39,arms=3+Math.floor(R()*5),ripple=R()*21+7;
  const orbit=kind===4;
  for(let i=0;i<77;i++){
   const t=i/76,angle=spin*t+phase,points=[];
   for(let k=0;k<=320;k++){
    const theta=k*tau/320;
    const rho=orbit?1:1+.16*sin(arms*theta+6*t+phase);
    const a=(orbit?295-92*t:205+36*t)*cos(theta)*rho;
    const b=(minor+104*t)*sin(theta)*rho;
    points.push([cx+a*cos(angle)-b*sin(angle)+ripple*sin(t*tau),cy+a*sin(angle)+b*cos(angle)]);
   }
   g.globalAlpha=.65+.3*cos(t*3);line(points,sun,1.6);
  }
  g.globalAlpha=1;dot(cx,cy,32+R()*30,sun);dot(cx+220,cy-137,10+R()*11,sun);
 }
 g.globalAlpha=1;
 const img=g.getImageData(0,0,c.width,c.height),px=img.data;
 for(let i=0;i<px.length;i+=4){const d=(R()+R()-1)*22;px[i]+=d;px[i+1]+=d;px[i+2]+=d}
 g.putImageData(img,0,0);return c.toDataURL('image/webp',.85);
}
function generatedCover(id){
 const hash=artSeed(id);
 // Same draw for a tile, a hero and a reopen. Also allow the manual random button.
 if(hash%17===0)return 'art/winter-valley.webp';
 if(hash%4===0&&!id.includes('-')&&records.size<=64)return 'art/edition-'+String((hash>>>2)%16).padStart(2,'0')+'.webp';
 if(!coverCache.has(id)){
  if(coverCache.size>=48)coverCache.delete(coverCache.keys().next().value);
  coverCache.set(id,drawPrint(id));
 }
 return coverCache.get(id);
}
const artworkObserver=new IntersectionObserver(list=>{
 for(const e of list)if(e.isIntersecting){const img=e.target;artworkObserver.unobserve(img);if(img.isConnected)img.src=generatedCover(img.dataset.print)}
},{rootMargin:'180px'});
const printWatcher=new MutationObserver(changes=>{
 for(const change of changes)for(const el of change.removedNodes)if(el.nodeType===1){
  if(el.matches('img[data-print]'))artworkObserver.unobserve(el);
  for(const img of el.querySelectorAll('img[data-print]'))artworkObserver.unobserve(img);
 }
 for(const change of changes)for(const el of change.addedNodes)if(el.nodeType===1){
  if(el.matches('img[data-print]'))artworkObserver.observe(el);
  for(const img of el.querySelectorAll('img[data-print]'))artworkObserver.observe(img);
 }
});
printWatcher.observe(document.querySelector('#app'),{subtree:true,childList:true});
