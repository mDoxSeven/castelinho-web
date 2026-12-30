import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readdirSync,unlinkSync,rmdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,createHmac} from 'node:crypto';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
import {runMigrations} from './sqlite.mjs';

const temporary=mkdtempSync(join(tmpdir(),'castelinho-web-qa-'));
process.env.DATABASE_PATH=join(temporary,'test.sqlite');process.env.APP_URL='http://localhost:3000';
process.env.BETTER_AUTH_SECRET=randomBytes(32).toString('hex');
delete process.env.MP_ACCESS_TOKEN;delete process.env.MP_WEBHOOK_SECRET;delete process.env.CASTELINHO_PREVIEW;delete process.env.INTEGRATIONS_KEY;delete process.env.GOOGLE_CLIENT_ID;delete process.env.GOOGLE_CLIENT_SECRET;delete process.env.RESEND_API_KEY;delete process.env.CUSTOMER_EMAIL_FROM;
runMigrations();mkdirSync('outputs/tests',{recursive:true});
await build({stdin:{contents:"export * as reverse from './app/api/location/reverse/route';export * as routes from './app/api/[...path]/route';export * as authentication from './app/api/customer-auth/[...all]/route';export * as domain from './lib/domain';export * as staffAuthentication from './app/api/staff-auth/[...all]/route';export {createStaff} from './lib/staff-repository';export {rawDatabase} from './lib/database';export {receiptLines} from './lib/print-domain';export {queueAutomaticPrints,processPrintQueue,enqueuePrint} from './lib/printing';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',outfile:'outputs/tests/server.mjs'});
const {reverse,routes,authentication,staffAuthentication,createStaff,domain,rawDatabase,receiptLines,queueAutomaticPrints,processPrintQueue,enqueuePrint}=await import(pathToFileURL(resolve('outputs/tests/server.mjs')).href);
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
test('retirada tem a etapa Pronto e entrega passa por Enviado antes de Entregue',()=>{
  assert.deepEqual(domain.orderSteps('delivery'),['received','preparing','out_for_delivery','completed']);
  assert.deepEqual(domain.orderSteps('pickup'),['received','preparing','ready','completed']);
  assert.equal(domain.orderStatusLabel('completed','pickup'),'Entregue');
  assert.deepEqual(domain.nextOrderStatuses('received','delivery'),['preparing','cancelled']);
  assert.deepEqual(domain.nextOrderStatuses('confirmed','pickup'),['preparing','cancelled']);
  assert.deepEqual(domain.nextOrderStatuses('out_for_delivery','delivery'),['completed','cancelled']);
  assert.deepEqual(domain.nextOrderStatuses('ready','delivery'),['out_for_delivery','cancelled']);
});
test('valores do cardápio e limites por tamanho são preservados',()=>{
  const pizza=(sizeId,flavorIds)=>domain.priceCart([{kind:'pizza',sizeId,flavorIds,borderId:null,quantity:1}],domain.defaultCatalog).subtotal;
  assert.equal(domain.defaultCatalog.flavors.length,67);assert.equal(domain.defaultCatalog.products.length,57);
  assert.equal(pizza('pequena',['salgada-44']),5000);assert.equal(pizza('pequena',['salgada-1','salgada-44']),6000);
  assert.equal(pizza('grande',['salgada-1','salgada-44','salgada-21']),8500);
  assert.equal(pizza('pequena',['salgada-44','salgada-1']),6000);
  assert.equal(pizza('pequena',['salgada-1','salgada-23']),7000);
  const catalog=structuredClone(domain.defaultCatalog);
  catalog.flavors.find(f=>f.id==='salgada-23').premiumExtra=1500;
  catalog.borders=[{id:'teste',name:'Queijo',active:true,price:800}];
  const mixed={kind:'pizza',sizeId:'pequena',flavorIds:['salgada-23','salgada-1'],borderId:'teste',quantity:2};
  const simple={...mixed,flavorIds:['salgada-44'],borderId:null,quantity:1};
  const order=domain.priceCart([mixed,simple],catalog,'coca');
  assert.equal(order.items[0].unitPrice,7800);
  assert.equal(order.subtotal,20900);
  assert.throws(()=>pizza('pequena',['salgada-1','salgada-44','salgada-21']));
});
test('uma bebida promocional por pedido com pizza, sem alterar bebidas vendidas à parte',()=>{
  const c=domain.defaultCatalog;
  const pizza={kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:2};
  const extra={kind:'product',productId:domain.promoDrinks(c).coca.id,quantity:1};
  const cart=[pizza,extra],base=domain.priceCart(cart,c,'sem');
  const free=domain.priceCart(cart,c,'guarana'),swap=domain.priceCart(cart,c,'coca');
  assert.equal(base.items.length,2);
  assert.equal(free.items.length,3);
  assert.equal(free.items[2].quantity,1);
  assert.equal(free.items[2].total,0);
  assert.equal(free.subtotal,base.subtotal);
  assert.equal(swap.subtotal,base.subtotal+300);
  assert.equal(swap.items[1].total,base.items[1].total);
  assert.equal(swap.items[2].total,300);
  assert.throws(()=>domain.priceCart([extra],c,'guarana'),/indisponível/);
  assert.throws(()=>domain.priceCart(cart,{...c,drinkPromo:false},'coca'),/indisponível/);
  assert.throws(()=>domain.priceCart([pizza],{...c,products:c.products.map(p=>({...p,active:false}))},'guarana'),/indisponível/);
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
test('pedido com endereço salvo exige conta e usa cadastro do dono, com idempotência e privacidade',async()=>{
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
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'confirmed'},attendant)).status,409);
  const kitchen=(await (await call('admin/orders','GET',undefined,cook)).json()).orders;
  assert.equal(kitchen.length,1);assert.equal(kitchen[0].public_id,orderId);
  for(const field of ['email','phone','address','total','subtotal','payment_status','payment_method'])assert.equal(field in kitchen[0],false);
  assert.equal('total' in kitchen[0].items[0],false);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'paid'},cook)).status,403);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'cancelled'},cook)).status,403);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'preparing'},cook)).status,200);
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'ready'},cook)).status,409);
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
  assert.equal((await call('admin/orders/'+orderId,'PATCH',{action:'status',status:'completed'},attendant)).status,200);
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
test('a via de entrega exige confirmação e usa a forma de pagamento com seu valor correto',async()=>{
  const deliveryAddress=(await account(alice)).addresses.find(a=>a.street==='Rua de teste');
  const printKitchen={cookies:new Map()};
  const kitchenAccount={name:'Cozinha Impressão QA',email:'cozinha-impressao@example.test',password,role:'cozinha'};
  await createStaff(new Request(origin+'/api/staff-auth/sign-in/email',{headers:{Origin:origin}}),kitchenAccount);
  assert.equal((await call('staff-auth/sign-in/email','POST',{email:kitchenAccount.email,password},printKitchen)).status,200);
  const order=await call('orders','POST',{
    key:crypto.randomUUID(),token:randomBytes(32).toString('hex'),name:'Ana QA',phone:'11999999999',email:'ana@example.test',
    address:'',addressId:deliveryAddress.id,zoneId:'centro',mode:'delivery',paymentMethod:'cash',note:'',consent:true,expectedTotal:6500,
    items:[{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-1','salgada-44'],borderId:null,quantity:1}],
  },alice);
  assert.equal(order.status,201,await order.clone().text());
  const path='admin/orders/'+(await order.json()).id;
  const payment=(method,tendered=null,jar=attendant)=>call(path+'/delivery-payment','PUT',{method,tendered},jar);
  const receipt=(jar=attendant)=>call(path+'/receipt','GET',undefined,jar);
  assert.equal((await receipt()).status,409);
  assert.equal((await call(path+'/print','POST',{kind:'kitchen'},attendant)).status,409);
  assert.equal((await payment('cash',10000,printKitchen)).status,403);
  assert.equal((await payment('cash',6000)).status,400);
  assert.equal((await (await payment('cash',10000)).json()).cash_tendered,10000);
  const cashCopy=await (await receipt()).json();
  assert.equal(cashCopy.width,80);
  const cashLines=receiptLines({...cashCopy.order,address:cashCopy.order.address+' · Referência: Portão azul'},cashCopy.settings,80).map(line=>line.text);
  assert.ok(cashLines.includes('ENDEREÇO DE ENTREGA'));
  assert.ok(cashLines.includes('REF: Portão azul'));
  assert.ok(cashLines.some(line=>/^A RECEBER NA ENTREGA\s+R\$\s*65,00$/.test(line)));
  assert.ok(cashLines.some(line=>/^LEVAR TROCO\s+R\$\s*35,00$/.test(line)));
  assert.equal(cashLines.filter(line=>line.startsWith('1/2 ')).length,2);
  for(let i=0;i<2;i++)assert.equal((await (await payment('credit')).json()).total,6825);
  const creditCopy=await (await receipt()).json();
  const creditLines=receiptLines(creditCopy.order,creditCopy.settings,80).map(line=>line.text);
  assert.ok(creditLines.some(line=>/^Crédito \+5%\s+R\$\s*3,25$/.test(line)));
  assert.ok(creditLines.every(line=>!line.startsWith('LEVAR TROCO')));
  assert.equal((await (await payment('debit')).json()).total,6500);
  assert.equal((await call(path,'PATCH',{action:'status',status:'preparing'},attendant)).status,200);
  assert.equal((await call(path,'PATCH',{action:'status',status:'ready'},attendant)).status,409);
  assert.equal((await call(path,'PATCH',{action:'status',status:'completed'},attendant)).status,409);
  const printed=await (await receipt()).json();
  assert.equal(printed.order.payment_method,'debit');
  assert.equal(printed.order.total,6500);
  assert.match(printed.order.address,/Rua de teste/);
  assert.equal(printed.order.items[0].flavors.length,2);
  assert.ok(!('email' in printed.order));
  assert.equal((await receipt(printKitchen)).status,403);
  assert.equal((await call(path+'/print','POST',{},printKitchen)).status,403);
  assert.equal((await call(path,'PATCH',{action:'paid'},attendant)).status,200);
  const paidCopy=await (await receipt()).json();
  const paidLines=receiptLines(paidCopy.order,paidCopy.settings,80).map(line=>line.text);
  assert.ok(paidLines.some(line=>/^A RECEBER NA ENTREGA\s+R\$\s*0,00$/.test(line)));
  assert.equal((await payment('credit')).status,409);
  const db=rawDatabase();
  db.prepare("INSERT INTO configuration(key,value) VALUES('printing',?)").run(JSON.stringify({
    printer:'Impressora QA',width:80,autoKitchen:true,autoReceipt:true,kitchenTrigger:'received',enabledSince:'2000-01-01T00:00:00.000Z',
  }));
  try{
    await queueAutomaticPrints();
    db.prepare("UPDATE orders SET status='completed' WHERE id=?").run(printed.order.id);
    await queueAutomaticPrints();
    const jobs=db.prepare('SELECT kind FROM print_jobs WHERE order_id=?').all(printed.order.id);
    assert.deepEqual(jobs.map(job=>job.kind),['receipt']);
    for(const kind of ['kitchen','delivery','receipt']){
      const manual=await call(path+'/print','POST',{kind},attendant);
      assert.equal(manual.status,201);
      const key=(await manual.json()).id;
      assert.equal(db.prepare('SELECT kind FROM print_jobs WHERE id=?').get(key).kind,kind);
    }
    assert.equal((await call(path+'/print','POST',{kind:'invalida'},attendant)).status,400);
  }finally{
    db.prepare("DELETE FROM configuration WHERE key='printing'").run();
  }
});
test('o banner da loja publica somente a promoção ativa salva por quem gerencia o cardápio',async()=>{
  const draft={title:'Pizza de terça',description:'Confira a oferta no cardápio.',active:false};
  const save=(value,jar=manager)=>call('admin/promotion','PUT',value,jar);
  const read=async(jar=anonymous)=>(await (await call('store','GET',undefined,jar)).json()).promotion;
  assert.equal(await read(),null);
  assert.equal((await save(draft,attendant)).status,403);
  assert.equal((await save({...draft,title:'  ',active:true})).status,400);
  assert.equal((await save(draft)).status,200);
  assert.equal(await read(),null);
  assert.deepEqual(await read(manager),draft);
  const published={...draft,active:true};
  assert.equal((await save(published)).status,200);
  assert.deepEqual(await read(),published);
  assert.equal((await save(draft)).status,200);
  assert.equal(await read(),null);
});
test('delivery accepts a manually entered neighborhood until the store configures active zones',async()=>{
  const saved=await call('account/addresses','POST',{...address,label:'Teste de cobertura',neighborhood:'Bairro livre',zoneId:null},bob);
  assert.equal(saved.status,201);
  const {address:destination}=await saved.json();
  const db=rawDatabase();
  const previous=db.prepare("SELECT value FROM configuration WHERE key='settings'").get().value;
  const settings=JSON.parse(previous);
  const update=db.prepare("UPDATE configuration SET value=? WHERE key='settings'");
  const order=()=>call('orders','POST',{key:crypto.randomUUID(),token:randomBytes(32).toString('hex'),name:'Beto QA',phone:'11999999999',email:'beto@example.test',address:'',addressId:destination.id,zoneId:null,mode:'delivery',paymentMethod:'cash',note:'',consent:true,promoDrink:'coca',expectedTotal:5300,items:[{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:1}]},bob);
  try {
    update.run(JSON.stringify({...settings,zones:settings.zones.map(zone=>({...zone,active:false}))}));
    const response=await order();assert.equal(response.status,201);
    const savedOrder=await response.json();
    assert.equal(savedOrder.total,5300);
    assert.equal(savedOrder.items.at(-1).total,300);
    const row=db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get();
    const lines=receiptLines({...row,items:JSON.parse(row.items)},settings,80).map(line=>line.text).join(' ');
    assert.match(lines,/Coca-Cola 1 litro/i);
    assert.match(lines,/53,00/);
    assert.deepEqual({...db.prepare('SELECT neighborhood,delivery_fee FROM orders ORDER BY id DESC LIMIT 1').get()},{neighborhood:'Bairro livre',delivery_fee:0});
    update.run(previous);
    assert.equal((await order()).status,400);
  } finally {update.run(previous);}
});
test('integrações exigem administrador e senha, persistem cifradas e iniciam OAuth Google',async()=>{
  const payload={provider:'google',id:'teste.apps.googleusercontent.com',secret:'google-teste-secreto',password};
  const save=(jar,value)=>call('admin/integrations','PUT',value,jar);
  for(const jar of [anonymous,attendant,cook,bob])assert.equal((await save(jar,payload)).status,403);
  assert.equal((await save(manager,{...payload,password:'invalid'})).status,403);
  assert.equal((await save(manager,payload)).status,200);
  assert.equal((await account(anonymous)).googleAvailable,true);
  const status=await (await call('admin/integrations','GET',undefined,manager)).json();
  assert.equal(status.googleLoginReady,true);
  assert.ok(!JSON.stringify(status).includes(payload.secret));
  assert.ok(!rawDatabase().prepare("SELECT value FROM configuration WHERE key='integration:google'").get().value.includes(payload.secret));
  const login=await call('customer-auth/sign-in/social','POST',{provider:'google',callbackURL:origin+'/conta'},anonymous);
  assert.equal(login.status,200);
  const authUrl=new URL((await login.json()).url);
  assert.equal(authUrl.hostname,'accounts.google.com');
  assert.equal(authUrl.searchParams.get('redirect_uri'),status.googleCallback);
  assert.equal(authUrl.searchParams.get('client_id'),payload.id);
  assert.ok(authUrl.searchParams.get('state'));
});
test('Pix exige HTTPS e ativação, rejeita assinatura inválida e confirma apenas o valor correto',async()=>{
  const secret='pix-webhook-teste',id='pix-token-teste';
  assert.equal((await call('admin/integrations','PUT',{provider:'pix',id,secret,password},manager)).status,200);
  const db=rawDatabase(),settings=JSON.parse(db.prepare("SELECT value FROM configuration WHERE key='settings'").get().value);
  const store=async()=>await (await call('store')).json();
  const update=db.prepare("UPDATE configuration SET value=? WHERE key='settings'");
  const original=globalThis.fetch;
  try{
    update.run(JSON.stringify({...settings,pixEnabled:true}));
    assert.equal((await store()).pixAvailable,false);
    process.env.APP_URL='https://pizzaria.example.test/';
    assert.equal((await store()).pixAvailable,true);
    update.run(JSON.stringify({...settings,pixEnabled:false}));
    assert.equal((await store()).pixAvailable,false);
    const order=db.prepare("SELECT public_id,total FROM orders ORDER BY id DESC LIMIT 1").get();
    db.prepare("UPDATE orders SET provider_id='12345',payment_method='pix',payment_status='pending',status='awaiting_payment' WHERE public_id=?").run(order.public_id);
    let amount=order.total+1,requests=0;
    globalThis.fetch=async(url,init)=>{
      requests++;
      assert.equal(url,'https://api.mercadopago.com/v1/payments/12345');
      assert.equal(init.headers.Authorization,'Bearer '+id);
      return Response.json({id:12345,status:'approved',external_reference:order.public_id,currency_id:'BRL',payment_method_id:'pix',transaction_amount:amount/100});
    };
    const ts=Date.now(),signature=createHmac('sha256',secret).update('id:12345;request-id:abc;ts:'+ts+';').digest('hex');
    const notify=sig=>call('pix/webhook?data.id=12345','POST',{},anonymous,{'x-request-id':'abc','x-signature':'ts='+ts+',v1='+sig});
    assert.equal((await notify('invalid')).status,401);assert.equal(requests,0);
    assert.equal((await notify(signature)).status,409);
    amount=order.total;
    for(let i=0;i<2;i++)assert.equal((await notify(signature)).status,200);
    assert.deepEqual({...db.prepare("SELECT status,payment_status FROM orders WHERE provider_id='12345'").get()},{status:'received',payment_status:'paid'});
  }finally{globalThis.fetch=original;process.env.APP_URL=origin;update.run(JSON.stringify(settings));}
});
test('visitante retira ou recebe sem criar conta e só acompanha o próprio pedido com a chave',async()=>{
  const db=rawDatabase();
  db.prepare("DELETE FROM rate_limits WHERE key LIKE 'checkout:%'").run();
  const people=()=>db.prepare('SELECT count(*) n FROM customers').get().n;
  const before=people();
  const make=()=>({guest:true,guestLocation:{latitude:-11.27,longitude:-37.80,accuracy:25},key:crypto.randomUUID(),token:randomBytes(32).toString('hex'),name:'Visitante Teste',phone:'11999999999',address:'',zoneId:null,mode:'pickup',paymentMethod:'cash',note:'',consent:true,expectedTotal:5000,items:[{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:1}]});
  const pickup={...make(),note:'Sem cebola | massa fina'};
  assert.equal((await call('orders','POST',{...make(),guestLocation:undefined})).status,400);
  const response=await call('orders','POST',pickup);
  assert.equal(response.status,201,await response.clone().text());
  const order=await response.json(),path='orders/'+order.id;
  assert.equal((await (await call('orders','POST',pickup)).json()).id,order.id);
  assert.equal((await call('orders','POST',{...pickup,token:make().token})).status,409);
  const row=db.prepare('SELECT * FROM orders WHERE public_id=?').get(order.id);
  assert.equal(row.customer_id,null);assert.equal(row.email,'');assert.equal(row.name,pickup.name);assert.equal(row.note,pickup.note);
  assert.deepEqual(JSON.parse(row.guest_location),pickup.guestLocation);
  assert.equal('guest_location' in order,false);
  const kitchen={cookies:new Map()},email='cozinha-privacidade@example.test';
  await createStaff(new Request(origin+'/api/staff-auth/sign-in/email',{headers:{Origin:origin}}),{name:'Cozinha QA',email,password,role:'cozinha'});
  assert.equal((await call('staff-auth/sign-in/email','POST',{email,password},kitchen)).status,200);
  const fromPanel=async jar=>(await (await call('admin/orders','GET',undefined,jar)).json()).orders.find(o=>o.public_id===order.id);
  const checkPrivacy=async()=>{
    const admin=await fromPanel(manager);
    assert.deepEqual(admin.guest_location,pickup.guestLocation);
    assert.equal(admin.note,pickup.note);
    const cook=await fromPanel(kitchen);
    const receipt=(await (await call('admin/'+path+'/receipt','GET',undefined,attendant)).json()).order;
    for(const value of [cook,receipt]){
      assert.equal(value.note,pickup.note);
      assert.equal('guest_location' in value,false);
      assert.doesNotMatch(JSON.stringify(value),/google\.com\/maps|-11\.27/);
    }
  };
  const legacyNote=pickup.note+' | Localização informada pelo navegador: https://www.google.com/maps?q=-11.270000,-37.800000 (precisão aproximada: 25 m)';
  db.prepare("UPDATE orders SET status='confirmed' WHERE public_id=?").run(order.id);
  await checkPrivacy();
  db.prepare('UPDATE orders SET note=?,guest_location=NULL WHERE public_id=?').run(legacyNote,order.id);
  await checkPrivacy();
  const lines=receiptLines({...row,note:legacyNote,items:JSON.parse(row.items)},domain.defaultSettings,80).map(line=>line.text).join(' ');
  assert.match(lines,/Sem cebola/);
  assert.doesNotMatch(lines,/google\.com|Localização|-11\.27/);
  const move=async status=>(await call('admin/'+path,'PATCH',{action:'status',status},manager)).status;
  assert.equal(await move('preparing'),200);
  assert.equal(await move('completed'),409);
  assert.equal(await move('ready'),200);
  assert.equal(await move('completed'),409);
  assert.equal((await call('admin/'+path,'PATCH',{action:'paid'},manager)).status,200);
  assert.equal(await move('completed'),200);
  const headers={'x-order-token':pickup.token},bad={'x-order-token':make().token};
  assert.equal((await call(path,'GET',undefined,anonymous,headers)).status,200);
  assert.equal((await call(path,'GET',undefined,bob,bad)).status,404);
  assert.equal((await call(path)).status,404);
  const message={body:'Pode confirmar?',clientKey:crypto.randomUUID()};
  assert.equal((await call(path+'/messages','POST',message,anonymous,bad)).status,404);
  assert.equal((await call(path+'/messages','POST',message,anonymous,headers)).status,201);
  assert.equal((await call(path+'/messages','GET',undefined,bob)).status,404);
  assert.equal((await call(path+'/messages','GET',undefined,anonymous,headers)).status,200);
  assert.equal((await call('admin/'+path+'/messages','GET',undefined,manager)).status,200);
  const guestAddress={street:'Rua das Flores',number:'10',neighborhood:'Centro',reference:'Porta azul',zoneId:'centro'};
  const delivery={...make(),mode:'delivery',guestAddress,zoneId:'centro',expectedTotal:5500};
  assert.equal((await call('orders','POST',{...delivery,addressId})).status,400);
  assert.equal((await call('orders','POST',{...delivery,guestAddress:undefined})).status,400);
  assert.equal((await call('orders','POST',{...delivery,guestAddress:{...guestAddress,neighborhood:'Outro'}})).status,400);
  assert.equal((await call('orders','POST',{...delivery,expectedTotal:5000})).status,409);
  const delivered=await call('orders','POST',delivery);
  assert.equal(delivered.status,201,await delivered.clone().text());
  const saved=db.prepare('SELECT * FROM orders WHERE request_key=?').get(delivery.key);
  assert.equal(saved.delivery_fee,500);assert.match(saved.address,/Porta azul/);
  assert.equal(people(),before);
  assert.equal((await call('orders','POST',{...make(),paymentMethod:'pix',cpf:'12345678901'})).status,400);
});
test('Pix de visitante usa o e-mail da cobrança e exige a chave para consultar',async()=>{
  const db=rawDatabase();
  const previous=db.prepare("SELECT value FROM configuration WHERE key='settings'").get().value;
  const update=db.prepare("UPDATE configuration SET value=? WHERE key='settings'");
  const original=globalThis.fetch;
  const site='https://pizzaria.example.test';
  const input={guest:true,guestLocation:{latitude:-11.27,longitude:-37.80,accuracy:25},key:crypto.randomUUID(),token:randomBytes(32).toString('hex'),name:'Cliente Pix',email:'pix@example.test',cpf:'12345678901',phone:'79999999999',mode:'pickup',address:'',zoneId:null,paymentMethod:'pix',note:'',consent:true,expectedTotal:5000,items:[{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:1}]};
  try{
    process.env.APP_URL=site;
    update.run(JSON.stringify({...JSON.parse(previous),pixEnabled:true}));
    let payment;
    globalThis.fetch=async(url,init)=>{
      if(init.method==='POST'){
        const data=JSON.parse(init.body);
        assert.equal(data.payer.email,input.email);
        assert.equal(data.transaction_amount,50);
        payment={id:99999,status:'pending',external_reference:data.external_reference,currency_id:'BRL',payment_method_id:'pix',transaction_amount:50,point_of_interaction:{transaction_data:{qr_code:'teste'}}};
        return Response.json(payment);
      }
      assert.equal(url,'https://api.mercadopago.com/v1/payments/99999');
      return Response.json({...payment,status:'approved'});
    };
    const response=await call('orders','POST',input,anonymous,{Origin:site});
    assert.equal(response.status,201,await response.clone().text());
    const order=await response.json();
    assert.equal(order.pix.code,'teste');
    const track=async()=>(await call('orders/'+order.id,'GET',undefined,anonymous,{Origin:site,'x-order-token':input.token})).json();
    const change=db.prepare('UPDATE orders SET status=?,payment_data=? WHERE public_id=?');
    change.run('cancelled',JSON.stringify(order.pix),order.id);
    assert.equal((await track()).pix,null);
    change.run('awaiting_payment',JSON.stringify({...order.pix,expiresAt:'2020-01-01T00:00:00Z'}),order.id);
    const expired=await track();
    assert.equal(expired.pix,null);
    assert.equal(expired.pixExpired,true);
    // Uma confirmação atrasada ainda deve ser recebida após o código vencer.
    const refresh='orders/'+order.id+'/refresh-payment';
    assert.equal((await call(refresh,'POST',{},anonymous,{Origin:site})).status,404);
    const paid=await call(refresh,'POST',{},anonymous,{Origin:site,'x-order-token':input.token});
    assert.equal((await paid.json()).paymentStatus,'paid');
    assert.equal((await track()).pix,null);
  }finally{globalThis.fetch=original;process.env.APP_URL=origin;update.run(previous);}
});
function insertGuestOrder({phone,name,email,neighborhood,createdAt,status='completed',payment='paid'}){
  return rawDatabase().prepare(`INSERT INTO orders
    (public_id,token_hash,request_key,request_hash,created_at,updated_at,name,phone,email,address,neighborhood,mode,note,status,payment_method,payment_status,subtotal,delivery_fee,total,items)
    VALUES (?,'teste',?,'teste',?,?,?,?,?,'Rua QA, 12',?,'delivery','',?,'cash',?,5000,500,5500,'[]')`)
    .run(crypto.randomUUID(),crypto.randomUUID(),createdAt,createdAt,name,phone,email,neighborhood,status,payment).lastInsertRowid;
}
test('clientes visitantes exibem o último pedido do telefone e preservam os totais do histórico',async()=>{
  const db=rawDatabase(),phone='79911110001',first='2025-01-01T12:00:00.000Z',last='2025-01-02T12:00:00.000Z';
  db.exec('SAVEPOINT guest_history');
  try{
    insertGuestOrder({phone,name:'Zilda QA',email:'zilda@example.test',neighborhood:'Vila Nova',createdAt:first});
    insertGuestOrder({phone,name:'Carla QA',email:'carla@example.test',neighborhood:'Sul',createdAt:first,status:'confirmed',payment:'pending'});
    insertGuestOrder({phone,name:'Bruna QA',email:'bruna@example.test',neighborhood:'Zona Sul',createdAt:last,status:'cancelled'});
    insertGuestOrder({phone,name:'Ana QA',email:'ana.qa@example.test',neighborhood:'Centro',createdAt:last});
    const response=await call('admin/customers','GET',undefined,manager);
    assert.equal(response.status,200);
    const matches=(await response.json()).customers.filter(c=>c.id==='guest:'+phone);
    assert.deepEqual(matches,[{id:'guest:'+phone,phone,name:'Ana QA',email:'ana.qa@example.test',neighborhood:'Centro',
      orders:4,total:11000,lastOrder:last,registeredAt:first,registered:0}]);
  }finally{db.exec('ROLLBACK TO guest_history; RELEASE guest_history');}
});
test('cancelar depois de enfileirar impede o cupom automático e preserva a reimpressão manual',async()=>{
  const db=rawDatabase(),settings={printer:'Impressora simulada QA',width:80},prints=[];
  const print=async(action,payload)=>prints.push({action,payload});
  const jobStatus=id=>db.prepare('SELECT status FROM print_jobs WHERE id=?').get(id).status;
  db.exec('SAVEPOINT cancelled_print');
  try{
    db.exec("UPDATE print_jobs SET status='sent' WHERE status='pending'");
    const id=insertGuestOrder({phone:'79911110002',name:'Cliente QA',email:'cliente@example.test',neighborhood:'Centro',createdAt:'2025-01-02T12:00:00.000Z',status:'confirmed'});
    const automatic=enqueuePrint(id,'receipt',settings,'cupom:'+id);
    db.prepare("UPDATE orders SET status='cancelled' WHERE id=?").run(id);
    await processPrintQueue(print);
    assert.equal(prints.length,0);
    assert.equal(jobStatus(automatic),'cancelled');
    const manual=enqueuePrint(id,'receipt',settings);
    await processPrintQueue(print);
    assert.equal(jobStatus(manual),'sent');
    assert.equal(prints.length,1);
    assert.equal(prints[0].action,'print');
    assert.ok(prints[0].payload.lines.some(line=>/cancelado/i.test(line.text)));
  }finally{db.exec('ROLLBACK TO cancelled_print; RELEASE cancelled_print');}
});
test('a consulta de endereço rejeita coordenadas ausentes e não confunde zero com campo vazio',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({address:{road:'Rua de teste'}});};
  try{
    const lookup=query=>reverse.GET(new Request(origin+'/api/location/reverse?'+query));
    for(const query of ['','lat=0','lon=0','lat=&lon=0','lat=1&lon=%20','lat=91&lon=0','lat=0&lon=181']){
      assert.equal((await lookup(query)).status,400,query);
    }
    assert.equal(calls,0);
    for(let i=0;i<2;i++){
      const result=await lookup('lat=0&lon=0');
      assert.equal(result.status,200);
      assert.match(result.headers.get('cache-control'),/no-store/);
      assert.equal((await result.json()).address.road,'Rua de teste');
    }
    assert.equal(calls,1);
  }finally{globalThis.fetch=original;}
});
test.after(()=>{rawDatabase().close();for(const name of readdirSync(temporary)){try{unlinkSync(join(temporary,name));}catch{}}try{rmdirSync(temporary);}catch{}});

