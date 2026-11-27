import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,legal,play,checked,pseudo,hasMove,type Board,type Piece} from '../shared/rules.js';
const pos=(x:number,y:number)=>({x,y});
function empty():Board {return Array.from({length:10},()=>Array<Piece|null>(9).fill(null));}
function kings():Board {const b=empty();b[0][4]={side:'black',kind:'k'};b[9][4]={side:'red',kind:'k'};return b;}
test('initial setup and first turn',()=>{const s=initial();assert.equal(s.board.flat().filter(Boolean).length,32);assert.equal(s.turn,'red');assert.equal(checked(s.board,'red'),false);assert.equal(checked(s.board,'black'),false);});
test('valid pawn move and immutable state',()=>{const s=initial();const n=play(s,{from:pos(0,6),to:pos(0,5)});assert.ok(n);assert.equal(n.turn,'black');assert.equal(s.board[6][0]?.kind,'p');assert.equal(n.board[5][0]?.kind,'p');});
test('turn and coordinates validated',()=>{const s=initial();assert.equal(play(s,{from:pos(0,3),to:pos(0,4)}),null);assert.equal(legal(s.board,'red',pos(-1,0),pos(0,0)),false);});
test('pawn cannot cross sideways before river or go backward',()=>{const b=initial().board;assert.equal(pseudo(b,pos(0,6),pos(1,6)),false);assert.equal(pseudo(b,pos(0,6),pos(0,7)),false);b[4][0]={side:'red',kind:'p'};assert.equal(pseudo(b,pos(0,4),pos(1,4)),true);});
test('horse leg blocks movement',()=>{const b=initial().board;assert.equal(pseudo(b,pos(1,9),pos(2,7)),true);b[8][1]={side:'red',kind:'p'};assert.equal(pseudo(b,pos(1,9),pos(2,7)),false);});
test('elephant eye and river',()=>{const b=empty();b[5][2]={side:'red',kind:'e'};assert.equal(pseudo(b,pos(2,5),pos(4,3)),false);assert.equal(pseudo(b,pos(2,5),pos(4,7)),true);b[6][3]={side:'red',kind:'p'};assert.equal(pseudo(b,pos(2,5),pos(4,7)),false);});
test('cannon captures with exactly one screen',()=>{const b=empty();b[8][1]={side:'red',kind:'c'};b[2][1]={side:'black',kind:'h'};assert.equal(pseudo(b,pos(1,8),pos(1,2)),false);b[5][1]={side:'red',kind:'p'};assert.equal(pseudo(b,pos(1,8),pos(1,2)),true);assert.equal(pseudo(b,pos(1,8),pos(1,3)),false);b[4][1]={side:'red',kind:'p'};assert.equal(pseudo(b,pos(1,8),pos(1,2)),false);});
test('rook blocked and advisor palace',()=>{const b=initial().board;assert.equal(pseudo(b,pos(0,9),pos(0,5)),false);assert.equal(pseudo(b,pos(3,9),pos(4,8)),true);assert.equal(pseudo(b,pos(3,9),pos(2,8)),false);});
test('flying generals prevent exposing file',()=>{const b=kings();assert.equal(checked(b,'red'),true);b[5][4]={side:'red',kind:'r'};assert.equal(checked(b,'red'),false);assert.equal(legal(b,'red',pos(4,5),pos(3,5)),false);});
test('check and self-check',()=>{const b=kings();b[4][4]={side:'black',kind:'r'};assert.equal(checked(b,'red'),true);b[8][0]={side:'red',kind:'r'};assert.equal(legal(b,'red',pos(0,8),pos(0,7)),false);assert.equal(legal(b,'red',pos(0,8),pos(4,8)),true);});
test('checkmate and stalemate end the game',()=>{const b=kings();b[8][4]={side:'red',kind:'p'};b[2][3]={side:'red',kind:'r'};b[2][5]={side:'red',kind:'r'};b[2][4]={side:'red',kind:'r'};assert.equal(checked(b,'black'),true);assert.equal(hasMove(b,'black'),false);b[2][4]=null;b[3][4]={side:'red',kind:'p'};assert.equal(checked(b,'black'),false);assert.equal(hasMove(b,'black'),true);b[1][0]={side:'red',kind:'r'};assert.equal(hasMove(b,'black'),false);});

import {chooseMove} from '../shared/cpu.js';
test('CPU returns a legal move for either side without mutating board',()=>{
  for(const turn of ['red','black'] as const){
    const s={...initial(),turn};const before=JSON.stringify(s);
    const m=chooseMove(s);assert.ok(m);assert.equal(legal(s.board,turn,m.from,m.to),true);
    assert.equal(JSON.stringify(s),before);assert.ok(play(s,m));
  }
});
test('CPU captures an undefended rook',()=>{
  const b=kings();b[5][4]={side:'red',kind:'p'};b[8][0]={side:'red',kind:'r'};b[4][0]={side:'black',kind:'r'};
  const s={...initial(),board:b};const m=chooseMove(s);
  assert.deepEqual(m,{from:pos(0,8),to:pos(0,4)});
});
test('CPU does not move after game end or with no legal moves',()=>{
  assert.equal(chooseMove({...initial(),winner:'red'}),null);
  const b=kings();b[8][4]={side:'red',kind:'p'};b[2][3]={side:'red',kind:'r'};b[2][5]={side:'red',kind:'r'};b[2][4]={side:'red',kind:'r'};
  assert.equal(chooseMove({...initial(),board:b,turn:'black'}),null);
});
