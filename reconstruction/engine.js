/* Haicheng — Canvas 2D renderer. Maps use '.' for floor; all other cells are solid.
   # / 1 concrete, 2 rain windows, 3 archives, 4 fencing, 5 isolation shutters.
   Angles in radians clockwise from east. No asset downloads or external dependencies. */
;(function (global) {
'use strict';
const TAU = Math.PI*2, RADIUS = .19, REACH = 2.65, SIDE = 256;
const clamp = (v,a,b) => v<a?a:v>b?b:v;
const turn = a => (a%TAU+TAU)%TAU;
const blend = (a,b,t) => a.map((v,i)=>v*(1-t)+b[i]*t);
const css = (c,opacity=1) => 'rgba('+c.map(v=>clamp(Math.round(v),0,255)).join(',')+','+opacity+')';
const rgb = (s,fallback) => {
  if(Array.isArray(s)) return s.slice(0,3).map(Number);
  if(typeof s==='string') {
    if(/^#[\da-f]{3}$/i.test(s)) s=s.replace(/[\da-f]/gi,c=>c+c);
    if(/^#[\da-f]{6}/i.test(s)) return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
    if(/^rgb/.test(s)) return s.match(/[\d.]+/g).slice(0,3).map(Number);
  }
  return fallback.slice();
};
function random(seed) {return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
function surface(w=SIDE,h=w){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d');
}
function clear(grid,x,y){
  for(let j=Math.floor(y-RADIUS);j<=y+RADIUS;j++) for(let i=Math.floor(x-RADIUS);i<=x+RADIUS;i++){
    if(grid[j]?.[i]!=='.' && (x-clamp(x,i,i+1))**2+(y-clamp(y,j,j+1))**2 < RADIUS**2) return false;
  }
  return true;
}
// Grid traversal along a non-unit vector returns camera-space depth (not ray length).
function cast(grid,x,y,dx,dy,hit){
  let i=Math.floor(x),j=Math.floor(y),sx=dx<0?-1:1,sy=dy<0?-1:1;
  const stepX=dx?Math.abs(1/dx):1e12,stepY=dy?Math.abs(1/dy):1e12;
  let tx=(sx>0?i+1-x:x-i)*stepX, ty=(sy>0?j+1-y:y-j)*stepY, side,d;
  do{
    if(tx<ty){side=0;d=tx;tx+=stepX;i+=sx;}
    else {side=1;d=ty;ty+=stepY;j+=sy;}
  }while(grid[j]?.[i]==='.');
  hit.i=i;hit.j=j;hit.side=side;hit.d=Math.max(d,.001);
  let u=side?x+d*dx:y+d*dy;
  u-=Math.floor(u);
  hit.u=(side?sy>0:sx<0)?1-u:u;
  return hit;
}
const keys={KeyW:'forward',KeyS:'back',KeyA:'left',KeyD:'right',ArrowUp:'forward',ArrowDown:'back',ArrowLeft:'turnL',ArrowRight:'turnR',KeyQ:'turnL',ShiftLeft:'run',ShiftRight:'run',KeyE:'interact',Space:'interact', KeyF:'light'};
const aliases={f:'forward',up:'forward',w:'forward',b:'back',down:'back',backward:'back',s:'back',a:'left',d:'right',strafeL:'left',strafeR:'right',turnLeft:'turnL',turnRight:'turnR',rotateLeft:'turnL',rotateRight:'turnR',e:'interact',use:'interact',flashlight:'light'};
global.HaichengEngine=function(canvas,options={}){
  const ctx=canvas.getContext('2d',{alpha:false}), pressed=new Set(), listeners=[];
  let level,grid,p,materials,objects=[],art,flash=true,paused=false,disposed=false,raf=null;
  let w=0,h=0,f=1,image,depth,spot,vignette,backdrop,budget=585000;
  let x=0,y=0,a=0,time=0,last=-1,walk=0,bob=0,phase=0,focus=null,drag=null,frameNo=0,lastMoved=0;
  let lastX,lastY,lastA,slow=0,dirty=true;
  const hit={}, noMotion=global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const pose=()=>({x,y,a});
  function listen(target,event,fn,opts){
    target.addEventListener(event,fn,opts);listeners.push(()=>target.removeEventListener(event,fn,opts));
  }
  function clearInput(){pressed.clear();drag=null;bob=0;last=-1;}
  function report(force){
    if(!force && (time-lastMoved<.105||(x===lastX&&y===lastY&&a===lastA)))return;
    lastMoved=time;lastX=x;lastY=y;lastA=a;
    options.onMove?.(pose());
  }
  function schedule(){
    if(!paused&&!disposed&&level&&raf===null&&!document.hidden) raf=global.requestAnimationFrame(tick);
  }
  function setPaused(value){
    paused=!!value;
    if(paused){
      clearInput();
      if(raf!==null){global.cancelAnimationFrame(raf);raf=null;}
    }else {last=-1;dirty=true;schedule();}
  }
  function setBackdrop(src){
    if(!src)return;
    const apply=img=>{
      if(disposed||!img.width)return;
      backdrop=img;
      if(materials&&grid.some(r=>r.includes('2'))){
        materials.windows=windows(p,backdrop);dirty=true;
      }
    };
    if(typeof src==='string'){const img=new Image();img.onload=()=>apply(img);img.src=src;}
    else if(src.complete===false)src.addEventListener('load',()=>apply(src),{once:true});
    else apply(src);
  }
  function resize(){
    const b=canvas.getBoundingClientRect(), cw=Math.max(1,b.width||canvas.clientWidth||960), ch=Math.max(1,b.height||canvas.clientHeight||540);
    let scale=Math.min(2,global.devicePixelRatio||1,Math.sqrt(budget/(cw*ch)),1380/cw,1100/ch);
    const W=Math.max(4,Math.round(cw*scale)), H=Math.max(4,Math.round(ch*scale));
    if(W===w&&H===h)return;
    w=canvas.width=W;h=canvas.height=H;
    f=Math.min(1.2*w,1.17*h,Math.max(.69*w,.64*h));
    image=ctx.createImageData(w,h);depth=new Float32Array(w);
    spot=new Uint8Array(w*h);
    // A soft, off-centre flashlight with a weak outer spill and no hard circular UI.
    for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k++){
      const q=((i-w*.5)**2+(j-h*.495)**2)/(.232*f*.232*f);
      spot[k]=Math.floor(220/(1+q*q)+35/(1+q*.45));
    }
    vignette=ctx.createRadialGradient(w*.5,h*.52,Math.min(w,h)*.32,w*.5,h*.52,Math.hypot(w,h)*.55);
    vignette.addColorStop(0,'rgba(1,5,9,0)');vignette.addColorStop(.72,'rgba(1,5,9,.18)');vignette.addColorStop(1,'rgba(0,3,9,.72)');
    dirty=true;
  }
  function load(next,saved){
    if(disposed)return;
    clearInput();level=next;grid=next.grid;time=walk=phase=lastMoved=frameNo=0;
    let start=next.start||[1.5,1.5,0];
    if(saved&&Array.isArray(saved))saved={x:saved[0],y:saved[1],a:saved[2]};
    if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y)&&clear(grid,saved.x,saved.y)){
      x=saved.x;y=saved.y;a=turn(Number.isFinite(saved.a)?saved.a:start[2]||0);
    }else {x=start[0];y=start[1];a=turn(start[2]||0);}
    if(!clear(grid,x,y)){
      let best=Infinity;
      grid.forEach((row,j)=>{for(let i=0;i<row.length;i++)if(row[i]==='.'){
        const d=Math.hypot(start[0]-i-.5,start[1]-j-.5);
        if(d<best){x=i+.5;y=j+.5;best=d;}
      }});
      if(!isFinite(best))throw new Error('Map has no open floor');
    }
    p=palette(next.palette||{});
    materials=textures(p,grid,backdrop);
    art=new Map();
    refresh();
    if(focus) options.onTarget?.(null);
    focus=null;resize();draw();report(true);schedule();
  }
  function refresh(){
    if(!level)return;
    objects=(level.objects||[]).filter(o=>o&&o.hidden!==true&&isFinite(o.x)&&isFinite(o.y)).map(o=>{
      const kind=o.kind||'desk',color=rgb(o.colour||o.color,p.accent);
      const key=kind+':'+color.join(',')+':'+o.id;
      if(!art.has(key))art.set(key,prop(kind,color,o.id));
      return {data:o,art:art.get(key),color,visible:false};
    });
    dirty=true;
  }
  function look(dx){
    if(paused||!level||!Number.isFinite(dx))return;
    a=turn(a+dx*clamp(2.75/(canvas.getBoundingClientRect().width||800),.0034,.008));dirty=true;
  }
  function action(name,on=true){
    name=keys[name]||aliases[name]||name;
    if(!on){pressed.delete(name);return;}
    if(paused||!level)return;
    if(name==='interact'){interact();return;}
    if(name==='light'){flash=!flash;dirty=true;return;}
    pressed.add(name);dirty=true;
  }
  function interact(){
    if(paused||!level)return false;
    if(dirty)draw();
    if(focus){options.onInteract?.(focus);return true;}
    return false;
  }
  function canStand(nx,ny){
    if(!clear(grid,nx,ny))return false;
    for(const {data:o} of objects){
      if(o.passable)continue;
      const r=o.kind==='person'?.32:.385;
      const d=(nx-o.x)**2+(ny-o.y)**2;
      // A save from an earlier build may place the player inside a prop.
      if(d<r*r&&d<(x-o.x)**2+(y-o.y)**2)return false;
    }
    return true;
  }
  function move(dt){
    const down=k=>pressed.has(k)?1:0;
    const forward=down('forward')-down('back'), lateral=down('right')-down('left');
    const rot=down('turnR')-down('turnL');
    if(rot){a=turn(a+rot*dt*1.98);dirty=true;}
    if(forward||lateral){
      const sin=Math.sin(a),cos=Math.cos(a),step=(pressed.has('run')?3.05:1.94)*dt/Math.hypot(forward,lateral);
      const dx=(cos*forward-sin*lateral)*step,dy=(sin*forward+cos*lateral)*step;
      const prevX=x,prevY=y;
      // Sweep in short segments, allowing slide along a wall instead of sticking.
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.08));
      for(let i=0;i<n;i++){
        if(canStand(x+dx/n,y))x+=dx/n;
        if(canStand(x,y+dy/n))y+=dy/n;
      }
      const dist=Math.hypot(x-prevX,y-prevY);
      walk+=dist;phase+=dist*6.2;
      bob=dist>0&&!noMotion?Math.sin(phase)*.009:0;
      dirty=true;
    }else if(bob!==0){
      bob*=Math.max(0,1-14*dt);if(Math.abs(bob)<.0001)bob=0;dirty=true;
    }
  }
  function tick(now){
    raf=null;
    if(paused||disposed||document.hidden)return;
    if(last>=0&&now-last<12){schedule();return;}
    const dt=last<0?0:Math.min(.082,Math.max(0,(now-last)*.001));
    last=now;time+=dt;frameNo++;
    if(frameNo%20===0)resize();
    move(dt);
    if(dirty||(!noMotion&&frameNo%3===0)){
      const t=performance.now();
      draw();
      const ms=performance.now()-t;
      slow=ms>26?slow+1:Math.max(0,slow-1);
      if(slow>7&&budget>185000){budget=Math.max(180000,Math.round(budget*.73));slow=0;resize();}
    }
    report(false);schedule();
  }
  function draw(){
    if(!level||!w)return;
    dirty=false;
    const cos=Math.cos(a),sin=Math.sin(a);
    const horizon=Math.floor(h*(.5+bob)), eye=.695, halfWall=.695;
    const pix=image.data;
    const flicker=noMotion?1:1+.013*Math.sin(time*15)-.068*Math.max(0,Math.sin(time*1.72)-.96)*25;
    const beam=(flash?.00325:0)*flicker;
    const fog=p.fog,fr=fog[0],fg=fog[1],fb=fog[2];
    const floor=materials.floor,ceiling=materials.ceiling;
    // Each row is a constant camera depth. Project the wet floor and ceiling
    // into world space together so reflections remain anchored while walking.
    for(let row=0;row<Math.max(horizon,h-horizon);row++){
      const z=eye*f/(row+.5),stepX=-sin*z/f,stepY=cos*z/f;
      const ripple=p.chapter===5&&!noMotion?.014*(Math.sin(z*29+time*1.8)+.38*Math.sin(z*81-time*1.4)):0;
      let wx=x+cos*z-(w*.5-.5)*stepX,wy=y+sin*z-(w*.5-.5)*stepY;
      const v=1/(1+.032*z*z), haze=1-v, rf=fr*haze,gf=fg*haze,bf=fb*haze;
      const below=horizon+row,above=horizon-row-1;
      let down=below*w,up=above*w;
      for(let i=0;i<w;i++,down++,up++,wx+=stepX,wy+=stepY){
        const k=(((Math.floor(wy*128)&511)<<9)+(Math.floor(wx*128)&511))*4;
        if(below<h){
          const c=(.8+beam*spot[down])*v, j=down*4;
          const fk=ripple?(((Math.floor((wy+ripple)*128)&511)<<9)+(Math.floor((wx+ripple)*128)&511))*4:k;
          pix[j]=floor[fk]*c+rf;pix[j+1]=floor[fk+1]*c+gf;pix[j+2]=floor[fk+2]*c+bf;pix[j+3]=255;
        }
        if(above>=0){
          const c=(.76+beam*.73*spot[up])*v, j=up*4;
          pix[j]=ceiling[k]*c+rf;pix[j+1]=ceiling[k+1]*c+gf;pix[j+2]=ceiling[k+2]*c+bf;pix[j+3]=255;
        }
      }
    }
    for(let col=0;col<w;col++){
      const u=(col+.5-.5*w)/f,dx=cos-sin*u,dy=sin+cos*u;
      const r=cast(grid,x,y,dx,dy,hit),z=depth[col]=r.d;
      const t=grid[r.j]?.[r.i]||'#',seed=((r.i*53+r.j*31+r.side*17)>>>0);
      const panel=t==='2'?materials.windows[seed%2]:materials[t]||materials.walls[seed%materials.walls.length];
      const top=horizon-halfWall*f/z,bottom=horizon+eye*f/z;
      const lo=Math.max(0,Math.floor(top)),hi=Math.min(h,Math.ceil(bottom)),texX=clamp(Math.floor(r.u*SIDE),0,255);
      const v=1/(1+.021*z*z), haze=1-v, rf=fr*haze,gf=fg*haze,bf=fb*haze;
      const light=(t==='2'?1.11:r.side?.76:.91)*v,spill=beam*v*(t==='2'?.14:1);
      const sy=256/(bottom-top);
      let yy=(lo+.5-top)*sy;
      for(let i=lo,k=i*w+col;i<hi;i++,k+=w,yy+=sy){
        const off=(clamp(yy|0,0,255)*256+texX)*4, c=light+spill*spot[k], j=k*4;
        pix[j]=panel[off]*c+rf;pix[j+1]=panel[off+1]*c+gf;pix[j+2]=panel[off+2]*c+bf;pix[j+3]=255;
      }
    }
    ctx.putImageData(image,0,0);
    let best=null,score=Infinity;
    for(const o of objects){
      const ref=o.data,dx=ref.x-x,dy=ref.y-y;
      const z=o.z=dx*cos+dy*sin,side=-dx*sin+dy*cos;
      o.visible=false;
      if(z<.025)continue;
      const dist=o.dist=Math.hypot(dx,dy), ratio=side/z;
      const cx=o.cx=w*.5+ratio*f;
      const scale=f/Math.max(.77,z);
      const width=o.width=scale*o.art.w,height=o.height=scale*o.art.h;
      o.base=horizon+eye*scale;
      if(cx+width*.5<0||cx-width*.5>w)continue;
      o.visible=true;
      o.reachable=dist<=REACH&&cx>=0&&cx<w&&ref.interactive!==false&&cast(grid,x,y,dx,dy,hit).d>=.9999;
      if(o.reachable&&Math.abs(ratio)<Math.max(.235,Math.min(.53,.38*width/f))){
        const s=Math.abs(ratio)+dist*.081;
        if(s<score){score=s;best=ref;}
      }
    }
    objects.sort((l,r)=>r.z-l.z);
    for(const o of objects)if(o.visible)drawProp(ctx,o,depth,w,h,p.wet,best===o.data,time,noMotion);
    if(!noMotion) dust(ctx,w,h,a,time,walk);
    ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
    if(best!==focus){focus=best;options.onTarget?.(best);}
  }
  function tap(e){
    if(dirty)draw();
    const b=canvas.getBoundingClientRect(),px=(e.clientX-b.left)*w/b.width,py=(e.clientY-b.top)*h/b.height;
    for(let i=objects.length-1;i>=0;i--){
      const o=objects[i];
      if(!o.visible||!o.reachable||depth[px|0]<o.z||Math.abs(px-o.cx)>o.width*.48||py<o.base-o.height||py>o.base)continue;
      options.onInteract?.(o.data);return;
    }
    if(focus&&Math.hypot(px-w/2,py-h/2)<h*.13)interact();
  }
  function key(e){
    if(paused||e.ctrlKey||e.metaKey||e.altKey||e.target?.isContentEditable||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName))return;
    const name=keys[e.code];
    if(!name||e.code==='Space'&&/^(BUTTON|A)$/.test(e.target?.tagName))return;
    e.preventDefault();
    if(!e.repeat)action(name,e.type==='keydown');
  }
  listen(global,'keydown',key);listen(global,'keyup',key);
  listen(global,'blur',clearInput);
  listen(global,'resize',()=>{if(level)resize();});
  listen(document,'visibilitychange',()=>{clearInput();if(!document.hidden)schedule();});
  canvas.style.touchAction='none';
  listen(canvas,'pointerdown',e=>{
    if(paused||!level||drag||e.button>0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,last:e.clientX,moved:false};
    canvas.setPointerCapture?.(e.pointerId);e.preventDefault();
  });
  listen(canvas,'pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>5)drag.moved=true;
    if(drag.moved){look(e.clientX-drag.last);drag.last=e.clientX;}
  });
  listen(canvas,'pointerup',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const tapped=!drag.moved;drag=null;
    if(tapped&&!paused)tap(e);
  });
  for(const ev of ['lostpointercapture','pointercancel'])listen(canvas,ev,e=>{if(e.pointerId===drag?.id)drag=null;});
  function dispose(){disposed=true;setPaused(true);listeners.forEach(fn=>fn());}
  setBackdrop(options.backdrop);
  return {load,setPaused,action,look,interact,pose,refresh,setBackdrop,dispose,
    setFlashlight(on){flash=!!on;dirty=true;},getFlashlight(){return flash;},target(){return focus;}};
};

