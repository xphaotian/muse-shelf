'use strict';
// Reading-size cut of the winter lab player. All coordinates are in the 420-unit
// log bed; the fuel is stationary and the 36 silhouettes rise between the layers.
function hearthPlayer(canvas,atlas,wood,season,lightBg){
  const ctx=canvas.getContext('2d',{alpha:true});
  const ice=season==='summer';
  const pigments={
    winter:['#ffcc54','#ff8928','#ff5815','#f54510','#fff1aa','#ffdd73','#ff912c','#ff5b15'],
    summer:['#c6ffff','#44dfff','#1b9cfa','#387bf6','#f2ffff','#cbffff','#70eaff','#47bdff'],
    spring:['#ffdf73','#ffae41','#ff841e','#ff6610','#fff9d6','#fff799','#ffcc55','#ff882c'],
    autumn:['#ffca4b','#ff961d','#fa5f0e','#ef4008','#fff2bc','#ffe078','#ffb43f','#ff6b00']
  }[season];
  const tau=Math.PI*2, {sin,cos,exp,min,max,abs}=Math;
  const smooth=x=>x<0?0:x>1?1:x*x*(3-2*x);
  const mix=(a,b,f)=>a+(b-a)*f;
  const cellW=atlas.naturalWidth/6, cellH=atlas.naturalHeight/6;
  const woodW=wood.naturalWidth, woodH=wood.naturalHeight/2;
  let seed=49631;
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  function halo(stops){
    const a=document.createElement('canvas');a.width=a.height=96;
    const g=a.getContext('2d'), grad=g.createRadialGradient(48,48,0,48,48,48);
    stops.forEach(s=>grad.addColorStop(...s));g.fillStyle=grad;g.fillRect(0,0,96,96);return a;
  }
  const [core,warm,outer,edge,starColor,pale,mid,deep]=pigments;
  const coal=halo([[0,core],[.16,warm+'cc'],[.47,outer+'4a'],[.76,edge+'12'],[1,edge+'00']]);
  const gold=halo([[0,starColor],[.18,core+'c0'],[.47,warm+'33'],[1,outer+'00']]);
  const shade=halo([[0,'#030211ea'],[.55,'#100415a8'],[1,'#0f091400']]);
  const sparks=Array.from({length:22},(_,i)=>({
    life:1.45+random()*3.7, age:random(), from:(random()-.5)*167, phi:tau*random(),
    bias:(i%2?1:-1)*(.12+random()*.88), span:108+random()*410, offset:random()*2.8,
    radius:.9+random()**2*3.5, side:random()>.46?1:-1,hue:random(),turn:random()*3
  }));
  const profiles={rest:[1,1,1,1,1],wake:[1.105,1.09,1.18,1.17,1.28],quote:[1.03,1.04,1.21,1.06,1.2],diary:[.86,.93,.95,.88,.82],listen:[.68,.91,.7,.66,.51]};
  let mode='rest',prev=profiles.rest.slice(),profile=prev.slice(), since=20,typing=6;
  let clock=0,frame=8,anim=6.3;
  const w=184,h=138,unit=46/420,ox=92,oy=102;
  const ratio=2;
  canvas.width=w*ratio;canvas.height=h*ratio;
  ctx.setTransform(ratio*unit,0,0,ratio*unit,ox*ratio,oy*ratio);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='medium';
  function spot(texture,x,y,rx,ry,a){
    if(a<=.004)return;
    ctx.globalAlpha=min(1,a);ctx.drawImage(texture,x-rx,y-ry,2*rx,2*ry);
  }
  function star(x,y,r,opacity){
    if(opacity<=.005)return;
    spot(gold,x,y,r*2.7,r*2.7,opacity*.67);
    ctx.globalAlpha=min(1,opacity);ctx.fillStyle=lightBg?(ice?'#1a83ba':'#c4800d'):starColor;ctx.beginPath();ctx.moveTo(x,y-r);
    ctx.quadraticCurveTo(x+r*.105,y-r*.13,x+r*.77,y);ctx.quadraticCurveTo(x+r*.105,y+r*.13,x,y+r);
    ctx.quadraticCurveTo(x-r*.105,y+r*.13,x-r*.77,y);ctx.quadraticCurveTo(x-r*.105,y-r*.13,x,y-r);ctx.fill();
  }
  function ember(x,y,k,angle,alpha,col,hot){
    if(alpha<.016)return;
    const a=min(1,alpha); k=Math.max(5.1,k*3.23);
    if(k>1.69)spot(hot?gold:coal,x,y,k*5.6,k*5.6,a*.72);
    const vx=sin(angle)*k,vy=-cos(angle)*k;
    ctx.globalAlpha=a;ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(x+vx*1.7,y+vy*1.7);
    ctx.lineTo(x-.53*vy,y+.53*vx);ctx.lineTo(x-vx*1.4,y-vy*1.4);ctx.lineTo(x+.68*vy,y-.68*vx);ctx.fill();
  }
  function scatter(){
    const spread=1.21;
    for(let i=0;i<22;i++){
      const p=sparks[i],t=anim/p.life+p.age,cycle=Math.floor(t),a=t-cycle;
      const phase=p.phi+cycle*2.002, b=sin(phase*2.4), drift=(p.bias*.81+b*.19);
      const flicker=(.79+.21*cos(phase+a*16));
      const opacity=smooth(a*7)*smooth((1-a)*3.8)*flicker*min(1,profile[4]*1.48-i/36);
      const x=p.from*(1-a)+spread*(drift*(96+361*a)*Math.sqrt(a)+p.side*(15+37*a)*sin(phase+a*7.3)+20*sin(phase+11*a));
      const y=-31-(.65+.42*spread)*(p.span+54*b)*Math.pow(a,.78)*1.36-p.offset*13;
      const c=p.hue>.73||mode==='quote'&&since<3.5?pale:p.hue>.35?mid:deep;
      ember(x,y,p.radius*(1-.46*a)*flicker,drift*.89+cos(phase+a*10)*.67,opacity*1.19*smooth((oy/unit+y)/50)*smooth((ox/unit-abs(x))/40),lightBg?(ice?'#1689bf':'#e8640d'):c,mode==='quote');
    }
  }
  // Separate timed accents. None of these affect the pose or position of the logs.
  function accents(){
    const t=since;const magnify=1.9;
    if(mode==='diary'){
      const x=135+7*sin(anim*1.73),y=-210+10*sin(anim*1.48);
      star(x,y,23*magnify*(.92+.15*sin(anim*2.81)),1);
      {star(x+33*magnify,y-20*magnify,8*magnify,.63+.28*sin(anim*3));star(x-17*magnify,y+34*magnify,6*magnify,.66+.22*cos(anim*3.6))}
    }
    if(mode==='quote'||mode==='wake'){
      const collect=mode==='quote';
      const a0=t;
      if(a0>3.4)return;
      for(let i=0;i<14;i++){
        const p=sparks[i],q=(a0-p.age*.52)/(1.17+p.life*.31);if(q<=0||q>=1)continue;
        const a=Math.pow(q,.74),side=i%2?1:-1;
        const x=(p.from*.76+side*(collect?1:.67)*(65+a*182+p.span*.39)*sin(a*3.0)+41*sin(p.phi+q*7)*a);
        const y=-65-a*(collect?186:121)-p.span*.52*a+18*cos(p.phi+q*4);
        const intensity=smooth(q*8)*smooth((1-q)*2.63)*smooth((oy/unit+y)/50)*smooth((ox/unit-abs(x))/40);
        if(collect&&i%5===1)star(x,y,(6+6*sin(q*3.14))*magnify,intensity);
        else ember(x,y,(2.2+p.radius*.75)*(1-.35*q),side*(1.2-2*a),intensity,collect?pale:mid,collect);
      }
      if(collect){
        const s=smooth((a0-.33)*2)*smooth((2.85-a0)*1.44);
        star(29*sin(a0*2),-302-31*a0,s*29*magnify,s);
      }
    }
    if(mode==='listen' && typing<1.43){
      const a=typing/1.43;star(23+85*sin(a*4.1),-94-a*164,10*magnify,Math.sin(a*Math.PI));
    }
  }
  function draw(){
    ctx.clearRect(-ox/unit-1,-oy/unit-1,w/unit+2,h/unit+2);
    const n=Math.floor(frame)%36;
    const pulse=mode==='listen'?exp(-typing*3):mode==='rest'?0:exp(-since*2.5);
    const flick=1+.038*cos(anim*7.9)+.024*sin(anim*13.8)+.046*sin(anim*3.18)+.026*cos(n*tau/18-2.4);
    const gain=profile[2]*flick*(1+.36*pulse);
    const light=lightBg?.62:1;
    const dy=profile[0]*(1+.095*pulse),dx=profile[1];
    spot(shade,0,55,181,52,lightBg?.29:.9);
    spot(coal,0,-118,357,389,.58*gain*light);spot(coal,0,-88,228,232,.8*gain*light);
    scatter();
    ctx.globalAlpha=1;ctx.drawImage(wood,0,0,woodW,woodH,-210,-71,420,170);
    spot(coal,0,-28,205,113,1.1*gain);
    const sx=n%6*cellW,sy=Math.floor(n/6)*cellH;
    const fw=331*dx;
    ctx.globalAlpha=1;ctx.drawImage(atlas,sx,sy,cellW,cellH,-fw/2,5-dy*364,fw,384*dy);
    spot(gold,0,-30,125,99,.38*gain);
    ctx.globalAlpha=1;ctx.drawImage(wood,0,woodH,woodW,woodH,-210,-71,420,170);
    ctx.globalCompositeOperation='lighter';
    spot(coal,-23,-1,130,36,.39*gain);spot(coal,29,-14,99,33,.21*gain);
    spot(gold,0,-78,148,169,.15*gain);spot(coal,0,-155,175,258,.22*gain);
    ctx.globalCompositeOperation='source-over';
    accents();ctx.globalAlpha=1;
  }
  function tick(dt){
    clock+=dt;since+=dt;typing+=dt;
    const dest=profiles[mode];profile=prev.map((val,i)=>{
      const initial=mix(val,dest[i],smooth(since/.53));
      return mode==='quote'||mode==='wake'?mix(initial,profiles.rest[i],smooth((since-2.15)/1.42)):initial;
    });
    const step=dt*profile[3];anim+=step;
    frame=(frame+18*step*(1+.074*sin(clock*1.6)+.063*cos(clock*3.23)))%36;
    draw();
  }
  return {tick,
    select(name,paused){prev=profile.slice();mode=name;since=paused?1:0;typing=10;if(paused)profile=profiles[name].slice();draw()},
    note(){typing=0}
  };
}
