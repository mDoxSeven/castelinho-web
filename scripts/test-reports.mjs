import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,basename,sep} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {runMigrations} from './sqlite.mjs';

const temporary=mkdtempSync(join(tmpdir(),'castelinho-reports-'));
process.env.DATABASE_PATH=join(temporary,'reports.sqlite');process.env.APP_URL='http://localhost:3000';process.env.BETTER_AUTH_SECRET=randomBytes(32).toString('hex');
runMigrations();mkdirSync('outputs/tests',{recursive:true});
await build({stdin:{contents:"export * as routes from './app/api/[...path]/route';export * as auth from './app/api/staff-auth/[...all]/route';export {createStaff} from './lib/staff-repository';export {rawDatabase} from './lib/database';export {priceCart,defaultCatalog} from './lib/domain';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',outfile:'outputs/tests/reports.mjs'});
const {routes,auth,createStaff,rawDatabase,priceCart,defaultCatalog}=await import(pathToFileURL(resolve('outputs/tests/reports.mjs')).href);
const origin=process.env.APP_URL,password='Reports-test-password-123',manager={cookie:''},cook={cookie:''};
const request=new Request(origin+'/api/staff-auth/sign-in/email',{headers:{Origin:origin}});
await createStaff(request,{name:'Gestor QA',email:'reports@example.test',password,role:'admin'});
await createStaff(request,{name:'Cozinha QA',email:'cook-reports@example.test',password,role:'cozinha'});
for(const [jar,email] of [[manager,'reports@example.test'],[cook,'cook-reports@example.test']]){
  const response=await auth.POST(new Request(origin+'/api/staff-auth/sign-in/email',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email,password})}),{params:Promise.resolve({all:['sign-in','email']})});
  assert.equal(response.status,200);jar.cookie=response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
}
const call=(query,jar=manager)=>routes.GET(new Request(origin+'/api/admin/reports?'+query,{headers:{Cookie:jar.cookie}}),{params:Promise.resolve({path:['admin','reports']})});
function order(items,{status='completed',payment='paid',at='2026-11-20T18:00:00.000Z',mode='delivery'}={}){
  const subtotal=items.reduce((sum,item)=>sum+item.total,0),fee=mode==='delivery'?500:0;
  rawDatabase().prepare('INSERT INTO orders(public_id,token_hash,request_key,request_hash,created_at,updated_at,name,phone,email,address,neighborhood,mode,note,status,payment_method,payment_status,subtotal,delivery_fee,total,items) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),'test',randomUUID(),'test',at,at,'Mesmo cliente QA','11900000000','qa@example.test','Rua QA, 1','Centro',mode,'',status,'cash',payment,subtotal,fee,subtotal+fee,JSON.stringify(items));
}
const pizza=(size,quantity,flavors)=>({kind:'pizza',name:'Pizza '+size,sizeName:size,details:flavors.map(f=>f.name).join(' / '),flavors,quantity,unitPrice:5000,total:5000*quantity});
const portion=name=>({name,id:name,fraction:1});
const small=pizza('Pequena',8,[portion('Mussarela')]);
const medium=pizza('Média',5,[{...portion('Calabresa'),fraction:.5},{...portion('Portuguesa'),fraction:.5}]);
const product={kind:'product',name:'Suco de acerola 500ml com água',details:'Sucos',category:'Sucos',quantity:3,unitPrice:1000,total:3000};
order([small,medium,product]);
order([{name:'Pizza Grande',details:'Calabresa / Portuguesa · Borda Catupiry',quantity:2,unitPrice:6500,total:13000}],{mode:'pickup'});
order([pizza('Pequena',99,[portion('Não contar')])],{status:'cancelled'});
order([pizza('Pequena',99,[portion('Não contar')])],{payment:'pending',status:'received'});
order([pizza('Pequena',99,[portion('Não contar')])],{payment:'refunded'});
order([pizza('Pequena',99,[portion('Não contar')])],{at:'2026-11-20T02:59:59.999Z'});
order([pizza('Pequena',99,[portion('Não contar')])],{at:'2026-11-21T03:00:00.000Z'});
const period='from=2026-11-20&to=2026-11-20';

test('relatórios exigem administrador e não expõem vendas para cozinha ou visitantes',async()=>{
  assert.equal((await call(period,{cookie:''})).status,403);assert.equal((await call(period,cook)).status,403);
});
test('quantidades por tamanho, meio a meio, itens e entrega não duplicam valores por cliente ou sabor',async()=>{
  const response=await call(period);assert.equal(response.status,200);const r=await response.json();
  assert.equal(r.summary.paidOrders,2);assert.equal(r.summary.revenue,81500);assert.equal(r.summary.deliveryRevenue,500);
  assert.equal(r.itemSales.pizzaQuantity,15);assert.equal(r.itemSales.productQuantity,3);
  assert.equal(r.itemSales.pizzaRevenue,78000);assert.equal(r.itemSales.productRevenue,3000);
  assert.equal(r.itemSales.pizzasBySize.find(x=>x.sizeName==='Pequena').quantity,8);
  assert.equal(r.itemSales.pizzasBySize.find(x=>x.sizeName==='Média').quantity,5);
  assert.equal(r.itemSales.pizzasBySize.find(x=>x.sizeName==='Grande').quantity,2);
  assert.equal(r.itemSales.flavorsBySize.find(x=>x.sizeName==='Média'&&x.name==='Calabresa').quantityEquivalent,2.5);
  assert.equal(r.itemSales.flavorsBySize.find(x=>x.sizeName==='Grande'&&x.name==='Portuguesa').quantityEquivalent,1);
  assert.equal(r.itemSales.flavorsBySize.some(x=>x.name.includes('Borda')||x.name==='Não contar'),false);
  assert.equal(r.products.find(x=>x.name==='Pizza Pequena').quantity,8);
  assert.equal(r.products.find(x=>x.name==='Suco de acerola 500ml com água').quantity,3);
  assert.equal(r.channels.find(x=>x.mode==='pickup').count,1);
  assert.equal(r.neighborhoods[0].count,1);
});
test('novos pedidos guardam tamanho e frações dos sabores com os nomes vigentes na compra',()=>{
  const result=priceCart([{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44','salgada-1'],borderId:null,quantity:1}],defaultCatalog).items[0];
  assert.equal(result.kind,'pizza');assert.equal(result.sizeId,'pequena');assert.equal(result.sizeName,'Pequena');
  assert.equal(result.flavors.length,2);assert.equal(result.flavors.reduce((sum,f)=>sum+f.fraction,0),1);
});
test('mudanças no cardápio não reescrevem a descrição ou o valor histórico das vendas',async()=>{
  const catalog=structuredClone(defaultCatalog);catalog.sizes.find(s=>s.id==='pequena').name='Novo tamanho';
  catalog.flavors.forEach(f=>f.name='Novo sabor');
  rawDatabase().prepare("INSERT INTO configuration(key,value) VALUES('catalog',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(catalog));
  const r=await (await call(period)).json();assert.equal(r.itemSales.pizzasBySize.find(x=>x.sizeName==='Pequena').quantity,8);
  assert.ok(r.itemSales.flavorsBySize.some(x=>x.name==='Mussarela'));assert.equal(r.summary.revenue,81500);
});
test('rejeita datas inexistentes e períodos invertidos e devolve totais zerados sem vendas',async()=>{
  assert.equal((await call('from=2026-02-30&to=2026-03-01')).status,400);
  assert.equal((await call('from=2026-11-21&to=2026-11-20')).status,400);
  const r=await (await call('from=2025-01-01&to=2025-01-01')).json();assert.equal(r.itemSales.pizzaQuantity,0);assert.equal(r.summary.revenue,0);
});
after(()=>{rawDatabase().close();const target=resolve(temporary);assert.ok(target.startsWith(resolve(tmpdir())+sep)&&basename(target).startsWith('castelinho-reports-'));rmSync(target,{recursive:true,force:true});});