function palette(src){
  const wall=rgb(src.wall,[82,112,122]),light=rgb(src.light,[170,235,242]),accent=rgb(src.accent,[255,179,97]);
  const hue=wall.join(',');
  const chapter=1+['84,117,126','133,87,93','99,136,132','132,105,83','79,112,140','86,103,121'].indexOf(hue);
  const floor=blend(rgb(src.floor,[26,43,51]),wall,.19);
  const ceiling=blend(rgb(src.ceiling,[18,26,34]),wall,.15);
  const fog=blend(ceiling,light,chapter===6?.22:.075);
  return {wall,light,accent,floor,ceiling,fog,chapter,wet:chapter===4||chapter===5,dawn:chapter===6};
}
function tools(g){
  function rect(c,x,y,w,h){g.fillStyle=c;g.fillRect(x,y,w,h);}
  function path(c,width,xy){
    g.beginPath();g.moveTo(xy[0],xy[1]);
    for(let i=2;i<xy.length;i+=2)g.lineTo(xy[i],xy[i+1]);
    if(width){g.strokeStyle=c;g.lineWidth=width;g.stroke();}
    else {g.closePath();g.fillStyle=c;g.fill();}
  }
  function oval(c,x,y,rx,ry=rx){g.fillStyle=c;g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.fill();}
  function text(c,t,x,y,size,face='monospace'){g.fillStyle=c;g.font='bold '+size+'px '+face;g.fillText(t,x,y);}
  function grad(x,y,xx,yy,...cols){
    const l=g.createLinearGradient(x,y,xx,yy);
    cols.forEach((c,i)=>l.addColorStop(i/(cols.length-1),c));return l;
  }
  function glow(c,x,y,rx,ry,opacity){
    g.save();g.translate(x,y);g.scale(rx,ry);
    const r=g.createRadialGradient(0,0,0,0,0,1);
    r.addColorStop(0,css(c,opacity));r.addColorStop(.36,css(c,opacity*.38));r.addColorStop(1,css(c,0));
    rect(r,-1,-1,2,2);g.restore();
  }
  return {rect,path,oval,text,grad,glow};
}
function grain(g,seed,amount=12){
  const w=g.canvas.width,h=g.canvas.height,im=g.getImageData(0,0,w,h),pix=im.data,rnd=random(seed);
  // Coarse oxidation under single-pixel film grain.
  const block=Array.from({length:1024},()=>rnd()-.5);
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k+=4){
    const noise=((rnd()+rnd()-1)+block[((j>>3)&31)*32+((i>>3)&31)]*.34)*amount;
    pix[k]+=noise;pix[k+1]+=noise*.95;pix[k+2]+=noise*.9;
  }
  return im;
}
function planes(p){
  const lower=surface(512),upper=surface(512),rnd=random(9018);
  let {rect,path,grad,glow}=tools(lower);
  rect('#07131a',0,0,512,512);
  for(let j=0;j<512;j+=64)for(let i=0;i<512;i+=64){
    const n=(rnd()-.5)*11;
    rect(css(p.floor.map(v=>v+n)),i+1,j+1,63,63);
    rect('#b8eaff18',i+1,j+1,63,.75);rect('#02050960',i+63,j,1,64);
    if(rnd()<.16)path('#07111490',1,[i+3,j+2,i+23,j+12,i+19,j+21,i+34,j+36,i+52,j+45]);
  }
  // Interrupted inlaid guidance stripes, cable trenches and weathered service drains.
  for(const i of [63,444]){
    rect('#0a1217',i-7,0,7,512);
    for(let j=0;j<512;j+=7)rect('#516773',i-6,j+1,5,2);
    for(let j=0;j<512;j+=32)rect(css(p.accent,.38),i+1,j,2,25);
  }
  for(let i=0;i<390;i++){
    const x=rnd()*512,y=rnd()*512;
    path(rnd()>.5?'#ffffff12':'#03081149',rnd()*1.4,[x,y,x+rnd()*17,y+rnd()*9]);
  }
  if(p.wet){
    rect(grad(0,0,240,512,'#1e304477','#07172566','#13304d77'),0,0,512,512);
    for(let i=0;i<3900;i++){
      const x=rnd()*512,y=rnd()*512;
      rect(rnd()>.44?'#7ba6c71e':'#040d1880',x,y,2+rnd()*25,rnd()*1.6);
    }
  }
  ({rect,path,grad,glow}=tools(upper));
  rect(css(p.ceiling),0,0,512,512);
  for(let i=0;i<512;i+=64){
    rect('#020608aa',i,0,2,512);rect('#92abb02a',i+2,0,1,512);
    rect('#020608cc',0,i,512,3);rect('#8da1a324',0,i+3,512,1);
  }
  for(let i of [25,40,457]){
    rect('#02060bc0',i,0,12,512);
    rect(grad(i,0,i+9,0,'#111c22','#50616a','#10171a'),i,0,9,512);
    for(let j=0;j<512;j+=128)rect('#435356',i-1,j+15,11,6);
  }
  for(let i of [94,354]){
    for(let j=0;j<14;j++)rect('#03070aa8',i-21,348+j*3,43,1.8);
  }
  for(let i of [128,384])for(let j of [140,396]){
    const c=p.chapter===2?p.accent:p.light;
    glow(c,i,j,126,138,p.dawn?.45:.26);
    rect('#111921',i-22,j-50,44,100);rect('#384651',i-19,j-46,38,92);
    for(let dx of [-12,3])rect(css(c,.98),i+dx,j-40,8,80);
    for(let k=-32;k<40;k+=16)rect('#32404790',i-16,j+k,32,2);
    glow(c,i,j,58,80,.38);
    const fl=tools(lower);
    fl.glow(c,i,j,94,122,p.wet?.29:.12);
    for(let k=0;k<(p.wet?320:95);k++){
      const x=i+(rnd()+rnd()-1)*16,y=j+(rnd()+rnd()-1)*72;
      fl.rect(css(c,rnd()*(p.wet?.44:.23)),x-4,y,rnd()*10,rnd()*1.5);
    }
  }
  return {floor:grain(lower,371,11).data,ceiling:grain(upper,29,8).data};
}
function wall(p,index){
  const g=surface(),{rect,path,oval,text,grad,glow}=tools(g),rnd=random(912+index*57);
  const metal=blend(p.wall,[9,19,27],.59),tip=blend(p.wall,p.light,.21),trim=css(p.accent,.58);
  const base=css(p.wall.map(v=>v*.82)),dark='#0c161b',rim='#cdedee58';
  rect(grad(0,0,0,256,css(metal),base,css(tip),base,css(metal)),0,0,256,256);
  for(let k=0;k<95;k++){
    const xx=rnd()*256,yy=rnd()*210;
    rect(grad(0,yy,0,yy+76,'#24191928','#0a171300'),xx,yy,rnd()*6,76);
  }
  if(index===3){
    rect('#101519',0,0,256,256);
    for(let j=0;j<4;j++){
      const y=12+j*59;
      rect(grad(0,y,0,y+59,'#04090b',css(metal)),0,y,256,57);
      for(let x=6;x<247;){
        if(rnd()<.12){x+=9;continue;}
        const h=32+rnd()*17,w=7+rnd()*12, yy=y+54-h;
        const c=blend(p.wall,p.chapter===3?[137,176,163]:p.dawn?[92,110,131]:[164,135,95],rnd()*.94);
        rect(css(c.map(v=>v*(.55+rnd()*.43))),x,yy,w-1,h);
        rect('#0b111583',x+w-3,yy,2,h);
        rect('#dbd5b780',x+1,yy+3,w-4,7);
        rect('#030911a0',x+3,yy+6,w-7,1);
        oval('#0d181a',x+w*.5,y+43,2);x+=w;
      }
      rect(css(metal),0,y+54,256,4);rect(rim,0,y+54,256,1);
      rect('#060b10',0,y+58,256,2);
    }
    for(let i of [1,129,251]){rect('#182220',i,0,5,256);rect(rim,i,0,1,256);}
    if(p.dawn){
      rect('#1c2a3c',0,96,256,42);rect('#ace4e7',0,97,256,2);
      text(css(p.accent),'HC   /   RESCUE',42,124,19);
      glow([254,187,129],13,60,163,159,.37);
    }
  }else if(index===4||index===5){
    if(index===4){
      rect('#071017',0,0,256,256);
      glow(p.accent,188,80,84,126,.44);
      for(let i=7;i<256;i+=38)rect('#0c171eab',i,0,20,256);
      for(let k=-256;k<512;k+=19){
        path('#080d12',3,[k,0,k+190,256]);path('#7c8c87',1.35,[k,0,k+190,256]);
        path('#0b0e11',3,[k,0,k-190,256]);path('#55666a',1.2,[k,0,k-190,256]);
      }
      rect('#26353b',0,118,256,8);rect(rim,0,118,256,1);
    }else{
      for(let i=0;i<256;i+=13)rect(grad(0,i,0,i+13,'#121a20',css(metal),base,'#16212b'),0,i,256,13);
      rect('#17212a',0,138,256,19);
      for(let x=-10;x<266;x+=25)path(trim,0,[x,138,x+12,138,x+2,157,x-10,157]);
      rect('#192128',83,65,90,45);rect(trim,85,67,86,2);
      text(css(p.accent),'RESTRICTED',90,86,12);text('#bbc9c8','NO ENTRY',103,101,10);
    }
    for(let i of [2,246]){rect('#0b1016',i,0,9,256);rect(rim,i+1,0,3,256);}
  }else{
    rect(css(metal),0,143,256,113);
    for(let j=0;j<4;j++)for(let i=0;i<8;i++){
      const x=i*32,y=j*26+143;
      rect('#03111c90',x,y,32,1.1);rect('#b9e4f530',x,y+1,32,.6);rect('#04121480',x,y,1,26);
    }
    rect(css(p.wall,.84),0,138,256,5);
    rect(trim,0,136,256,2);rect('#050f1ac0',0,143,256,2);
    if(index===1||index===8){
      // Worn, paired utility pipes with clips and a junction panel.
      for(let i of [34,50]){
        rect('#03070b63',i+5,0,14,256);rect(grad(i,0,i+12,0,'#19272d',css(tip),css(metal),'#192129'),i,0,12,256);
        for(let j of [43,157,218]){rect('#151e24',i-2,j,16,7);rect(rim,i-1,j,15,1.3);}
      }
      path('#10191f',4,[129,89,129,76,166,76,166,0]);
      rect('#06101970',101,95,77,56);
      rect(grad(92,99,178,91,css(metal),css(p.wall)),96,88,74,57);
      rect(rim,97,89,73,1);rect('#192328',103,97,59,29);
      for(let i=106;i<162;i+=7)rect('#566669',i,101,4,20);
      rect(trim,108,132,9,3);
    }else if(index===6){
      // Old notice board: overlapping inspection tickets and seals.
      rect('#00000060',56,59,145,83);rect('#202428',50,52,145,84);rect('#745841',54,56,137,76);
      for(let i=0;i<9;i++){
        g.save();g.translate(64+(i%5)*25,64+Math.floor(i/5)*27);g.rotate(rnd()*.29-.145);
        rect('#0707076c',2,2,25,33);rect(i%3?'#b8b199':'#838b86',0,0,25,33);
        rect('#4a4942',4,5,14,3);for(let y=12;y<29;y+=3)rect('#645d51',4,y,12+rnd()*7,.8);
        oval('#9b3927',12,2,1.8);g.restore();
      }
    }else if(index===7){
      text('#ffffff50','0'+(p.chapter||1),32,119,60);
      text('#141d27ad','HC / '+['SITE','RADIO','FILM','FILES','POWER','DOCK','RESCUE'][p.chapter],120,112,14);
      rect('#151e24',120,118,87,2);
    }else{
      for(let i of [0,128]){
        rect('#10191d7d',i,0,1,138);
        for(let j of [40,116])oval('#2d3a3e',i+12,j,1.7);
      }
      for(let i=0;i<3;i++){
        const x=rnd()*256;
        path('#15213080',.95,[x,31,x+9,44,x+4,51,x+18,66,x+15,81]);
      }
    }
    if(index===0||index===6){
      glow(p.chapter===2?p.accent:p.light,128,32,131,121,.33);
      rect('#101921',80,26,96,12);rect(css(p.chapter===2?p.accent:p.light),85,29,86,5);
      glow(p.chapter===2?p.accent:p.light,128,32,71,22,.41);
    }
  }
  if(p.wet){
    rect('#101f29c9',0,201,256,55);
    for(let i=0;i<140;i++){
      rect('#9bb1ab70',rnd()*256,199+rnd()*12,rnd()*14,1);
      rect('#0814167a',rnd()*256,194+rnd()*8,rnd()*5,rnd()*41);
    }
  }
  rect('#081015af',0,0,256,11);rect(rim,0,10,256,1);
  rect('#121c21',0,243,256,13);rect(rim,0,243,256,1);
  rect(grad(0,0,0,45,'#010509d5','#01050900'),0,0,256,45);
  rect(grad(0,200,0,256,'#01050900','#010509d3'),0,200,256,56);
  for(let i=0;i<560;i++)rect(rnd()>.44?'#131d2470':'#a6a79b40',rnd()*256,rnd()*256,1+rnd()*2,rnd()*2);
  return grain(g,9365+index,17).data;
}
function windows(p,backdrop){
  return [0,1].map(n=>{
    const g=surface(),{rect,path,grad,glow}=tools(g),rnd=random(33+n);
    rect(grad(0,0,0,240,'#152331','#7392ac','#293740'),0,0,256,256);
    if(backdrop){
      const W=backdrop.naturalWidth||backdrop.width,H=backdrop.naturalHeight||backdrop.height;
      const side=Math.min(W*.38,H);
      g.drawImage(backdrop,W*(n?.59:.43),H*.04,side,side,0,0,256,223);
    }else{
      for(let i=0;i<19;i++){
        const x=i*16,y=rnd()*85+48;
        rect('#182531',x,y,23,256);
        for(let j=y+6;j<200;j+=8)if(rnd()>.51)rect('#ffd9879d',x+4,j,5,2);
      }
    }
    if(p.dawn){
      rect(grad(0,0,0,218,'#7194cbbf','#ffbd7cbf','#cd79624a'),0,0,256,224);
      glow([255,224,138],n?168:44,107,158,137,.85);
    }
    if(p.chapter===2)rect('#790c1f77',0,0,256,256);
    for(let i=0;i<(p.dawn?180:530);i++){
      const x=rnd()*256,y=rnd()*216,l=rnd()**3*25;
      path('#b9e7ff51',rnd()*.9+.15,[x,y,x-l*.11,y+l]);rect('#d7f3ff85',x,y,1,.8);
    }
    for(let x of [0,82,166,249]){rect('#091017',x,0,7,218);rect('#b2cfdd88',x+6,0,1,218);}
    for(let y of [0,70,141,213]){rect('#0c151a',0,y,256,7);rect('#9eb7be',0,y,256,1);}
    rect(grad(0,221,0,256,'#0e1c26',css(p.wall),'#081019'),0,220,256,36);
    rect('#71878d',0,220,256,3);
    try{return grain(g,334,9).data;}catch(_){return windows(p,null)[n];}
  });
}
function textures(p,grid,backdrop){
  const t=planes(p),world=grid.join('');
  t.walls=[0,1,2,6,7,9].map(i=>wall(p,i));
  if(world.includes('2'))t.windows=windows(p,backdrop);
  for(let i=3;i<=5;i++)if(world.includes(String(i)))t[i]=wall(p,i);
  return t;
}

