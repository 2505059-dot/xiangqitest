import {initial,play,targets,checked,other,type Pos,type Move,type Side,type State} from '../shared/rules.js';
type Ack={ok:boolean;error?:string;code?:string;side?:Side;token?:string};
type Socket={connected:boolean;on:(event:string,handler:(...args:any[])=>void)=>void;emit:(event:string,...args:any[])=>void};
declare const io:()=>Socket;
const socket=io();
function el<T extends HTMLElement=HTMLElement>(id:string):T{return document.getElementById(id) as T;}
const board=document.getElementById('board') as unknown as SVGSVGElement;
const codeInput=el<HTMLInputElement>('code');
const notice=(s:string)=>{el('notice').textContent=s;};
let state=initial(),mode:'local'|'cpu'|'online'|'replay'='local',selected:Pos|null=null;
let seat:{code:string;side:Side;token:string}|null=null;
let connected={red:false,black:false},pending=false,moveCount=0,replayStates:State[]=[],replayIndex=0;
let cpuWorker:Worker|null=null;
const labels={red:{k:'帥',a:'仕',e:'相',h:'馬',r:'車',c:'炮',p:'兵'},black:{k:'將',a:'士',e:'象',h:'馬',r:'車',c:'砲',p:'卒'}};
const sideName=(s:Side)=>s==='red'?'紅方':'黒方';
const reasons:Record<string,string>={checkmate:'詰み',stalemate:'合法手なし',resign:'投了'};
const eq=(a:Pos|null,b:Pos)=>a?.x===b.x&&a.y===b.y;
const ns='http://www.w3.org/2000/svg';
function svg(tag:string,attrs:Record<string,string|number>,text?:string){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text)n.textContent=text;board.appendChild(n);return n;}
const flip=()=>mode==='online'&&seat?.side==='black';
const xy=(p:Pos):[number,number]=>[40+40*(flip()?8-p.x:p.x),40+40*(flip()?9-p.y:p.y)];
function line(x1:number,y1:number,x2:number,y2:number){svg('line',{x1,y1,x2,y2,stroke:'#81502e','stroke-width':1.2});}
function playable(){return !state.winner&&!pending&&(mode==='local'||(mode==='cpu'&&state.turn==='red')||(mode==='online'&&socket.connected&&seat?.side===state.turn&&connected.red&&connected.black));}
function render(){
  board.replaceChildren();svg('rect',{x:0,y:0,width:400,height:440,rx:7,fill:'#e8c48d'});
  for(let y=0;y<10;y++)line(40,40+y*40,360,40+y*40);
  for(let x=0;x<9;x++){const px=40+x*40;if(x===0||x===8)line(px,40,px,400);else{line(px,40,px,200);line(px,240,px,400);}}
  line(160,40,240,120);line(240,40,160,120);line(160,320,240,400);line(240,320,160,400);
  svg('text',{x:110,y:227,'text-anchor':'middle','font-size':19,fill:'#81502e','font-family':'serif'},'楚 河');
  svg('text',{x:290,y:227,'text-anchor':'middle','font-size':19,fill:'#81502e','font-family':'serif'},'漢 界');
  if(state.last)for(const p of [state.last.from,state.last.to]){const [cx,cy]=xy(p);svg('rect',{x:cx-18,y:cy-18,width:36,height:36,rx:6,fill:'#ad8a38',opacity:.45});}
  const legal=selected?targets(state.board,state.turn,selected):[];
  for(let y=0;y<10;y++)for(let x=0;x<9;x++){
    const p={x,y},piece=state.board[y][x],[cx,cy]=xy(p),active=eq(selected,p),target=legal.some(t=>eq(t,p));
    if(piece){
      const color=piece.side==='red'?'#a63228':'#292b29';
      svg('circle',{cx,cy:cy+2,r:18,fill:'#a67c4b'});
      svg('circle',{cx,cy,r:17.5,fill:active?'#ffe49b':'#fdf0cf',stroke:color,'stroke-width':active?2.8:1.3});
      svg('circle',{cx,cy,r:14.2,fill:'none',stroke:color,'stroke-width':.7});
      svg('text',{x:cx,y:cy+7,'text-anchor':'middle','font-size':21,'font-weight':700,'font-family':'serif',fill:color},labels[piece.side][piece.kind]);
    }
    if(target)svg('circle',{cx,cy,r:piece?18.5:5,fill:piece?'none':'#1b7851',stroke:'#1b7851','stroke-width':piece?2.5:0});
    const hit=svg('rect',{x:cx-19,y:cy-19,width:38,height:38,fill:'transparent','data-square':x+','+y});
    hit.addEventListener('click',()=>clickSquare(p));
  }
  const top:Side=flip()?'red':'black',bottom:Side=other(top);
  const cards=document.querySelectorAll('.player');
  [top,bottom].forEach((s,i)=>{const c=cards[i];c.querySelector('.dot')!.className='dot '+s;c.querySelector('strong')!.textContent=sideName(s);c.querySelector('span:last-child')!.textContent=mode==='online'?(seat?.side===s?'あなた · ':'')+(connected[s]?'接続中':'未接続'):mode==='cpu'?(s==='red'?'あなた':'CPU')+(state.turn===s&&!state.winner?' · 手番':''):state.turn===s&&!state.winner?'手番':'';});
  el('status').textContent=state.winner?sideName(state.winner)+'の勝ち · '+(reasons[state.reason||'']||'終了'):mode==='cpu'&&pending?'CPU 思考中…':mode==='replay'?'棋譜再生 · '+sideName(state.turn):mode==='online'&&(!socket.connected||!connected.red||!connected.black)?'対戦相手の接続を待っています':sideName(state.turn)+'の手番'+(checked(state.board,state.turn)?' · 王手！':'');
  el('room').textContent=mode==='online'&&seat?'ルーム '+seat.code+' / '+sideName(seat.side)+' / '+moveCount+'手':mode==='replay'?'棋譜再生中':mode==='cpu'?'あなた：紅方 / CPU：黒方':'同じ端末で二人対戦';
  el('copy').hidden=mode!=='online'||!seat;el('resign').hidden=mode!=='online'||!connected.black||!!state.winner;
  el('replay').hidden=mode!=='replay';el<HTMLButtonElement>('prev').disabled=replayIndex<=0;el<HTMLButtonElement>('next').disabled=replayIndex>=replayStates.length-1;
  if(mode==='replay')el('step').textContent=replayIndex+' / '+(replayStates.length-1)+' 手';
}
function clickSquare(p:Pos){
  if(!playable())return;
  const piece=state.board[p.y][p.x];if(piece?.side===state.turn){selected=eq(selected,p)?null:p;render();return;}
  if(!selected)return;const move={from:selected,to:p};const next=play(state,move);if(!next)return;
  selected=null;if(mode==='local'){state=next;render();return;}
  if(mode==='cpu'){state=next;render();if(!state.winner)think();return;}
  pending=true;render();socket.emit('game:move',move,(a:Ack)=>{pending=false;if(!a.ok)notice(a.error||'エラー');render();});
}
function stopCpu(){if(cpuWorker){cpuWorker.terminate();cpuWorker=null;}pending=false;}
function think(){
  if(mode!=='cpu'||state.winner||state.turn!=='black')return;
  stopCpu();pending=true;render();
  try{
    const worker=new Worker(new URL('./cpu-worker.js',import.meta.url),{type:'module'});cpuWorker=worker;
    worker.onmessage=(event:MessageEvent<Move|null>)=>{
      if(cpuWorker!==worker||mode!=='cpu')return;
      stopCpu();const next=event.data?play(state,event.data):null;
      if(next){state=next;render();}else{notice('CPU の着手に失敗しました。新規対局を開始してください。');render();}
    };
    worker.onerror=()=>{if(cpuWorker!==worker)return;stopCpu();notice('CPU を起動できませんでした。新規対局を開始してください。');render();};
    worker.postMessage(state);
  }catch{stopCpu();notice('CPU を起動できませんでした。新規対局を開始してください。');render();}
}
function resetLocal(){stopCpu();socket.emit('room:leave');seat=null;mode='local';state=initial();selected=null;pending=false;notice('');render();}
el('local').onclick=resetLocal;
el('cpu').onclick=()=>{resetLocal();mode='cpu';render();};
function onJoin(a:Ack){if(!a.ok){notice(a.error||'接続エラー');return;}stopCpu();seat={code:a.code!,side:a.side!,token:a.token!};mode='online';state=initial();connected={red:false,black:false};selected=null;pending=false;notice('');render();}
el('create').onclick=()=>{if(!socket.connected){notice('サーバーに接続できません。');return;}socket.emit('room:create',onJoin);};
el('join').onclick=()=>{if(!socket.connected){notice('サーバーに接続できません。');return;}socket.emit('room:join',codeInput.value,onJoin);};
el('resign').onclick=()=>{if(confirm('投了しますか？'))socket.emit('game:resign',(a:Ack)=>{if(!a.ok)notice(a.error||'エラー');});};
el('copy').onclick=()=>{if(!seat)return;codeInput.value=seat.code;codeInput.select();try{const ok=document.execCommand('copy');notice(ok?'コードをコピーしました':'選択されたコードをコピーしてください。');}catch{notice('選択されたコードをコピーしてください。');}};
socket.on('room:state',(r:{code:string;state:State;connected:{red:boolean;black:boolean};moveCount:number})=>{if(mode!=='online'||r.code!==seat?.code)return;state=r.state;connected=r.connected;moveCount=r.moveCount;selected=null;render();if(state.winner)void loadHistory();});
socket.on('notice',(s:string)=>notice(s));
socket.on('game:saved',()=>void loadHistory());
socket.on('disconnect',()=>{if(mode==='online'){pending=false;notice('接続が切れました。再接続中…');render();}});
socket.on('connect',()=>{if(mode==='online'&&seat)socket.emit('room:resume',seat,onJoin);});
type RecordRow={id:number;room_code:string;winner:Side;reason:string;move_count:number;finished_at:string};
async function loadHistory(){
  const container=el('records');container.textContent='読み込み中…';
  try{const res=await fetch('/api/games');if(!res.ok)throw Error();const rows:RecordRow[]=await res.json();container.replaceChildren();
    if(!rows.length)container.textContent='まだ対局がありません。';
    for(const r of rows){const b=document.createElement('button');b.textContent='#'+r.id+' · '+sideName(r.winner)+'勝ち · '+r.move_count+'手';b.onclick=()=>void replay(r.id);container.append(b);}
  }catch{container.textContent='履歴を取得できません。';}
}
async function replay(id:number){
  if(mode==='online'&&!state.winner){notice('対局終了後に復盤してください。');return;}
  try{const res=await fetch('/api/games/'+id);if(!res.ok)throw Error();const record:{moves:Move[];winner:Side;reason:string}=await res.json();const states=[initial()];
    for(const move of record.moves){const n=play(states[states.length-1],move);if(!n)throw Error();states.push(n);}
    states[states.length-1]={...states[states.length-1],winner:record.winner,reason:record.reason};
    if(mode==='online'&&!state.winner)return;
    stopCpu();socket.emit('room:leave');seat=null;mode='replay';selected=null;replayStates=states;replayIndex=0;state=states[0];render();
  }catch{notice('棋譜を再生できません。');}
}
el('history').onclick=()=>void loadHistory();
el('prev').onclick=()=>{if(replayIndex>0){state=replayStates[--replayIndex];render();}};
el('next').onclick=()=>{if(replayIndex<replayStates.length-1){state=replayStates[++replayIndex];render();}};
el('exitReplay').onclick=resetLocal;
render();void loadHistory();
