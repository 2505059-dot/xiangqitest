import express from 'express';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import {Server} from 'socket.io';
import mysql, {type RowDataPacket} from 'mysql2/promise';
import {initial,play,other,type Move,type Side,type State} from './shared/rules.js';

const app=express(),http=createServer(app),io=new Server(http,{maxHttpBufferSize:16384});
const pool=mysql.createPool({host:process.env.DB_HOST||'db',user:process.env.DB_USER||'xiangqi',password:process.env.DB_PASSWORD||'xiangqi_class_demo_only',database:process.env.DB_NAME||'xiangqi',connectionLimit:5});
app.disable('x-powered-by');
app.use('/assets',express.static(resolve('dist')));
app.use(express.static(resolve('public')));
app.get('/api/health',async(_req,res)=>{try{await pool.query('SELECT 1');res.json({ok:true});}catch{res.status(503).json({ok:false});}});
app.get('/api/games',async(_req,res)=>{try{const [rows]=await pool.query('SELECT id,room_code,winner,reason,move_count,finished_at FROM games ORDER BY id DESC LIMIT 20');res.json(rows);}catch{res.status(503).json({error:'DB unavailable'});}});
app.get('/api/games/:id',async(req,res)=>{try{if(!/^\d{1,15}$/.test(req.params.id)){res.sendStatus(400);return;}const [rows]=await pool.execute<RowDataPacket[]>('SELECT id,room_code,winner,reason,move_count,moves_json,finished_at FROM games WHERE id=?',[req.params.id]);if(!rows.length){res.sendStatus(404);return;}const row=rows[0];res.json({...row,moves:typeof row.moves_json==='string'?JSON.parse(row.moves_json):row.moves_json,moves_json:undefined});}catch{res.sendStatus(503);}});
type Seat={token:string;socketId:string|null};
type Room={code:string;state:State;red:Seat;black:Seat|null;moves:Move[];touched:number};
const rooms=new Map<string,Room>();
type Reply=(v:{ok:boolean;error?:string;code?:string;side?:Side;token?:string})=>void;
const fail=(ack:Reply|undefined,error:string)=>{if(typeof ack==='function')ack({ok:false,error});};
function publicRoom(r:Room){return {code:r.code,state:r.state,connected:{red:!!r.red.socketId,black:!!r.black?.socketId},moveCount:r.moves.length};}
function broadcast(r:Room){io.to(r.code).emit('room:state',publicRoom(r));}
function newSeat(id:string):Seat{return {socketId:id,token:randomBytes(24).toString('hex')};}
async function persist(r:Room){
  try{await pool.execute('INSERT INTO games(room_code,winner,reason,move_count,moves_json) VALUES (?,?,?,?,?)',[r.code,r.state.winner,r.state.reason,r.moves.length,JSON.stringify(r.moves)]);io.to(r.code).emit('game:saved');}
  catch(e){console.error('Failed to save game',e);io.to(r.code).emit('notice','棋譜の保存に失敗しました。');}
}
io.on('connection',socket=>{
  let current:{room:Room;side:Side}|null=null;
  function detach(){
    if(!current)return;
    const {room,side}=current;const seat=room[side];
    if(seat?.socketId===socket.id)seat.socketId=null;
    socket.leave(room.code);room.touched=Date.now();current=null;broadcast(room);
  }
  function attach(room:Room,side:Side,seat:Seat,ack:Reply){
    current={room,side};seat.socketId=socket.id;room.touched=Date.now();socket.join(room.code);
    ack({ok:true,code:room.code,side,token:seat.token});broadcast(room);
  }
  socket.on('room:create',(ack:Reply)=>{
    if(typeof ack!=='function')return;
    if(rooms.size>=100)return fail(ack,'ルームが満員です。');
    detach();let code:string;do{code=randomBytes(3).toString('hex').toUpperCase();}while(rooms.has(code));
    const room:Room={code,state:initial(),red:newSeat(socket.id),black:null,moves:[],touched:Date.now()};rooms.set(code,room);attach(room,'red',room.red,ack);
  });
  socket.on('room:join',(value:unknown,ack:Reply)=>{
    if(typeof ack!=='function')return;
    const code=typeof value==='string'?value.trim().toUpperCase():'';
    const room=rooms.get(code);if(!room||room.black||room.state.winner||current?.room===room)return fail(ack,'参加できないルームです。');
    detach();room.black=newSeat(socket.id);attach(room,'black',room.black,ack);
  });
  socket.on('room:resume',(value:unknown,ack:Reply)=>{
    if(typeof ack!=='function')return;
    if(!value||typeof value!=='object')return fail(ack,'再接続できません。');
    const {code,token}=value as {code?:unknown;token?:unknown};const room=typeof code==='string'?rooms.get(code):undefined;
    if(!room||typeof token!=='string')return fail(ack,'ルームが終了しました。');
    const side:Side|null=room.red.token===token?'red':room.black?.token===token?'black':null;
    if(!side)return fail(ack,'再接続できません。');const seat=room[side]!;
    if(seat.socketId&&seat.socketId!==socket.id)return fail(ack,'既に接続されています。');
    detach();attach(room,side,seat,ack);
  });
  socket.on('room:leave',()=>detach());
  socket.on('game:move',(move:Move,ack:Reply)=>{
    if(typeof ack!=='function')return;
    if(!current)return fail(ack,'ルームに参加してください。');
    const {room,side}=current;
    if(room[side]?.socketId!==socket.id||!room.red.socketId||!room.black?.socketId||room.state.turn!==side)return fail(ack,'現在は着手できません。');
    const next=play(room.state,move);if(!next)return fail(ack,'その手は指せません。');
    // Copy only validated coordinates, never arbitrary client properties.
    const clean={from:{x:move.from.x,y:move.from.y},to:{x:move.to.x,y:move.to.y}};
    next.last=clean;room.state=next;room.moves.push(clean);room.touched=Date.now();
    ack({ok:true});broadcast(room);if(next.winner)void persist(room);
  });
  socket.on('game:resign',(ack:Reply)=>{
    if(typeof ack!=='function')return;
    if(!current||current.room.state.winner||!current.room.black)return fail(ack,'対局中ではありません。');
    const {room,side}=current;if(room[side]?.socketId!==socket.id)return fail(ack,'着手できません。');
    room.state={...room.state,winner:other(side),reason:'resign'};room.touched=Date.now();ack({ok:true});broadcast(room);void persist(room);
  });
  socket.on('disconnect',detach);
});
setInterval(()=>{const now=Date.now();for(const [code,r] of rooms){
  if(now-r.touched>60*60*1000&&!r.red.socketId&&!r.black?.socketId)rooms.delete(code);
}},60000).unref();
await pool.query(`CREATE TABLE IF NOT EXISTS games (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  room_code CHAR(6) NOT NULL,
  winner ENUM('red','black') NOT NULL,
  reason VARCHAR(20) NOT NULL,
  move_count INT UNSIGNED NOT NULL,
  moves_json JSON NOT NULL,
  finished_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
http.listen(3000,'0.0.0.0',()=>console.log('Xiangqi listening on port 3000'));
