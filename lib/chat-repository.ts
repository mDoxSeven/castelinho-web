import {rawDatabase} from './database';
import {requireCustomer} from './customer-auth';
import {requireStaff} from './staff-auth';
import {HttpError,limit,digest,safeEqual} from './server';
import {chatInput,chatReadInput,type ChatAudience,type ChatMessage,type ChatSummary} from './chat-domain';
type Access={guest?:boolean;orderId:number;publicId:string;type:ChatAudience;id:string;name:string;role:string|null};
type MessageRow={id:number;order_id:number;author_type:string;author_id:string;author_name:string;author_role:string|null;body:string;created_at:string};
const kitchenStatuses=['received','confirmed','preparing','ready'];
const firstName=(value:string)=>value.trim().split(/\s+/)[0]||'Equipe';
function checkAccess(access:Access){
  const db=rawDatabase();const order=db.prepare('SELECT id,customer_id,status FROM orders WHERE id=?').get(access.orderId) as {id:number;customer_id:string|null;status:string}|undefined;
  if(!order)throw new HttpError(404,'Conversa não encontrada.');
  if(access.type==='customer'){
    if(access.guest?order.customer_id!==null:order.customer_id!==access.id)throw new HttpError(404,'Conversa não encontrada na sua conta.');
  }else{
    const member=db.prepare('SELECT role,active FROM staff_members WHERE user_id=?').get(access.id) as {role:string;active:number}|undefined;
    if(!member?.active||!['admin','atendimento','cozinha'].includes(member.role))throw new HttpError(403,'Entre novamente na Área da equipe.');
    access.role=member.role;
    if(member.role==='cozinha'&&!kitchenStatuses.includes(order.status))throw new HttpError(404,'Esta conversa não está disponível para a cozinha.');
  }
}
async function authorize(request:Request,publicId:string,type:ChatAudience):Promise<Access>{
  if(type==='customer'&&request.headers.has('x-order-token')){
    const guest=rawDatabase().prepare('SELECT id,name,token_hash FROM orders WHERE public_id=? AND customer_id IS NULL').get(publicId) as {id:number;name:string;token_hash:string}|undefined;
    if(guest){
      const token=request.headers.get('x-order-token')??'';
      if(!/^[a-f0-9]{64}$/.test(token)||!safeEqual(guest.token_hash,await digest(token)))throw new HttpError(404,'Conversa não encontrada.');
      return {guest:true,orderId:guest.id,publicId,type,id:'guest:'+publicId,name:firstName(guest.name),role:null};
    }
  }
  const actor=type==='customer'?await requireCustomer(request):await requireStaff(request);
  const order=rawDatabase().prepare('SELECT id FROM orders WHERE public_id=?').get(publicId) as {id:number}|undefined;
  if(!order)throw new HttpError(404,'Conversa não encontrada.');
  const access:Access={orderId:order.id,publicId,type,id:actor.id,name:firstName(actor.name),role:'role' in actor?actor.role:null};
  checkAccess(access);return access;
}
function view(row:MessageRow,access:Access):ChatMessage{
  return {id:row.id,body:row.body,author:firstName(row.author_name),authorRole:row.author_type==='customer'?'Cliente':row.author_role==='cozinha'?'Cozinha':row.author_role==='atendimento'?'Atendimento':'Equipe',mine:row.author_type===access.type&&row.author_id===access.id,createdAt:row.created_at};
}
function summary(access:Access):ChatSummary{
  const db=rawDatabase();const own=db.prepare('SELECT last_read_id FROM order_chat_reads WHERE order_id=? AND reader_type=? AND reader_id=?').get(access.orderId,access.type,access.id) as {last_read_id:number}|undefined;
  const opposite=access.type==='customer'?'staff':'customer';
  const row=db.prepare('SELECT COALESCE(MAX(id),0) latestId,COALESCE(SUM(CASE WHEN author_type=? AND id>? THEN 1 ELSE 0 END),0) unread FROM order_messages WHERE order_id=?').get(opposite,own?.last_read_id??0,access.orderId) as {latestId:number;unread:number};
  const other=db.prepare('SELECT COALESCE(MAX(last_read_id),0) n FROM order_chat_reads WHERE order_id=? AND reader_type=?').get(access.orderId,opposite) as {n:number};
  return {...row,otherReadId:other.n};
}
function cursor(value:string|null){if(value===null)return null;if(!/^\d{1,15}$/.test(value))throw new HttpError(400,'Posição da conversa inválida.');return Number(value);}
export async function readChat(request:Request,id:string,type:ChatAudience){
  const access=await authorize(request,id,type);const url=new URL(request.url);const state=summary(access);
  if(url.searchParams.get('summary')==='1')return state;
  const after=cursor(url.searchParams.get('after')),before=cursor(url.searchParams.get('before'));
  if(after!==null&&before!==null)throw new HttpError(400,'Escolha uma posição da conversa.');
  const filter=after!==null?' AND id>?':before!==null?' AND id<?':'';
  const params=after!==null?[access.orderId,after]:before!==null?[access.orderId,before]:[access.orderId];
  const rows=rawDatabase().prepare('SELECT * FROM order_messages WHERE order_id=?'+filter+' ORDER BY id '+(after!==null?'ASC':'DESC')+' LIMIT 41').all(...params) as MessageRow[];
  const chosen=rows.slice(0,40);if(after===null)chosen.reverse();
  return {...state,messages:chosen.map(row=>view(row,access)),hasMore:rows.length>40};
}
export async function sendChat(request:Request,id:string,type:ChatAudience,value:unknown){
  const access=await authorize(request,id,type);const input=chatInput.parse(value);
  const db=rawDatabase();
  const prior=()=>db.prepare('SELECT * FROM order_messages WHERE order_id=? AND author_type=? AND author_id=? AND client_key=?').get(access.orderId,type,access.id,input.clientKey) as MessageRow|undefined;
  let existing=prior();
  if(existing){if(existing.body!==input.body)throw new HttpError(409,'A mensagem mudou. Envie como uma nova mensagem.');return {message:view(existing,access),duplicate:true};}
  await limit(request,'chat-send:'+type+':'+access.id,type==='customer'?60:300);
  db.exec('BEGIN IMMEDIATE');
  try{
    checkAccess(access);existing=prior();
    if(existing&&existing.body!==input.body)throw new HttpError(409,'A mensagem mudou. Envie como uma nova mensagem.');
    if(!existing){
      const count=db.prepare('SELECT COUNT(*) n FROM order_messages WHERE order_id=?').get(access.orderId) as {n:number};
      if(count.n>=1000)throw new HttpError(409,'Esta conversa atingiu o limite de mensagens. Entre em contato com a pizzaria.');
      db.prepare('INSERT INTO order_messages(order_id,author_type,author_id,author_name,author_role,body,client_key,created_at) VALUES(?,?,?,?,?,?,?,?)').run(access.orderId,type,access.id,access.name,access.role,input.body,input.clientKey,new Date().toISOString());
    }
    const result=prior()!;db.exec('COMMIT');return {message:view(result,access),duplicate:Boolean(existing)};
  }catch(error){db.exec('ROLLBACK');throw error;}
}
export async function markChatRead(request:Request,id:string,type:ChatAudience,value:unknown){
  const access=await authorize(request,id,type);const input=chatReadInput.parse(value);const db=rawDatabase();
  if(input.lastReadId!==0&&!db.prepare('SELECT id FROM order_messages WHERE id=? AND order_id=?').get(input.lastReadId,access.orderId))throw new HttpError(400,'Mensagem não encontrada nesta conversa.');
  const previous=db.prepare('SELECT last_read_id FROM order_chat_reads WHERE order_id=? AND reader_type=? AND reader_id=?').get(access.orderId,type,access.id) as {last_read_id:number}|undefined;
  if(input.lastReadId<=(previous?.last_read_id??0))return {...summary(access),lastReadId:previous?.last_read_id??0};
  await limit(request,'chat-read:'+type+':'+access.id,1200);
  db.exec('BEGIN IMMEDIATE');
  try{
    checkAccess(access);
    db.prepare('INSERT INTO order_chat_reads(order_id,reader_type,reader_id,last_read_id,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(order_id,reader_type,reader_id) DO UPDATE SET last_read_id=MAX(order_chat_reads.last_read_id,excluded.last_read_id),updated_at=excluded.updated_at').run(access.orderId,type,access.id,input.lastReadId,new Date().toISOString());
    const own=db.prepare('SELECT last_read_id FROM order_chat_reads WHERE order_id=? AND reader_type=? AND reader_id=?').get(access.orderId,type,access.id) as {last_read_id:number};
    const result={...summary(access),lastReadId:own.last_read_id};db.exec('COMMIT');return result;
  }catch(error){db.exec('ROLLBACK');throw error;}
}
export async function chatInbox(request:Request){
  const staff=await requireStaff(request);const url=new URL(request.url);const rawPage=url.searchParams.get('page')??'0';
  if(!/^\d{1,4}$/.test(rawPage))throw new HttpError(400,'Página inválida.');const page=Number(rawPage);
  const kitchen=staff.role==='cozinha'?" AND o.status IN ('received','confirmed','preparing','ready')":'';
  const base=` FROM orders o JOIN order_messages m ON m.id=(SELECT MAX(mm.id) FROM order_messages mm WHERE mm.order_id=o.id) LEFT JOIN order_chat_reads r ON r.order_id=o.id AND r.reader_type='staff' AND r.reader_id=? WHERE 1=1${kitchen}`;
  const unread="(SELECT COUNT(*) FROM order_messages unread WHERE unread.order_id=o.id AND unread.author_type='customer' AND unread.id>COALESCE(r.last_read_id,0))";
  const db=rawDatabase();const rows=db.prepare('SELECT o.public_id,o.id,o.name,o.status,o.mode,m.body,m.created_at,m.author_type,'+unread+' unread'+base+' ORDER BY m.id DESC LIMIT 51 OFFSET ?').all(staff.id,page*50) as any[];
  const total=db.prepare('SELECT COALESCE(SUM(n),0) totalUnread,COALESCE(SUM(CASE WHEN n>0 THEN 1 ELSE 0 END),0) unreadConversations FROM (SELECT '+unread+' n'+base+')').get(staff.id) as {totalUnread:number;unreadConversations:number};
  return {...total,page,hasMore:rows.length>50,rooms:rows.slice(0,50).map(row=>({id:row.public_id,number:row.id,customerName:firstName(row.name),status:row.status,mode:row.mode,lastMessage:row.body.slice(0,150),lastAt:row.created_at,unread:row.unread,needsReply:row.author_type==='customer'}))};
}
export async function customerChatUnread(request:Request){
  const customer=await requireCustomer(request);
  const rows=rawDatabase().prepare("SELECT o.public_id id,o.id number,COUNT(m.id) unread FROM orders o JOIN order_messages m ON m.order_id=o.id AND m.author_type='staff' LEFT JOIN order_chat_reads r ON r.order_id=o.id AND r.reader_type='customer' AND r.reader_id=? WHERE o.customer_id=? AND m.id>COALESCE(r.last_read_id,0) GROUP BY o.id ORDER BY MAX(m.id) DESC").all(customer.id,customer.id) as {id:string;number:number;unread:number}[];
  return {unread:rows.reduce((sum,row)=>sum+row.unread,0),orders:rows};
}
