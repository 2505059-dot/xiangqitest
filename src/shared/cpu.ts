import {other, targets, type Board, type Kind, type Move, type Side, type State} from './rules.js';

// Small two-ply minimax: material and modest positional bonuses.
// No external engine, dependencies, network calls or random illegal moves.
const value: Record<Kind,number> = {k:10000,r:900,c:450,h:400,e:200,a:200,p:100};
function moves(board:Board,side:Side):Move[] {
  const result:Move[]=[];
  for(let y=0;y<10;y++)for(let x=0;x<9;x++){
    if(board[y][x]?.side!==side)continue;
    const from={x,y};
    for(const to of targets(board,side,from))result.push({from,to});
  }
  return result;
}
function apply(board:Board,{from,to}:Move):Board {
  const next=board.map(row=>row.slice());
  next[to.y][to.x]=next[from.y][from.x];
  next[from.y][from.x]=null;
  return next;
}
function evaluate(board:Board,side:Side):number {
  let score=0;
  for(let y=0;y<10;y++)for(let x=0;x<9;x++){
    const p=board[y][x];if(!p)continue;
    const advance=p.side==='red'?9-y:y;
    let points=value[p.kind];
    if(p.kind==='p')points+=advance*8+(advance>=5?35:0);
    if(p.kind==='h'||p.kind==='c')points+=(4-Math.abs(4-x))*5+Math.min(advance,5)*3;
    score+=(p.side===side?1:-1)*points;
  }
  return score;
}
export function chooseMove(state:State):Move|null {
  if(state.winner)return null;
  const side=state.turn,opponent=other(side);
  let best:Move|null=null,bestScore=-Infinity;
  for(const move of moves(state.board,side)){
    const next=apply(state.board,move);
    const replies=moves(next,opponent);
    if(!replies.length)return move; // mate or stalemate: a win in Xiangqi
    let worst=Infinity;
    for(const reply of replies){
      worst=Math.min(worst,evaluate(apply(next,reply),side));
      if(worst<bestScore)break;
    }
    if(worst>bestScore){bestScore=worst;best=move;}
  }
  return best;
}
