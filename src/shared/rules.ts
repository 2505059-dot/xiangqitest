export type Side = 'red' | 'black';
export type Kind = 'k'|'a'|'e'|'h'|'r'|'c'|'p';
export type Piece = {side: Side; kind: Kind};
export type Board = (Piece|null)[][];
export type Pos = {x:number;y:number};
export type Move = {from:Pos;to:Pos};
export type State = {board:Board;turn:Side;winner:Side|null;reason:string|null;last:Move|null};
export const other = (s:Side):Side => s==='red'?'black':'red';
export function inside(p:Pos):boolean {
  return !!p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x>=0 && p.x<9 && p.y>=0 && p.y<10;
}
export function initial():State {
  const board:Board=Array.from({length:10},()=>Array<Piece|null>(9).fill(null));
  const row:Kind[]=['r','h','e','a','k','a','e','h','r'];
  for (const side of ['black','red'] as Side[]) {
    const back=side==='black'?0:9, cannon=side==='black'?2:7, pawn=side==='black'?3:6;
    row.forEach((kind,x)=>board[back][x]={kind,side});
    for(const x of [1,7]) board[cannon][x]={side,kind:'c'};
    for(const x of [0,2,4,6,8]) board[pawn][x]={side,kind:'p'};
  }
  return {board,turn:'red',winner:null,reason:null,last:null};
}
function palace(side:Side,p:Pos) {return p.x>=3&&p.x<=5&&(side==='red'?p.y>=7:p.y<=2);}
function home(side:Side,y:number) {return side==='red'?y>=5:y<=4;}
function between(b:Board,f:Pos,t:Pos):number {
  if(f.x!==t.x&&f.y!==t.y)return -1;
  const dx=Math.sign(t.x-f.x),dy=Math.sign(t.y-f.y);
  let n=0;
  for(let x=f.x+dx,y=f.y+dy;x!==t.x||y!==t.y;x+=dx,y+=dy)if(b[y][x])n++;
  return n;
}
// Pseudo-legal movement including attacks; king safety is checked separately.
export function pseudo(b:Board,f:Pos,t:Pos):boolean {
  if(!inside(f)||!inside(t)||(f.x===t.x&&f.y===t.y))return false;
  const p=b[f.y][f.x],q=b[t.y][t.x];
  if(!p||q?.side===p.side)return false;
  const dx=t.x-f.x,dy=t.y-f.y,ax=Math.abs(dx),ay=Math.abs(dy);
  switch(p.kind){
    case 'k':return (ax+ay===1&&palace(p.side,t))||(q?.kind==='k'&&dx===0&&between(b,f,t)===0);
    case 'a':return ax===1&&ay===1&&palace(p.side,t);
    case 'e':return ax===2&&ay===2&&home(p.side,t.y)&&!b[f.y+dy/2][f.x+dx/2];
    case 'h':return (ax===2&&ay===1&&!b[f.y][f.x+Math.sign(dx)])||(ax===1&&ay===2&&!b[f.y+Math.sign(dy)][f.x]);
    case 'r':return between(b,f,t)===0;
    case 'c':return between(b,f,t)===(q?1:0);
    case 'p':return (dx===0&&dy===(p.side==='red'?-1:1))||(!home(p.side,f.y)&&ay===0&&ax===1);
  }
}
export function checked(b:Board,side:Side):boolean {
  let king:Pos|undefined;
  for(let y=0;y<10;y++)for(let x=0;x<9;x++)if(b[y][x]?.side===side&&b[y][x]?.kind==='k')king={x,y};
  if(!king)return true;
  for(let y=0;y<10;y++)for(let x=0;x<9;x++)if(b[y][x]?.side===other(side)&&pseudo(b,{x,y},king))return true;
  return false;
}
function after(b:Board,f:Pos,t:Pos):Board {
  const next=b.map(r=>r.slice());next[t.y][t.x]=next[f.y][f.x];next[f.y][f.x]=null;return next;
}
export function legal(b:Board,side:Side,f:Pos,t:Pos):boolean {
  return inside(f)&&inside(t)&&b[f.y][f.x]?.side===side&&b[t.y][t.x]?.kind!=='k'&&pseudo(b,f,t)&&!checked(after(b,f,t),side);
}
export function targets(b:Board,side:Side,f:Pos):Pos[] {
  const out:Pos[]=[];
  for(let y=0;y<10;y++)for(let x=0;x<9;x++)if(legal(b,side,f,{x,y}))out.push({x,y});
  return out;
}
export function hasMove(b:Board,side:Side):boolean {
  for(let y=0;y<10;y++)for(let x=0;x<9;x++)if(b[y][x]?.side===side&&targets(b,side,{x,y}).length)return true;
  return false;
}
export function play(s:State,m:Move):State|null {
  if(s.winner||!m||!legal(s.board,s.turn,m.from,m.to))return null;
  const board=after(s.board,m.from,m.to),turn=other(s.turn),ended=!hasMove(board,turn);
  return {board,turn,winner:ended?s.turn:null,reason:ended?(checked(board,turn)?'checkmate':'stalemate'):null,last:m};
}
