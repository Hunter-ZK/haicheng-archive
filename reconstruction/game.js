
(() => {
'use strict';
const CASE=window.HAICHENG_CASE, levels=CASE.levels, key='haicheng.reconstruction.v3';
const $=sel=>document.querySelector(sel), root=$('#app'), canvas=$('#world'), text=$('#prompt'), targetButton=$('#interact'), fog=$('#reticle'), overlay=$('#overlay'), device=$('#device');
const esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const B=(a,t,v='',c='',off=false)=>'<button type="button" data-a="'+a+'" data-v="'+v+'" class="'+c+'" '+(off?'disabled':'')+'>'+esc(t)+'</button>';
const blank=()=>({v:3,level:0,pose:null,items:{},seen:{},done:{},route:null,ending:null,positions:{},p:{radio:[87.3,25],film:[2,-1,180],audit:[],relay:[1,2,0,1,1,2,3,1,2],dispatch:[],receipt:[]}});
function read(){try{let s=JSON.parse(localStorage.getItem(key));return s&&s.v===3&&Number.isInteger(s.level)&&levels[s.level]&&s.p&&s.items&&s.done&&s.positions?s:null;}catch{return null;}}
let s=read(),mode='home',m=null,pick=null,status='',signal='',cur=null,story=0,lastSave=0,soundOn=false,sound=null,amb=null,firstOp=null,fromPanel=null;
function save(){try{localStorage.setItem(key,JSON.stringify(s));}catch{}}
function tone(f=320){if(!soundOn)return;try{sound??=new (window.AudioContext||window.webkitAudioContext)();sound.resume();const o=sound.createOscillator(),g=sound.createGain();o.type='sine';o.frequency.setValueAtTime(f,sound.currentTime);o.frequency.exponentialRampToValueAtTime(f*.72,sound.currentTime+.19);g.gain.setValueAtTime(.026,sound.currentTime);g.gain.exponentialRampToValueAtTime(.0001,sound.currentTime+.24);o.connect(g).connect(sound.destination);o.start();o.stop(sound.currentTime+.25);}catch{}}
function ambience(on){
 if(!on){if(amb){try{amb.noise.stop();amb.drone.stop();}catch{}amb=null;}return;}
 try{
  sound??=new (window.AudioContext||window.webkitAudioContext)();sound.resume();
  if(amb)return;
  const buf=sound.createBuffer(1,2*sound.sampleRate,sound.sampleRate),data=buf.getChannelData(0);
  let hum=0;for(let i=0;i<data.length;i++){hum=(hum+Math.random()*.036-.018)*.973;data[i]=hum*4;}
  const noise=sound.createBufferSource(),f=sound.createBiquadFilter(),g=sound.createGain(),drone=sound.createOscillator(),d=sound.createGain();
  noise.buffer=buf;noise.loop=true;f.type='lowpass';f.frequency.value=440;g.gain.value=.16;noise.connect(f).connect(g).connect(sound.destination);
  drone.frequency.value=45;d.gain.value=.007;drone.connect(d).connect(sound.destination);noise.start();drone.start();amb={noise,drone,f,g};
 }catch{}
}
const now=()=>levels[s.level];
const reward={radio:'signal',film:'identity',audit:'chronology',relay:'authority',dispatch:'receipts'};
const names={bandcard:'频段牌',negativeA:'现场底片',negativeB:'入院底片',handover:'交接记录',log:'审计记录',coil:'中继芯',key:'继电片',mandate:'授权留底',original:'R-7 原件',signal:'求救录音',identity:'身份物证',chronology:'改写审计',authority:'授权与资金凭证',receipts:'独立签收回执',wire:'银行回单',seal:'签章页'};
const req={radio:['bandcard'],film:['negativeA','negativeB'],audit:['handover','log'],relay:['coil','key','mandate'],dispatch:['identity','chronology','authority']};
const titles={radio:'短波接收机',film:'双层底片灯箱',audit:'四轨监视记录',relay:'C-02 转接板',dispatch:'独立双端签收机'};
const need=(ks=[])=>ks.filter(k=>!s.items[k]);
const give=(k,o)=>{if(k&&!s.items[k])s.items[k]={label:names[k]||o?.label||k,text:o?.text||''};};
const getItem=(o)=>typeof o.item==='string'?o.item:o.item?.id;
const tips=['看清墙上的频段牌，再走近接收机。','现场袋与入院袋各有一张底片。灯箱里让两个圆心重合、三角缺口朝上。','搜齐纸本交接和原始审计。仪器按实际时间排列，次日一条不能放在午夜前。','带上中继芯、继电片和授权留底。板从左上通电，右下输出。弹出的灯仅表示有电。','北门撤离更快；只有从东侧柜找到原件，再从东门离开，才有线下签收。','用匹配的插槽送出证物，随后取得两个不同接收端的回执。'];
const icons=['╵','╴','╷','╶','│','─','└','┌','┐','┘','┬','┤','┴','├','┼'];
let eng=window.HaichengEngine(canvas,{backdrop:document.querySelector('#keyart')?.src,onTarget(o){cur=o;targetButton.hidden=!o;fog.classList.toggle('hot',!!o);text.textContent=o?.label||'';},onInteract:interact,onMove(p){if(mode!=='play'||m||!s)return;s.pose=p;$('#compass').textContent=['东','东南','南','西南','西','西北','北','东北'][(Math.round(p.a*4/Math.PI)%8+8)%8];const idx=Math.floor(p.y)*now().grid[0].length+Math.floor(p.x);(s.positions[s.level]??={})[idx]=1;const n=performance.now();if(n-lastSave>1700){save();lastSave=n;}}});
eng.setPaused(true);
function art(){return '<span class="mono">HAICHENG / INCIDENT 0915 <span>◆</span> RECONSTRUCTION</span>';}
function home(){
 mode='home';m=null;eng.setPaused(true);$('#play').hidden=true;$('#cover').hidden=false;overlay.hidden=true;$('#toolsTop').hidden=true;
 $('#cover').innerHTML='<div class="cover-inner">'+art()+'<h1 tabindex="-1">海城档案</h1><h2>消失的十一年</h2><p>海城，雨夜。有人从一座封了十一年的旧厂打来电话。你打开父亲留下的录音，里面的人说：不要把她的名字记错。</p><div class="bar">'+(s?B('continue',s.ending?'重看结局':'继续调查','','primary'):'')+B('new',s?'新建调查':'进入序幕','',s?'':'primary')+'<a href="../">返回上一版</a></div><p class="muted">第一人称单人推理 · 可走进场景 · 可选音效 · 浏览器本机存档</p></div>';
}
function intro(){
 mode='intro';eng.setPaused(true);$('#cover').hidden=false;$('#play').hidden=true;$('#toolsTop').hidden=true;
 let v=CASE.intro[story];
 $('#cover').innerHTML='<div class="cover-inner"><span class="mono">序幕 / '+(story+1)+' OF '+CASE.intro.length+'</span><h1 tabindex="-1">'+esc(v.title)+'</h1><p>'+esc(v.text)+'</p><div class="bar">'+B('introNext',story===CASE.intro.length-1?'打开值班室的门':'继续','','primary')+B('introSkip','跳至现场')+B('home','返回')+'</div></div>';
 $('#cover h1').focus();
}
function jump(index,pose=null){
 s.level=index;s.pose=pose;cur=null;signal='';m=null;overlay.hidden=true;mode='play';targetButton.hidden=true;fog.classList.remove('hot');
 $('#cover').hidden=true;$('#play').hidden=false;$('#toolsTop').hidden=false;
 const stage=$('.stage');stage.classList.remove('enter');void stage.offsetWidth;stage.classList.add('enter');
 const l=now();const angle=pose?.a??l.start[2]??0;$('#compass').textContent=['东','东南','南','西南','西','西北','北','东北'][(Math.round(angle*4/Math.PI)%8+8)%8];eng.load(l,pose);eng.setPaused(false);if(amb)amb.f.frequency.value=index>2?265:495;
 $('#act').textContent='ACT '+String(index+1).padStart(2,'0')+' / '+String(levels.length).padStart(2,'0');
 $('#location').textContent=l.title;$('#locTime').textContent=l.subtitle||'';
 $('#objective').textContent=l.objective;$('#voice').textContent=l.line||'';
 $('#mapdots').innerHTML=levels.map((_,i)=>'<i class="'+(i===index?'here':i<index?'done':'')+'"></i>').join('');
 refreshBag();save();canvas.focus({preventScroll:true});
}
function notify(t){signal=t;$('#voice').textContent=t;tone();}
function refreshBag(){
 const entries=Object.entries(s.items);$('#bag').innerHTML=entries.length?entries.map(([k,obj])=>B('item',obj.label,k)).join(''):'<span class="small">走近物件，按 E 或点「检查」。</span>';
}
function done(k,t){
 if(!s.done[k]){s.done[k]=true;give(reward[k],{text:t});refreshBag();}
 status=t;notify(t);save();
}
function openModal(cfg){
 m=cfg;status=cfg.status||'';pick=null;fromPanel=document.activeElement;eng.setPaused(true);overlay.hidden=false;drawModal();$('#deviceTitle').focus();
}
function closeModal(){
 m=null;pick=null;overlay.hidden=true;eng.setPaused(mode!=='play');(fromPanel&&document.contains(fromPanel)?fromPanel:canvas).focus({preventScroll:true});
}
function branch(o){
 const route=(o.route||getItem(o));
 const missing=need(o.requires||[]);if(missing.length){notify('这条路还缺：'+missing.map(k=>names[k]||k).join('、'));return;}
 openModal({type:'route',title:o.label,text:o.text||o.line||'通过这里之后会进入接收站。',o,route});
}
function ending(){
 mode='ending';m=null;overlay.hidden=true;eng.setPaused(true);$('#play').hidden=true;$('#cover').hidden=false;$('#toolsTop').hidden=true;
 const full=s.route==='east'&&!!s.items.original&&s.done.dispatch;const end=CASE.ending[full?'full':'partial'];s.ending=full?'full':'partial';
 $('#cover').innerHTML='<div class="cover-inner"><span class="mono">CASE 0915 / '+(full?'原件与证人双签':'证人安全，原件待调')+'</span><h1 tabindex="-1">'+esc(end.title)+'</h1><p>'+esc(end.text)+'</p><div class="bar">'+B('rewind','回到检修廊，换一条路线','','primary')+B('home','回到封面')+'</div></div>';
 $('#cover h1').focus();save();
}
function interact(o){
 if(!o||mode!=='play'||m)return;
 s.seen[o.id]=true;const miss=need(o.requires||[]);
 if(o.line)notify(o.line);
 if(o.action==='exit'){
  if(miss.length){notify('门仍锁着。还缺：'+miss.map(k=>names[k]||k).join('、'));return;}
  jump(o.next);return;
 }
 if(o.action==='route'){branch(o);return;}
 if(o.action==='end'){
  if(miss.length||!s.done.dispatch){notify('两盏接收灯还没同时亮起。');return;}
  ending();return;
 }
 if(o.action==='puzzle'){
  const absent=need([...new Set([...(req[o.id]||[]),...(o.requires||[])])]);
  if(absent.length){openModal({type:'paper',title:titles[o.id]||o.label,text:(o.text?o.text+'\n':'')+'这个装置目前缺少：'+absent.map(k=>names[k]||k).join('、')+'。'});return;}
  openModal({type:'puzzle',id:o.id,title:titles[o.id]||o.label,text:o.text||''});return;
 }
 if(miss.length){notify('还不能动它。缺少：'+miss.map(k=>names[k]||k).join('、'));return;}
 const k=getItem(o);if(k){give(k,o);refreshBag();tone(505);}
 openModal({type:'paper',title:o.label,text:o.text||o.line||'已仔细查看。',status:k?'已带走：'+(names[k]||o.label):''});save();
}
const ev=[['00:08','覆写落盘'],['23:39','值班签领'],['23:34','状态平稳'],['23:42','呼叫抢救']];
const made=[10,10,12,10,3,5,6,10,3];
const rotate=(x,n)=>((x<<n)|(x>>(4-n)))&15;
const glyph={1:'╵',2:'╶',3:'└',4:'╷',5:'│',6:'┌',7:'├',8:'╴',9:'┘',10:'─',11:'┴',12:'┐',13:'┤',14:'┬',15:'┼'};
function circuit(){
 let values=made.map((v,i)=>rotate(v,s.p.relay[i])),seen=new Set(),work=values[0]&8?[0]:[];
 while(work.length){let i=work.shift();if(seen.has(i))continue;seen.add(i);let [x,y]=[i%3,Math.floor(i/3)];for(const [dx,dy,b,other] of [[0,-1,1,4],[1,0,2,8],[0,1,4,1],[-1,0,8,2]]){let X=x+dx,Y=y+dy,j=Y*3+X;if(X>=0&&X<3&&Y>=0&&Y<3&&(values[i]&b)&&(values[j]&other))work.push(j);}}
 return {values,seen,pass:seen.has(8)&&!!(values[8]&2)};
}
const chain=[['id','◈','物证：双底片'],['clock','▣','记录：原始审计'],['permit','◇','授权：镜面与留底']];
function drawModal(focus=''){
 if(!m)return;
 let inner='';
 if(m.type==='paper')inner='<div class="paper">'+esc(m.text)+'</div>';
 if(m.type==='route')inner='<div class="paper">'+esc(m.text)+'</div><div class="bar note">'+B('routeGo','走这条路','','primary')+B('dismiss','再看看')+'</div>';
 if(m.type==='map'){
  const {grid}=now(),w=grid[0].length,pose=eng.pose(),cells=s.positions[s.level]||{};
  inner='<div class="map-visual" style="grid-template-columns:repeat('+w+',1fr)" aria-label="探索地图">'+grid.map((row,y)=>[...row].map((c,x)=>'<i class="'+(c==='.'?'open ':'')+(cells[y*w+x]?'seen ':'')+(x===Math.floor(pose.x)&&y===Math.floor(pose.y)?'you':'')+'">'+(x===Math.floor(pose.x)&&y===Math.floor(pose.y)?'<em style="transform:rotate('+pose.a+'rad)">➤</em>':'')+'</i>').join('')).join('')+'</div><p class="ann">上北右东。金色箭头是你的位置与朝向，青色是走过的区域。门要走近才能打开。</p>';
 }
 if(m.type==='puzzle'){
  const p=s.p;
  if(m.id==='radio'){
   inner='<div class="machine"><div class="screen" id="meter"></div><svg class="wave" viewBox="0 0 500 70" aria-hidden="true"><path id="wave" fill="none" stroke="#b1ffed" stroke-width="2"></path></svg></div><label class="control-row">频率<input data-range="freq" aria-label="调节接收频率" type="range" min="86" max="96" step=".1" value="'+p.radio[0]+'"></label><label class="control-row">增益<input data-range="gain" aria-label="调节接收增益" type="range" min="0" max="100" step="1" value="'+p.radio[1]+'"></label>'+B('apply','录下当前信号','radio','primary');
  }
  if(m.id==='film'){
   inner='<div class="film" aria-label="底片可拖动，也可用下方方向按钮"><div class="plate" style="transform:translate(-50%,-50%)">△</div><div class="plate movable" id="movable">▲</div></div><div class="bar note">'+[['left','←'],['right','→'],['up','↑'],['down','↓'],['rotate','旋转 90°']].map(([k,t])=>B('film',t,k)).join('')+B('apply','压合扫描','film','primary')+'</div>';
  }
  if(m.id==='audit'){
   inner='<span class="mono">已排入播放轨</span><div class="rail">'+Array.from({length:4},(_,i)=>p.audit[i]===undefined?'<button disabled>空轨 '+(i+1)+'</button>':B('unclip',ev[p.audit[i]][0]+' '+ev[p.audit[i]][1],i,'on')).join('')+'</div><span class="mono">磁带箱</span><div class="rail">'+ev.map(([t,n],i)=>B('clip',t+' '+n,i,'',p.audit.includes(i))).join('')+'</div>'+B('apply','播放完整序列','audit','primary');
  }
  if(m.id==='relay'){
   let c=circuit();
   inner='<div class="machine"><p class="mono">电源 ↦ 西北角 / 东南角 ↦ 独立中继</p><div class="cells">'+c.values.map((v,i)=>B('turn',glyph[v],i,c.seen.has(i)?'powered':'')).join('')+'</div></div>'+B('apply','送电并复制授权','relay','primary');
  }
  if(m.id==='dispatch'){
   inner='<span class="mono">选择证物</span><div class="rack">'+chain.map(([id,ic,t])=>B('select',ic+' '+t,id,pick===id?'on':'',p.dispatch.includes(id))).join('')+'</div><span class="mono">接入同形接口</span><div class="rack">'+[2,0,1].map(i=>{const [id,ic]=chain[i];return B('connect',ic,id,p.dispatch.includes(id)?'on':'',p.dispatch.includes(id));}).join('')+'</div><span class="mono">发出后取两个独立回执</span><div class="rack">'+[['ward','专案组'],['depot','外部保全']].map(([id,n])=>B('receipt',n,id,p.receipt.includes(id)?'on':'',p.dispatch.length!==3||p.receipt.includes(id))).join('')+'</div>';
  }
 }
 const output=m.text&&m.type==='puzzle'?'<p class="ann">'+esc(m.text)+'</p>':'';
 device.innerHTML='<header><h2 id="deviceTitle" tabindex="-1">'+esc(m.title)+'</h2>'+B('dismiss','关闭')+'</header>'+output+inner+'<p id="modalStatus" class="status" role="status">'+esc(status)+'</p>';
 if(m.id==='radio')paintRadio();if(m.id==='film')paintFilm();
 if(focus){const el=device.querySelector(focus);el?.focus({preventScroll:true});}
}
function paintFilm(){const e=$('#movable');if(e){let [x,y,a]=s.p.film;e.style.transform='translate(calc(-50% + '+x*15+'px),calc(-50% + '+y*15+'px)) rotate('+a+'deg)';}}
function paintRadio(){const meter=$('#meter'),wave=$('#wave');if(!meter||!wave)return;const [f,g]=s.p.radio;meter.textContent=f.toFixed(1)+' MHz · '+g+'%';const good=Math.abs(f-91.5)<.051&&g>=45&&g<=65;let d='M0 35';for(let x=1;x<=125;x++){let y=good?35+(x===33?-21:x===34?22:x===79?-21:x===80?22:0):35+Math.sin(x*9.31+f)*Math.min(25,3+Math.abs(f-91.5)*8);d+='L'+(x*4)+' '+y;}wave.setAttribute('d',d);}
function apply(id){
 if(id==='radio'){let [f,g]=s.p.radio;return Math.abs(f-91.5)<.051&&g>=45&&g<=65?done(id,'双脉冲锁定。苏晓：我在以南地下 C-02。别让白灯那边的人找到我。'):(status='有信号但还是重复播报。核对频段牌，把增益拨到绿色区间。');}
 if(id==='film')return s.p.film.every(i=>i===0)?done(id,'D-17 同时出现在事前物证与生还者入院照片：归档姓名被换。'):(status='银锁圆心及三角缺口还没有重合。');
 if(id==='audit')return s.p.audit.join(',')==='2,1,3,0'?done(id,'交接与审计指向同一矛盾：23:39 有临时医嘱，确认字段到次日才被覆写。'):(status='起始与末尾不连贯。先排真实发生的时间。');
 if(id==='relay')return circuit().pass?done(id,'两端连通。李梅英经手、郑远山授权的双栏记录已经复制。'):(status='有线路还没接通，右下出口没有电。');
}
function newGame(){s=blank();jump(0);}
root.addEventListener('click',e=>{
 const el=e.target.closest('[data-a]');if(!el||el.disabled)return;
 const a=el.dataset.a,v=el.dataset.v;
 if(a==='home'){home();return;}
 if(a==='sound'){soundOn=!soundOn;el.textContent=soundOn?'音效开':'音效关';ambience(soundOn);tone();return;}
 if(a==='new'){if(s&&!window.confirm('新建调查会覆盖这个重制版的本机进度，不影响旧版。继续吗？'))return;story=0;intro();return;}
 if(a==='continue'){if(s.ending)ending();else jump(s.level,s.pose);return;}
 if(a==='introNext'){if(story+1<CASE.intro.length){story++;intro();}else newGame();return;}
 if(a==='introSkip'){newGame();return;}
 if(a==='rewind'){s.ending=null;s.route=null;delete s.items.original;delete s.items.receipts;delete s.done.dispatch;s.p.dispatch=[];s.p.receipt=[];jump(levels.findIndex(l=>l.objects.some(o=>o.action==='route')));return;}
 if(mode!=='play')return;
 if(a==='interact'&&!m){eng.interact();return;}
 if(a==='flash'&&!m){const on=!eng.getFlashlight?.();eng.setFlashlight?.(on);el.setAttribute('aria-pressed',String(on));tone();return;}
 if(a==='map'&&!m){openModal({type:'map',title:'勘查地图'});return;}
 if(a==='hint'&&!m){notify(tips[s.level]||now().objective);return;}
 if(a==='item'&&!m&&s.items[v]){openModal({type:'paper',title:s.items[v].label,text:s.items[v].text||'已收录到案卷。'});return;}
 if(!m)return;
 if(a==='dismiss'){closeModal();return;}
 if(a==='routeGo'&&m.type==='route'){let {o,route}=m;s.route=route;if(route==='north')delete s.items.original;jump(o.next);notify(route==='east'?'苏晓：我穿过东廊。外侧接应处看见了我的回灯。':'苏晓：我先到北侧接应点。今天不把活人留在这里。');return;}
 if(m.type!=='puzzle')return;
 if(a==='apply'&&v===m.id)apply(v);
 if(a==='film'&&m.id==='film'){let d=s.p.film;if(v==='rotate')d[2]=(d[2]+90)%360;else{let i=['up','down'].includes(v)?1:0;d[i]=Math.max(-5,Math.min(5,d[i]+(['up','left'].includes(v)?-1:1)));}status='';}
 if(a==='clip'&&m.id==='audit'&&!s.p.audit.includes(+v))s.p.audit.push(+v);
 if(a==='unclip'&&m.id==='audit')s.p.audit.splice(+v,1);
 if(a==='turn'&&m.id==='relay')s.p.relay[+v]=(s.p.relay[+v]+1)%4;
 if(a==='select'&&m.id==='dispatch')pick=v;
 if(a==='connect'&&m.id==='dispatch'){if(pick===v&&!s.p.dispatch.includes(v)){s.p.dispatch.push(v);pick=null;status='物证端口亮绿。';}else status='接口不匹配。先选证物，再选同形接口。';}
 if(a==='receipt'&&m.id==='dispatch'&&s.p.dispatch.length===3&&!s.p.receipt.includes(v)){s.p.receipt.push(v);status='签收 '+s.p.receipt.length+'/2';if(s.p.receipt.length===2)done('dispatch','两端都已签收。苏晓：现在，写上我的名字。');}
 tone();save();drawModal('[data-a="'+a+'"][data-v="'+v+'"]:not(:disabled)');
});
root.addEventListener('input',e=>{const k=e.target.dataset.range;if(m?.id==='radio'&&k){s.p.radio[k==='freq'?0:1]=+e.target.value;status='';paintRadio();save();}});
let drag=null;
root.addEventListener('pointerdown',e=>{
 const k=e.target.closest('[data-hold]');if(k){k.setPointerCapture(e.pointerId);eng.action(k.dataset.hold,true);return;}
 if(m?.id==='film'&&e.target.closest('#movable')){const plate=e.target;e.preventDefault();plate.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,p:[...s.p.film]};}
});
root.addEventListener('pointermove',e=>{if(!drag||m?.id!=='film')return;for(const i of [0,1]){const d=i===0?e.clientX-drag.x:e.clientY-drag.y;s.p.film[i]=Math.max(-5,Math.min(5,drag.p[i]+Math.round(d/15)));}paintFilm();});
for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,e=>{const k=e.target.closest('[data-hold]');if(k)eng.action(k.dataset.hold,false);if(drag){drag=null;save();}});
document.addEventListener('keydown',e=>{
 if(e.code==='Escape'&&m){e.preventDefault();closeModal();}
 if(e.code==='Tab'&&m){const bs=[...device.querySelectorAll('button:not(:disabled),input')];if(e.shiftKey&&document.activeElement===bs[0]){e.preventDefault();bs.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===bs.at(-1)){e.preventDefault();bs[0]?.focus();}}
});
window.addEventListener('pagehide',()=>{if(mode==='play'&&s){s.pose=eng.pose();save();}});
home();
})();