test('horário de Brasília, vias de 58 e 80 mm e bebidas agrupadas sem somar a cortesia às pagas',()=>{
  const settings={...domain.defaultSettings,acceptingOrders:true,openingMode:'schedule',hours:[{day:1,open:'18:00',close:'00:30'}]};
  const created_at='2026-12-29T02:59:00Z';
  assert.equal(domain.isOpen(settings,new Date(created_at)),true);
  assert.equal(domain.isOpen(settings,new Date('2026-12-29T03:29:00Z')),true);
  assert.equal(domain.isOpen(settings,new Date('2026-12-29T03:30:00Z')),false);
  assert.equal(domain.orderStatusLabel('out_for_delivery','delivery'),'Enviado');
  const drink={name:'Guaraná',quantity:1,total:600,details:'Bebidas'};
  const pizza={name:'Pizza Grande',quantity:1,total:8500,details:'Atum / Mussarela / Carne seca'};
  const order={id:71,created_at,mode:'delivery',status:'out_for_delivery',name:'Teste',note:'',items:[drink,pizza,drink,{...drink,details:'Cortesia da pizzaria',total:0}]};
  for(const width of [58,80]){
    for(const [copy,title] of [['receipt','VIA DO CLIENTE'],['kitchen','VIA DA COZINHA'],['delivery','VIA DO ENTREGADOR']]){
      const lines=receiptLines(order,settings,width,copy).map(l=>l.text);
      assert.ok(lines.includes(title));
      assert.ok(lines.some(l=>/28.12.2026.*23:59/.test(l)));
      assert.ok(lines.includes('2x Guaraná')&&lines.includes('1x Guaraná'));
      assert.ok(lines.includes('TOTAL DE REFRIS GRÁTIS: 1'));
      assert.ok(lines.includes('1/3 Carne seca'));
      assert.equal(lines.filter(l=>l.startsWith('1/3 ')).length,3);
      assert.ok(lines.every(l=>l.length<=(width===58?32:48)));
    }
  }
});