// Billboard artwork is painted only on load. The geometry includes feet, side
// planes and contact shadows; physical dimensions are separate from art pixels.
function prop(kind,col,id){
  const g=surface(384);g.scale(1.5,1.5);
  const {rect,path,oval,text,grad,glow}=tools(g),rnd=random(71);
  const c=css(col),shine=css(blend(col,[255,255,247],.69)),dark='#090f15',edge='#8b9d9f',steel='#40535c',rust='#a48566';
  let w=.92,h=.94,hotX=128,hotY=90;
  function box(x,y,W,H,tint=steel){
    path('#101b24',0,[x+W,y,x+W+10,y-4,x+W+10,y+H-7,x+W,y+H]);
    path('#72858b',0,[x,y,x+11,y-5,x+W+10,y-4,x+W,y]);
    rect(grad(x,y,x+W*.45,y+H,tint,'#202d35','#121d25'),x,y,W,H);
    rect('#d9f5f347',x,y,W,1.5);rect('#a2bcc22f',x,y,1,H);
    rect('#04080e9c',x,y+H-3,W,3);
    for(let dx of [4,W-5])for(let dy of [4,H-6]){oval('#0b1013',x+dx,y+dy,1.7);oval('#adc2bb99',x+dx-1,y+dy-.6,.8);}
  }
  function desk(){
    rect('#080f14',42,141,172,13);
    for(let x of [30,59,176,205]){
      const rear=x===59||x===176;
      rect(grad(x,0,x+12,0,rear?'#152129':steel,'#121a1d','#070b10'),x,147,12,rear?81:100);
      rect('#070c12',x,243-(rear?19:0),12,5);
    }
    rect('#1a242c',59,171,124,8);
    box(29,146,189,24,'#594637');
    rect('#130e0d',21,138,214,11);
    path(grad(90,119,102,145,'#42352b','#ab8d65'),0,[43,116,208,116,235,138,21,138]);
    rect('#82694b',21,138,214,4);rect('#d0a969',21,138,214,1);
    for(let i=0;i<23;i++)rect('#241d1870',26+rnd()*159,138+rnd()*5,rnd()*44,1);
  }
  function paper(x,y,s,tilt){
    g.save();g.translate(x,y);g.rotate(tilt);g.scale(s,s);
    rect('#00070c91',1,3,56,38);rect('#b19b78',0,0,56,38);rect('#e4d1a8',0,0,55,36);
    rect('#4c4736',5,5,28,3);for(let i=12;i<32;i+=4)rect('#887358',5,i,29+rnd()*17,1.2);
    oval('#a33f2aaa',43,25,7,6);oval('#d4b78e',43,25,5,4);
    rect('#a5442b',39,24,8,2);g.restore();
  }
  function knob(x,y,r){
    oval('#080b10',x,y+1,r+1.6);oval(edge,x,y,r);oval('#151e22',x,y,r*.78);
    path(shine,1.6,[x,y,x+r*.3,y-r*.8]);
  }
  function wire(color,width,points){
    g.beginPath();g.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=6)g.bezierCurveTo(...points.slice(i,i+6));
    g.strokeStyle=color;g.lineWidth=width;g.stroke();
  }
  function wheel(x,y,r){
    oval(dark,x,y+2,r+3);
    oval(grad(x-r,y-r,x+r,y+r,'#96a5a5','#374349','#809295'),x,y,r);
    for(let i=0;i<6;i++){
      const xx=x+r*.58*Math.cos(i*Math.PI/3),yy=y+r*.58*Math.sin(i*Math.PI/3);
      oval('#19262b',xx,yy,r*.24);
    }
    oval(dark,x,y,r*.17);oval(edge,x,y,r*.11);
  }
  if(kind==='person'){
    w=.60;h=1.06;hotY=69;
    glow(col,128,85,121,126,.42);
    for(let i of [96,147]){
      path('#0c1419',0,[i,155,i+25,158,i+18,237,i+2,237]);
      oval('#050910',i+9,241,17,6);
    }
    const coat=grad(48,94,207,82,'#ccb382','#76644c','#342c29','#53422f','#ac7951');
    path(coat,0,[91,70,113,61,145,62,172,74,186,106,194,155,178,161,167,133,182,207,140,215,128,204,119,215,70,209,87,134,76,159,60,154,69,108]);
    path('#1c1c1e',3,[96,68,119,86,114,127,118,167,106,210]);
    path('#c0ac7e8c',2,[155,72,141,89,147,137,167,193]);
    path('#242324',8,[87,129,126,134,168,129]);
    rect(rust,119,129,16,11);
    for(let j=95;j<128;j+=13)oval('#bd9b70',134,j,2.8);
    oval('#231c1d',128,47,32,34);
    path(grad(92,10,145,70,'#49372a','#100f15','#231d20'),0,[93,37,100,19,115,9,137,9,154,20,162,42,173,94,142,76,126,82,90,94,98,65]);
    path('#c9ac83',2,[80,93,92,75,99,39,108,17,125,10,138,12]);
    path('#a17c51',1.8,[150,21,160,48,177,86]);
    path('#d8c389',1.4,[70,123,62,153,77,159]);
    path('#121419',2,[99,135,88,192,92,210]);
    if(id==='rescue'){
      for(let j of [105,170,183])rect('#dcf499',89,j,82,7);
      oval('#c67b3b',127,27,36,22);rect('#f9ca75',87,28,82,5);
      rect('#15212b',99,34,56,18);rect('#90c8cd',102,36,50,7);
    }
    for(let j=0;j<44;j++)rect('#faefbb30',78+rnd()*100,78+rnd()*112,1,3);
  }else if(kind==='door'){
    w=.90;h=1.33;hotY=28;
    box(38,10,173,239,'#697c80');
    rect('#0a1117',48,26,155,218);
    rect(grad(57,45,195,224,'#364952','#202f37','#0b141d'),54,31,143,210);
    for(let i of [58,192])rect('#607983',i,31,1.5,207);
    rect('#060e15',80,52,91,81);
    rect(grad(88,52,154,127,css(col,.68),css(col,.22),'#071520'),84,56,83,73);
    for(let j=0;j<88;j++)rect('#d7edee44',84+rnd()*82,56+rnd()*55,.75,rnd()*17);
    for(let i=84;i<167;i+=20)rect('#13212b',i,56,2,73);
    rect('#090f13',83,90,84,4);
    rect(edge,79,131,93,1.5);
    rect('#162126',84,11,88,23);rect(c,87,13,82,18);
    text('#16202b',id==='east'?'EAST':id==='north'?'NORTH':'EXIT',99,27,15);
    path('#16202b',2,[151,18,157,22,151,26]);
    rect('#06090d',62,146,128,14);rect('#909ea1',63,148,124,4);rect('#374a53',65,152,119,6);
    for(let i=56;i<194;i+=16)path('#dbc49788',0,[i,216,i+8,216,i+2,224,i-6,224]);
    rect(c,55,238,141,2);glow(col,125,236,94,11,.4);
    for(let i=0;i<65;i++)rect('#0d141953',61+rnd()*122,166+rnd()*67,1,rnd()*8);
  }else if(kind==='cabinet'){
    w=.76;h=1.08;hotX=132;hotY=92;
    box(43,32,160,213);
    for(let j=0;j<4;j++){
      const y=40+j*49;
      rect('#081219',51,y,144,45);
      box(53,y+2,132,43,j===1?'#688183':'#3a4d56');
      rect('#172227',88,y+6,63,17);rect(j===1?c:'#bbb79f',91,y+9,57,10);
      text('#34322e','HC • 0'+(j+1),99,y+17,9);
      rect('#071016',93,y+26,54,10);rect(edge,96,y+27,48,4);
    }
    for(let i=0;i<4;i++)paper(60+i*9,20-i*2,.49,-.093+i*.03);
    paper(136,9,.66,.024);
    rect(c,56,90,129,2);
  }else if(kind==='relay'){
    w=.86;h=1.17;hotY=64;
    for(let i of [56,71,169])wire('#13242b',8,[i,129,i-10,179,i+15,194,i,251]);
    box(35,23,177,201,'#596267');
    rect('#0b1319',48,45,152,168);
    for(let i=0;i<4;i++){
      const xx=61+i*37;
      wire(i%2?'#ad6540':'#386b77',4,[xx,174,xx+22,213,xx-26,217,xx+7,248]);
      rect('#60655d',xx-9,181,23,21);rect('#182426',xx-6,184,17,12);
    }
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      const x=55+i*46,y=52+j*41;
      box(x,y,34,33,'#788687');rect('#080d14',x+9,y+5,15,23);
      rect(i===j?c:'#9aa5a1',x+8,y+8+(i+j)%2*9,17,9);
      oval(i===j?c:'#9d4c39',x+28,y+7,2);
    }
    text(shine,'H C  //  GRID',79,38,11);
    for(let x=41;x<=199;x+=16)path(rust,0,[x,210,x+8,210,x+2,219,x-6,219]);
    rect(c,55,44,137,2);
  }else{
    desk();
    if(id==='ward-slip'){
      h=1;w=.93;hotY=77;
      box(71,29,97,100,'#8baaa7');
      rect('#c8d8cd',79,34,83,88);rect('#2b665f',102,27,35,9);
      rect('#994e46',89,44,18,6);rect('#994e46',95,38,6,18);
      text('#315651','R-7',119,51,12);
      for(let y=63;y<=111;y+=6)rect('#5a8275',86,y,56+rnd()*12,1);
      path('#b6493b',1.4,[84,80,104,80,109,73,113,92,117,67,121,85,126,80,156,80]);
      rect('#304851',173,83,23,41);rect('#bddad4',176,87,17,17);
      rect('#7e5741',175,76,19,8);
      paper(96,114,.68,.075);
      rect('#315454',33,149,184,15);rect('#b6d2d0',37,149,178,2);
      text('#d9e7de','H C   +   W A R D',70,161,10);
    }else if(id==='wire-proof'){
      w=1.01;h=.93;hotX=146;hotY=74;
      box(49,73,149,57,'#728693');rect('#111e26',61,81,125,9);
      path('#ded8bb',0,[80,84,81,28,155,28,170,84]);
      text('#2d4045','R-7',92,43,12);
      for(let y=49;y<78;y+=4)rect('#897f68',90,y,32+rnd()*26,1.1);
      oval('#b65e47',145,62,10);oval('#ddc6a5',145,62,7);rect('#a24233',139,60,12,4);
      rect('#0c161a',71,104,83,15);rect(c,81,108,61,4);
      knob(176,107,9);paper(136,118,.56,-.035);
    }else if(id==='paper-boat'){
      w=.97;h=.87;hotY=102;
      path('#eee9d4',0,[72,107,126,47,156,104]);
      path('#bca98b',0,[125,48,155,101,126,115]);
      path('#d4c69e',0,[42,83,116,105,201,81,165,126,80,126]);
      path('#f3e1c0',0,[42,83,116,105,80,126]);
      path('#f6efd5',0,[116,105,201,81,165,126]);
      text('#764634','R-7',96,118,11);
    }else if(kind==='radio'){
      h=1.02;w=.97;hotX=152;hotY=83;
      path('#131a1d',4,[77,89,77,53,174,53,174,88]);
      path('#94a4a1',1,[77,54,173,54]);
      path('#3e4a52',4,[62,80,37,16]);path('#cfdbda',1.3,[61,78,32,5]);
      box(46,61,155,73,'#677277');
      rect('#10181e',55,69,61,55);
      oval('#25383c',85,96,25);oval('#090f12',85,96,20);oval('#212f30',85,96,9);
      for(let k=57;k<115;k+=4)rect('#556669',k,71,1.5,51);
      rect('#0c1115',122,72,71,25);rect(c,126,76,63,16);
      for(let x=130;x<189;x+=4)rect('#5e3e2a',x,77,1,(x%12===2)?8:4);
      rect('#b5351b',162,76,2,16);
      text('#392617','FM',131,90,8);glow(col,158,82,54,18,.32);
      knob(178,113,12);knob(144,113,9);oval(c,124,111,3);
      wire('#080f15',3,[190,119,222,112,238,151,215,169,184,196,147,167,134,199]);
    }else if(kind==='film'){
      w=1;h=.98;hotY=91;hotX=177;
      box(62,69,126,63,'#5f6867');
      wheel(89,51,32);wheel(158,49,34);
      rect('#17212a',75,87,97,23);
      knob(94,99,10);rect('#71878e',120,93,38,4);
      for(let i=0;i<6;i++)rect('#6e7e7f',120+6*i,100,2,5);
      rect('#111c21',181,80,27,26);rect('#748286',202,78,9,30);rect(c,210,81,5,24);
      path(css(col,.19),0,[215,82,256,62,256,126,215,103]);
      glow(col,210,93,40,35,.6);
      wire('#181b1d',2,[66,28,40,55,48,102,58,130,69,153,60,163,46,161]);
    }else if(kind==='monitor'||kind==='audit'){
      h=.96;w=1;hotY=75;
      rect('#102027',89,95,80,32);rect('#111820',71,119,117,8);
      box(53,23,142,98,'#73878b');rect('#0a1017',63,32,103,78);
      rect(grad(0,35,0,106,'#122c34',css(col,.36),'#18282b'),67,36,95,70);
      rect('#101820',169,33,20,77);
      for(let i=0;i<12;i++)rect('#485c66',172,37+2*i,15,1);
      knob(179,75,6);knob(179,91,6);oval(c,179,105,2);
      if(id==='direction'){
        text(shine,'N   /   EXIT',77,50,10);
        path(c,4,[90,86,90,59]);path(c,4,[80,68,90,58,100,68]);
        path(c,4,[113,75,144,75]);path(c,4,[134,65,144,75,134,85]);
        text(shine,'E  /  R-7',106,99,9);
      }else if(kind==='audit'){
        for(let i=72;i<157;i+=9)rect(css(col,.25),i,37,1,67);
        path(c,1.5,[69,69,92,69,98,65,102,74,108,48,117,86,123,69,141,69,151,62,159,68]);
        text(shine,'REC 01',72,49,8);
      }else{
        text(shine,'>_  HC-01',72,50,10);
        for(let j=57;j<93;j+=6)rect(c,72,j,20+rnd()*59,2);
      }
      for(let y=36;y<106;y+=3)rect('#06151cc0',67,y,95,.85);
      glow(col,116,71,66,57,.16);
      path('#465258',0,[70,124,170,124,181,136,61,136]);
      for(let j=0;j<3;j++)for(let i=0;i<15;i++)rect('#161c20',73+i*6-j*2,125+3*j,5,2);
    }else{
      w=1.03;h=.87;hotX=129;hotY=120;
      oval('#162027',70,123,23,6);
      path('#0d1518',7,[69,123,43,71,88,35]);
      path(edge,2,[67,122,39,69,86,33]);
      for(let [x,y] of [[43,71],[88,35]]){oval('#293138',x,y,7);oval(edge,x,y,3);}
      path('#29383c',0,[86,35,110,27,140,49,83,61]);
      path('#81908d',2,[86,35,110,27,139,48]);
      path(css(col,.19),0,[87,59,135,49,198,131,64,131]);
      oval(c,112,55,27,4);glow(col,112,57,60,45,.41);
      for(let i=0;i<4;i++)paper(88+3*i,103-2*i,1.08,-.1+i*.065);
      paper(161,109,.72,-.15);
      rect('#61462d',172,81,24,27);oval('#baa888',184,81,12,4);oval('#413735',184,81,10,2);
      glow(col,127,119,89,22,.25);
    }
  }
  const im=grain(g,445,9);
  g.setTransform(1,0,0,1,0,0);g.putImageData(im,0,0);
  return {image:g.canvas,w,h,hotX:hotX/256,hotY:hotY/256};
}
function drawProp(g,o,depth,W,H,wet,active,t,noMotion){
  const {art,z,width:w,height:h,cx,base,color}=o;
  const x=cx-w/2,y=base-h;
  if(y>H||base<0)return;
  const lo=Math.max(0,Math.floor(cx-w*.65)),hi=Math.min(W,Math.ceil(cx+w*.65));
  g.save();g.beginPath();
  let segments=0;
  for(let i=lo;i<hi;){
    if(depth[i]<z){i++;continue;}
    const start=i;while(i<hi&&depth[i]>=z)i++;
    g.rect(start,0,i-start,H);segments++;
  }
  if(!segments){g.restore();return;}
  g.clip();
  const {glow}=tools(g);
  const strength=noMotion?1:.9+.1*Math.sin(t*3.5+o.data.x*2.2);
  const lampX=x+art.hotX*w,lampY=y+art.hotY*h;
  glow([0,4,10],cx,base-.015*h,w*.61,h*.089,.94);
  if(base<H){
    g.save();g.translate(0,base);g.scale(1,-.68);
    g.globalAlpha=wet?.29:.115;g.drawImage(art.image,x,-h,w,h);g.restore();
    glow(color,lampX,base+h*.21,w*.19,h*.54,.16*strength);
  }
  const alpha=clamp(1-(z-2)*.063,.52,1);
  g.globalAlpha=alpha;
  g.drawImage(art.image,x,y,w,h);
  g.globalCompositeOperation='lighter';
  glow(color,lampX,lampY,w*.38,h*.32,strength*(active?.32:.22));
  glow(color,lampX,lampY,w*.12,h*.058,strength*.19);
  g.restore();
}
function dust(g,w,h,a,t,walk){
  const count=Math.min(48,Math.floor(w*h/4700));
  for(let i=1;i<count;i++){
    const x=(i*.37186-a/TAU*3+t*.002+4)%1;
    const y=(i*.41732+Math.sin(i*.19+t*.45)*.04+walk*.004+t*.008+1)%1;
    const fade=1-Math.min(1,((x-.5)**2+(y-.5)**2)*5);
    if(fade<=0)continue;
    g.fillStyle='rgba(202,225,218,'+(fade*(.22+.11*Math.cos(i+t)))+')';
    const s=(i%4+2)*h*.00062;
    g.fillRect(x*w,y*h,s,s);
  }
}
})(window);
