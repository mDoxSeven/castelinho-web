import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readdirSync,unlinkSync,rmdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {runMigrations} from './sqlite.mjs';

const temporary=mkdtempSync(join(tmpdir(),'castelinho-web-qa-'));
process.env.DATABASE_PATH=join(temporary,'test.sqlite');process.env.APP_URL='http://localhost:3000';
process.env.BETTER_AUTH_SECRET=randomBytes(32).toString('hex');
delete process.env.GOOGLE_CLIENT_ID;delete process.env.GOOGLE_CLIENT_SECRET;delete process.env.RESEND_API_KEY;delete process.env.CUSTOMER_EMAIL_FROM;
runMigrations();mkdirSync('outputs/tests',{recursive:true});
await build({stdin:{contents:"export * as routes from './app/api/[...path]/route';export * as authentication from './app/api/customer-auth/[...all]/route';export * as domain from './lib/domain';export * as staffAuthentication from './app/api/staff-auth/[...all]/route';export {createStaff} from './lib/staff-repository';export {rawDatabase} from './lib/database';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',outfile:'outputs/tests/server.mjs'});
const {routes,authentication,staffAuthentication,createStaff,domain,rawDatabase}=await import(pathToFileURL(resolve('outputs/tests/server.mjs')).href);
const origin='http://localhost:3000';const alice={cookies:new Map()},bob={cookies:new Map()},anonymous={cookies:new Map()},manager={cookies:new Map()},attendant={cookies:new Map()},cook={cookies:new Map()};
const password='Teste-12-caracteres-seguro';
async function call(path,method='GET',value,jar=anonymous,extra={}){
  const endpoint=new URL(origin+'/api/'+path);const isStaff=path.startsWith('staff-auth/');const isAuth=isStaff||path.startsWith('customer-auth/');const mod=isStaff?staffAuthentication:isAuth?authentication:routes;
  const context=isAuth?{params:Promise.resolve({all:endpoint.pathname.slice(isStaff?'/api/staff-auth/'.length:'/api/customer-auth/'.length).split('/')})}:{params:Promise.resolve({path:endpoint.pathname.slice('/api/'.length).split('/')})};
  const request=new Request(endpoint,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:[...jar.cookies].map(([k,v])=>k+'='+v).join('; '),...extra},...(value!==undefined?{body:JSON.stringify(value)}:{})});
  const response=await mod[method](request,context);
  for(const header of response.headers.getSetCookie()){const [pair]=header.split(';');const pos=pair.indexOf('=');const name=pair.slice(0,pos),value=pair.slice(pos+1);if(value)jar.cookies.set(name,value);else jar.cookies.delete(name);}
  return response;
}
const account=async jar=>(await (await call('account','GET',undefined,jar)).json());
const address={label:'Casa',street:'Rua de teste',number:'10',complement:'',reference:'',neighborhood:'Centro',city:'Cidade de teste',state:'SE',postalCode:'49000000',zoneId:'centro',isDefault:true};
let aliceId,bobId,addressId,orderId,orderToken;
test('valores do cardápio e limites por tamanho são preservados',()=>{
  const pizza=(sizeId,flavorIds)=>domain.priceCart([{kind:'pizza',sizeId,flavorIds,borderId:null,quantity:1}],domain.defaultCatalog).subtotal;
  assert.equal(domain.defaultCatalog.flavors.length,67);assert.equal(domain.defaultCatalog.products.length,59);
  assert.equal(pizza('pequena',['salgada-44']),5000);assert.equal(pizza('pequena',['salgada-1','salgada-44']),7000);
  assert.equal(pizza('grande',['salgada-1','salgada-44','salgada-21']),7833);
  assert.throws(()=>pizza('pequena',['salgada-1','salgada-44','salgada-21']));
});
test('cadastro cria senha protegida e sessão HttpOnly sem dar acesso administrativo',async()=>{
  for(const [name,email,jar] of [['Ana QA','ana@example.test',alice],['Beto QA','beto@example.test',bob]]){
    const response=await call('customer-auth/sign-up/email','POST',{name,email,phone:'11999999999',password},jar);
    assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
    assert.ok(response.headers.getSetCookie().some(header=>/HttpOnly/i.test(header)));
    assert.equal((await call('account/profile','PUT',{name,phone:'11999999999'},jar)).status,200);
  }
  const a=await account(alice),b=await account(bob);aliceId=a.customer.id;bobId=b.customer.id;
  assert.notEqual(aliceId,bobId);assert.equal((await call('admin/orders','GET',undefined,bob)).status,403);
  const stored=rawDatabase().prepare("SELECT password FROM customer_auth_account WHERE provider_id='credential' LIMIT 1").get();assert.notEqual(stored.password,password);assert.ok(stored.password.length>60);
  assert.equal((await account(anonymous)).authenticated,false);
});
test('login rejeita senha errada, origem externa e campos pessoais inválidos',async()=>{
  assert.equal((await call('customer-auth/sign-in/email','POST',{email:'ana@example.test',password:'Senha-errada-123'},anonymous)).status,401);
  assert.equal((await call('customer-auth/sign-in/email','POST',{email:'ana@example.test',password},anonymous,{Origin:'https://outro-site.test'})).status,403);
  assert.equal((await call('customer-auth/sign-up/email','POST',{email:'c@example.test',name:'C',phone:'123',password},anonymous)).status,400);
  assert.equal((await call('account/profile','PUT',{name:'Beto QA',phone:'11999999999',role:'admin'},bob)).status,400);
});
test('login local funciona quando o framework troca 127.0.0.1 por localhost',async()=>{
  const response=await authentication.POST(new Request(origin+'/api/customer-auth/sign-in/email',{method:'POST',headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json'},body:JSON.stringify({email:'beto@example.test',password})}),{params:Promise.resolve({all:['sign-in','email']})});
  assert.equal(response.status,200);
});
test('clientes não viram equipe e funcionários usam identidade separada em banco temporário',async()=>{
  rawDatabase().prepare("INSERT INTO customer_roles(customer_id,role,created_at) VALUES(?,'admin',?)").run(aliceId,new Date().toISOString());
  assert.equal((await call('admin/orders','GET',undefined,alice)).status,403);
  assert.equal((await account(alice)).isAdmin,false);
  await createStaff(new Request(origin+'/api/staff-auth/sign-in/email',{headers:{Origin:origin}}),{name:'Gestor QA',email:'gestor@example.test',password,role:'admin'});
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'gestor@example.test',password},manager)).status,200);
  assert.equal((await account(manager)).authenticated,false);
  const settings={...domain.defaultSettings,address:'Rua da pizzaria QA, 1',acceptingOrders:true,zones:[{id:'centro',name:'Centro',fee:500,active:true}]};
  assert.equal((await call('admin/settings','PUT',settings,manager)).status,200);
  const list=await (await call('admin/customers','GET',undefined,manager)).json();assert.equal(list.customers.length,2);assert.ok(list.customers.every(c=>c.orders===0));
});
test('endereços são privados, têm principal único e não aceitam dados de cartão',async()=>{
  const created=await call('account/addresses','POST',address,alice);assert.equal(created.status,201);addressId=(await created.json()).address.id;
  assert.equal((await call('account/addresses/'+addressId,'PUT',address,bob)).status,404);
  assert.equal((await call('account/addresses/'+addressId,'DELETE',{},bob)).status,404);
  assert.equal((await account(bob)).addresses.length,0);
  assert.equal((await call('account/addresses','POST',{...address,cardNumber:'4111111111111111',cvv:'123'},alice)).status,400);
  await call('account/addresses','POST',{...address,label:'Trabalho',number:'20',isDefault:true},alice);
  assert.equal((await account(alice)).addresses.filter(a=>a.isDefault).length,1);
});
test('pedido exige conta e usa cadastro do dono, com idempotência e privacidade',async()=>{
  const payload={key:crypto.randomUUID(),token:randomBytes(32).toString('hex'),name:'Nome adulterado',phone:'11888888888',email:'beto@example.test',address:'',addressId,zoneId:'centro',mode:'delivery',paymentMethod:'cash',note:'',consent:true,expectedTotal:5500,items:[{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:1}]};
  assert.equal((await call('orders','POST',payload)).status,401);
  assert.equal((await call('orders','POST',payload,bob)).status,404);
  assert.equal((await call('orders','POST',{...payload,key:crypto.randomUUID(),expectedTotal:1},alice)).status,409);
  const response=await call('orders','POST',payload,alice);assert.equal(response.status,201);const order=await response.json();orderId=order.id;orderToken=payload.token;
  assert.equal((await (await call('orders','POST',payload,alice)).json()).id,orderId);
  const stored=rawDatabase().prepare('SELECT * FROM orders WHERE public_id=?').get(orderId);assert.equal(stored.name,'Ana QA');assert.equal(stored.email,'ana@example.test');assert.equal(stored.customer_id,aliceId);
  assert.equal((await call('orders/'+orderId,'GET',undefined,bob,{'x-order-token':orderToken})).status,404);
  assert.equal((await call('orders/'+orderId,'GET',undefined,anonymous,{'x-order-token':orderToken})).status,404);
  assert.equal((await (await call('account/orders','GET',undefined,alice)).json()).orders.length,1);
  assert.equal((await (await call('account/orders','GET',undefined,bob)).json()).orders.length,0);
});
test('endereço editado não muda pedido anterior e vendas exigem recebimento',async()=>{
  await call('account/addresses/'+addressId,'PUT',{...address,street:'Outra rua',number:'999'},alice);
  const stored=rawDatabase().prepare('SELECT address FROM orders WHERE public_id=?').get(orderId);assert.ok(stored.address.includes('Rua de teste, 10'));assert.ok(!stored.address.includes('999'));
  let report=await (await call('admin/reports','GET',undefined,manager)).json();assert.equal(report.summary.revenue,0);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'paid'},manager)).status,200);
  report=await (await call('admin/reports','GET',undefined,manager)).json();assert.equal(report.summary.revenue,5500);assert.equal(report.neighborhoods[0].name,'Centro');
});
test('limite de endereços e exclusão do principal mantêm consistência',async()=>{
  for(let i=2;i<8;i++)assert.equal((await call('account/addresses','POST',{...address,label:'Endereço '+i,isDefault:false},alice)).status,201);
  assert.equal((await call('account/addresses','POST',{...address,label:'Nono'},alice)).status,400);
  const primary=(await account(alice)).addresses.find(a=>a.isDefault);assert.equal((await call('account/addresses/'+primary.id,'DELETE',{},alice)).status,200);
  assert.equal((await account(alice)).addresses.filter(a=>a.isDefault).length,1);
});
test('Google e recuperação não fingem estar ativos sem credenciais',async()=>{
  const data=await account(anonymous);assert.equal(data.googleAvailable,false);assert.equal(data.recoveryAvailable,false);
  assert.equal((await call('customer-auth/sign-in/social','POST',{provider:'google'},anonymous)).status,503);
  assert.equal((await call('customer-auth/request-password-reset','POST',{email:'ana@example.test',redirectTo:origin+'/conta/redefinir-senha'},anonymous)).status,503);
});
test('trocar a senha exige a atual e revoga as outras sessões',async()=>{
  const other={cookies:new Map()};
  assert.equal((await call('customer-auth/sign-in/email','POST',{email:'beto@example.test',password},other)).status,200);
  assert.equal((await account(other)).authenticated,true);
  const nextPassword='Outra-senha-segura-123';
  assert.equal((await call('customer-auth/change-password','POST',{currentPassword:'errada',newPassword:nextPassword,revokeOtherSessions:true},bob)).status,400);
  assert.equal((await call('customer-auth/change-password','POST',{currentPassword:password,newPassword:nextPassword,revokeOtherSessions:true},bob)).status,200);
  assert.equal((await account(other)).authenticated,false);
  assert.equal((await account(bob)).authenticated,true);
  assert.equal((await call('customer-auth/sign-in/email','POST',{email:'beto@example.test',password},other)).status,401);
  assert.equal((await call('customer-auth/sign-in/email','POST',{email:'beto@example.test',password:nextPassword},other)).status,200);
});
test('sair encerra a sessão e bloqueia dados e pedidos',async()=>{
  assert.equal((await call('customer-auth/sign-out','POST',{},alice)).status,200);
  assert.equal((await account(alice)).authenticated,false);
  assert.equal((await call('account/orders','GET',undefined,alice)).status,401);
  assert.equal((await call('orders/'+orderId,'GET',undefined,alice,{'x-order-token':orderToken})).status,404);
});
let attendantId,cookId;
test('cadastro da equipe exige administrador e não gera cadastro de cliente',async()=>{
  assert.equal((await call('staff-auth/sign-up/email','POST',{name:'Invasor',email:'invasor@example.test',password},anonymous)).status,404);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'beto@example.test',password},anonymous)).status,401);
  assert.equal((await call('admin/team','POST',{name:'Invasor',email:'invasor@example.test',password,role:'admin'},bob)).status,403);
  for(const [name,email,role,jar] of [['Atendimento QA','atendimento@example.test','atendimento',attendant],['Cozinha QA','cozinha@example.test','cozinha',cook]]){
    const created=await call('admin/team','POST',{name,email,password,role},manager);assert.equal(created.status,201,JSON.stringify(await created.clone().json()));
    const member=(await created.json()).member;if(role==='atendimento')attendantId=member.id;else cookId=member.id;
    const login=await call('staff-auth/sign-in/email','POST',{email,password},jar);assert.equal(login.status,200);assert.ok(login.headers.getSetCookie().some(value=>value.includes('castelinho_staff')&&/HttpOnly/i.test(value)));
    assert.equal((await (await call('staff/me','GET',undefined,jar)).json()).staff.role,role);
    assert.equal((await account(jar)).authenticated,false);
  }
  assert.equal(rawDatabase().prepare('SELECT COUNT(*) n FROM customers').get().n,2);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'cozinha@example.test',password,role:'admin'},anonymous)).status,400);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'cozinha@example.test',password},anonymous,{Origin:'https://estranho.test'})).status,403);
});
test('funções limitam as APIs; a cozinha não recebe dados financeiros nem endereço',async()=>{
  for(const jar of [attendant,cook])for(const path of ['admin/reports','admin/customers','admin/team','admin/integrations'])assert.equal((await call(path,'GET',undefined,jar)).status,403);
  assert.equal((await call('admin/settings','PUT',domain.defaultSettings,attendant)).status,403);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'confirmed'},attendant)).status,200);
  const kitchen=(await (await call('admin/orders','GET',undefined,cook)).json()).orders;
  assert.equal(kitchen.length,1);assert.equal(kitchen[0].public_id,orderId);
  for(const field of ['email','phone','address','total','subtotal','payment_status','payment_method'])assert.equal(field in kitchen[0],false);
  assert.equal('total' in kitchen[0].items[0],false);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'paid'},cook)).status,403);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'cancelled'},cook)).status,403);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'preparing'},cook)).status,200);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'ready'},cook)).status,200);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'completed'},cook)).status,403);
});
test('mudanças de função, desativação e redefinição de senha encerram sessões',async()=>{
  const edit={name:'Cozinha QA',role:'atendimento',active:true};
  assert.equal((await call('admin/team/'+cookId,'PUT',edit,manager)).status,200);
  assert.equal((await call('admin/orders','GET',undefined,cook)).status,403);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'cozinha@example.test',password},cook)).status,200);
  assert.equal((await call('admin/team/'+cookId,'PUT',{...edit,active:false},manager)).status,200);
  assert.equal((await call('admin/orders','GET',undefined,cook)).status,403);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'cozinha@example.test',password},cook)).status,403);
  assert.equal((await call('admin/team/'+cookId+'/password','POST',{password:'Nova-senha-equipe-segura-123'},manager)).status,200);
  assert.equal((await call('admin/team/'+cookId,'PUT',edit,manager)).status,200);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'cozinha@example.test',password},cook)).status,401);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'cozinha@example.test',password:'Nova-senha-equipe-segura-123'},cook)).status,200);
  const me=(await (await call('staff/me','GET',undefined,manager)).json()).staff;
  assert.equal((await call('admin/team/'+me.id,'PUT',{name:me.name,role:'atendimento',active:true},manager)).status,409);
  assert.equal((await call('admin/team/'+me.id,'PUT',{name:me.name,role:'admin',active:false},manager)).status,409);
});
test('a mesma pessoa pode ter credenciais distintas de cliente e funcionário',async()=>{
  assert.equal((await call('admin/team','POST',{name:'Beto da equipe',email:'beto@example.test',password:'Senha-so-da-equipe-123',role:'atendimento'},manager)).status,201);
  const staffBeto={cookies:new Map()},customerBeto={cookies:new Map()};
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'beto@example.test',password:'Senha-so-da-equipe-123'},staffBeto)).status,200);
  assert.equal((await call('customer-auth/sign-in/email','POST',{email:'beto@example.test',password:'Senha-so-da-equipe-123'},customerBeto)).status,401);
  assert.equal((await call('customer-auth/sign-in/email','POST',{email:'beto@example.test',password:'Outra-senha-segura-123'},customerBeto)).status,200);
  const mixed={cookies:new Map([...customerBeto.cookies,...staffBeto.cookies])};
  assert.equal((await call('staff-auth/sign-out','POST',{},mixed)).status,200);
  assert.equal((await account(mixed)).authenticated,true);
  assert.equal((await call('admin/orders','GET',undefined,mixed)).status,403);
  const members=await (await call('admin/team','GET',undefined,manager)).json();
  assert.ok(members.members.every(member=>!('password' in member)&&!('token' in member)));
});
const chatKitchen={cookies:new Map()};let chatKitchenId,firstMessage,firstMessageKey,staffReply,bobChatOrder,bobMessage;
const room=(id=orderId)=>'orders/'+id+'/messages';
const staffRoom=(id=orderId)=>'admin/'+room(id);
test('chat exige o dono do pedido ou um funcionário autorizado, sem aceitar o token de outro cliente',async()=>{
  await call('customer-auth/sign-in/email','POST',{email:'ana@example.test',password},alice);
  assert.equal((await call(room(),'GET',undefined,anonymous)).status,401);
  assert.equal((await call(room(),'GET',undefined,bob,{'x-order-token':orderToken})).status,404);
  assert.equal((await call(room(),'GET',undefined,manager)).status,401);
  assert.equal((await call(staffRoom(),'GET',undefined,alice)).status,403);
  const created=await call('admin/team','POST',{name:'Cozinha Chat QA',email:'cozinha-chat@example.test',password,role:'cozinha'},manager);assert.equal(created.status,201);chatKitchenId=(await created.json()).member.id;
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:'cozinha-chat@example.test',password},chatKitchen)).status,200);
  for(const jar of [manager,attendant,chatKitchen])assert.equal((await call(staffRoom(),'GET',undefined,jar)).status,200);
});
test('chat valida texto e autoria e torna tentativas repetidas idempotentes',async()=>{
  for(const payload of [{body:' ',clientKey:crypto.randomUUID()},{body:'x'.repeat(2001),clientKey:crypto.randomUUID()},{body:'Olá',clientKey:crypto.randomUUID(),authorRole:'admin'},{body:'Olá\u0000',clientKey:crypto.randomUUID()}])assert.equal((await call(room(),'POST',payload,alice)).status,400);
  firstMessageKey=crypto.randomUUID();const payload={body:'  Sem cebola, por favor.  ',clientKey:firstMessageKey};
  let response=await call(room(),'POST',payload,alice);assert.equal(response.status,201);firstMessage=(await response.json()).message;
  assert.equal(firstMessage.body,'Sem cebola, por favor.');assert.equal(firstMessage.authorRole,'Cliente');assert.equal(firstMessage.mine,true);assert.equal('authorId' in firstMessage,false);
  response=await call(room(),'POST',payload,alice);assert.equal(response.status,200);assert.equal((await response.json()).message.id,firstMessage.id);
  assert.equal((await call(room(),'POST',{...payload,body:'Texto alterado'},alice)).status,409);
  assert.equal((await call(room(),'POST',{body:'Ataque',clientKey:crypto.randomUUID()},alice,{Origin:'https://externo.test'})).status,403);
});
test('avisos e leitura são privados e individualizados; consultar mensagens não marca como lidas',async()=>{
  for(const jar of [manager,attendant,chatKitchen]){const inbox=await (await call('admin/chat/inbox','GET',undefined,jar)).json();assert.equal(inbox.totalUnread,1);assert.equal(inbox.rooms[0].id,orderId);assert.equal(inbox.rooms[0].needsReply,true);assert.ok(!('address' in inbox.rooms[0])&&!('total' in inbox.rooms[0]));}
  await call(staffRoom(),'GET',undefined,manager);
  assert.equal((await (await call('admin/chat/inbox','GET',undefined,manager)).json()).totalUnread,1);
  assert.equal((await call(staffRoom()+'/read','POST',{lastReadId:firstMessage.id},manager)).status,200);
  assert.equal((await (await call('admin/chat/inbox','GET',undefined,manager)).json()).totalUnread,0);
  assert.equal((await (await call('admin/chat/inbox','GET',undefined,attendant)).json()).totalUnread,1);
  let response=await call(staffRoom(),'POST',{body:'<img src=x onerror=alert(1)> Vamos conferir com a cozinha.',clientKey:crypto.randomUUID()},attendant);assert.equal(response.status,201);staffReply=(await response.json()).message;assert.equal(staffReply.authorRole,'Atendimento');
  const unread=await (await call('account/chat-unread','GET',undefined,alice)).json();assert.equal(unread.unread,1);assert.equal(unread.orders[0].id,orderId);
  assert.equal((await (await call('account/chat-unread','GET',undefined,bob)).json()).unread,0);
  const received=await (await call(room(),'GET',undefined,alice)).json();assert.equal(received.otherReadId,firstMessage.id);assert.equal(received.messages[1].body,staffReply.body);assert.equal(received.messages[1].mine,false);assert.equal('author_id' in received.messages[1],false);
  const read=await (await call(room()+'/read','POST',{lastReadId:staffReply.id},alice)).json();assert.equal(read.unread,0);
  const olderRead=await (await call(room()+'/read','POST',{lastReadId:firstMessage.id},alice)).json();assert.equal(olderRead.lastReadId,staffReply.id);
  assert.equal((await (await call(staffRoom()+'?summary=1','GET',undefined,attendant)).json()).otherReadId,staffReply.id);
});
test('conversas e marcadores de leitura nunca atravessam pedidos',async()=>{
  const order=await call('orders','POST',{key:crypto.randomUUID(),token:randomBytes(32).toString('hex'),name:'Beto QA',phone:'11999999999',email:'beto@example.test',address:'',zoneId:null,mode:'pickup',paymentMethod:'cash',note:'',consent:true,expectedTotal:5000,items:[{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:1}]},bob);assert.equal(order.status,201);bobChatOrder=(await order.json()).id;
  const response=await call(room(bobChatOrder),'POST',{body:'Pedido do Beto',clientKey:crypto.randomUUID()},bob);assert.equal(response.status,201);bobMessage=(await response.json()).message;
  assert.equal((await call(room(bobChatOrder),'GET',undefined,alice)).status,404);
  assert.equal((await call(room()+'/read','POST',{lastReadId:bobMessage.id},alice)).status,400);
  assert.equal((await call(room(),'POST',{body:'Outra pessoa',clientKey:crypto.randomUUID()},bob)).status,404);
  assert.equal((await call(room()+'?after=-1','GET',undefined,alice)).status,400);
  assert.equal((await call(room()+'?after=0&before=100','GET',undefined,alice)).status,400);
  assert.equal((await (await call('account/chat-unread','GET',undefined,bob)).json()).orders.some(row=>row.id===orderId),false);
});
test('histórico paginado e atualização incremental não perdem nem duplicam mensagens',async()=>{
  for(let i=0;i<85;i++)assert.equal((await call(staffRoom(),'POST',{body:'Histórico '+i,clientKey:crypto.randomUUID()},attendant)).status,201);
  const latest=await (await call(room(),'GET',undefined,alice)).json();assert.equal(latest.messages.length,40);assert.equal(latest.hasMore,true);assert.ok(latest.messages.every((m,i,list)=>i===0||m.id>list[i-1].id));
  const previous=await (await call(room()+'?before='+latest.messages[0].id,'GET',undefined,alice)).json();assert.equal(previous.messages.length,40);assert.ok(previous.messages.at(-1).id<latest.messages[0].id);
  const expected=rawDatabase().prepare('SELECT m.id FROM order_messages m JOIN orders o ON o.id=m.order_id WHERE o.public_id=? ORDER BY m.id').all(orderId).map(row=>row.id);
  const actual=[];let after=0;
  while(true){const page=await (await call(room()+'?after='+after,'GET',undefined,alice)).json();actual.push(...page.messages.map(row=>row.id));if(!page.hasMore)break;after=page.messages.at(-1).id;}
  assert.deepEqual(actual,expected);assert.equal(actual.includes(bobMessage.id),false);
});
test('cozinha perde acesso ao pedido fora da fila e acessos desativados não podem conversar',async()=>{
  assert.equal((await call(staffRoom(),'POST',{body:'Sua pizza está pronta.',clientKey:crypto.randomUUID()},chatKitchen)).status,201);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'out_for_delivery'},attendant)).status,200);
  assert.equal((await call(staffRoom(),'GET',undefined,chatKitchen)).status,404);
  assert.equal((await call(staffRoom(),'POST',{body:'Mensagem fora da fila',clientKey:crypto.randomUUID()},chatKitchen)).status,404);
  assert.equal((await (await call('admin/chat/inbox','GET',undefined,chatKitchen)).json()).rooms.some(row=>row.id===orderId),false);
  assert.equal((await call(staffRoom(),'GET',undefined,attendant)).status,200);
  assert.equal((await call('admin/team/'+chatKitchenId,'PUT',{name:'Cozinha Chat QA',role:'cozinha',active:false},manager)).status,200);
  assert.equal((await call('admin/chat/inbox','GET',undefined,chatKitchen)).status,403);
});
test('limite de envio protege o chat e permite repetir uma tentativa já recebida',async()=>{
  let blocked=false;for(let i=0;i<65;i++){const response=await call(room(),'POST',{body:'Mensagem '+i,clientKey:crypto.randomUUID()},alice);if(response.status===429){blocked=true;break;}assert.equal(response.status,201);}assert.equal(blocked,true);
  assert.equal((await call(room(),'POST',{body:'Sem cebola, por favor.',clientKey:firstMessageKey},alice)).status,200);
  assert.equal((await call(room(),'GET',undefined,alice)).status,200);
});
test.after(()=>{rawDatabase().close();for(const name of readdirSync(temporary)){try{unlinkSync(join(temporary,name));}catch{}}try{rmdirSync(temporary);}catch{}});
