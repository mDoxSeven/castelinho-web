import {customerNote,guestLocationSchema,staffOrderDetails} from '@/lib/order-location';
import {integrationSource,publicHttps,saveIntegration} from '@/lib/integrations';
import {verifyPassword} from 'better-auth/crypto';
import {readChat,sendChat,markChatRead,chatInbox,customerChatUnread} from '@/lib/chat-repository';
import {currentStaff,requireStaff} from '@/lib/staff-auth';
import {createStaff,listStaff,updateStaff,resetStaffPassword} from '@/lib/staff-repository';
import { z } from 'zod';
import { promoChoice,cartItemSchema,catalogSchema,promotionSchema,settingsSchema,priceCart,isOpen,nextOrderStatuses,creditSurcharge } from '@/lib/domain';
import { database,getSettings,getCatalog,getPromotion,setConfig,adminUser,pixAvailable,digest,safeEqual,HttpError,limit,mercadoPago,reconcile,publicOrder,runtime,siteOrigin,type Order } from '@/lib/server';
import {currentCustomer,requireCustomer,customerAccount,googleAvailable,recoveryAvailable} from '@/lib/customer-auth';
import {listAddresses,findAddress,saveAddress,deleteAddress,updateProfile,findCustomer,customerView} from '@/lib/customer-repository';
import {customerProfileSchema,formatAddress,guestAddressSchema,formatGuestAddress,normalizeNeighborhood} from '@/lib/customer-domain';
import {aggregateItemSales,type ItemSaleRow} from '@/lib/report-items';
import {can,type StaffPermission} from '@/lib/staff-domain';
import {getPrintSettings,listPrinters,enqueuePrint,recentPrintJobs} from '@/lib/printing';
import {printablePixImage,printSettingsSchema,receiptNeedsPaymentConfirmation} from '@/lib/print-domain';

export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const orderInput=z.object({
  key:z.string().uuid(),token:z.string().regex(/^[a-f0-9]{64}$/),
  name:z.string().trim().min(2).max(100),phone:z.string().regex(/^\d{10,11}$/),email:z.union([z.string().trim().email().max(180),z.literal('')]).default(''),
  cpf:z.string().regex(/^\d{11}$/).optional(),address:z.string().trim().max(300),zoneId:z.string().max(80).nullable(),
  mode:z.enum(['delivery','pickup']),paymentMethod:z.enum(['pix','cash']),note:z.string().trim().max(500),
  promoDrink:promoChoice.optional(),items:z.array(cartItemSchema).min(1).max(40),consent:z.literal(true),
  expectedTotal:z.number().int().min(1).max(60000000),
  addressId:z.string().uuid().nullable().default(null),
  guest:z.boolean().optional(),guestAddress:guestAddressSchema.optional(),guestLocation:guestLocationSchema.optional(),
});
const getOrder=(id:string)=>database().prepare('SELECT * FROM orders WHERE public_id=?').bind(id).first<Order>();
const deliveryPaymentInput=z.object({
  method:z.enum(['pix','cash','credit','debit']),
  tendered:z.number().int().min(0).max(100000000).nullable(),
}).strict();

async function ownedOrder(request:Request,id:string){
  const order=await getOrder(id);const token=request.headers.get('x-order-token')??'';
  if(order?.customer_id){
    const customer=await currentCustomer(request);
    if(!customer||customer.id!==order.customer_id)throw new HttpError(404,'Pedido não encontrado na sua conta.');
    return order;
  }
  if(!order||!safeEqual(order.token_hash,await digest(token)))throw new HttpError(404,'Pedido não encontrado neste dispositivo.');
  return order;
}
async function body(request:Request){
  if(Number(request.headers.get('content-length')??0)>80000)throw new HttpError(413,'Dados muito grandes.');
  const raw=await request.text();if(raw.length>80000)throw new HttpError(413,'Dados muito grandes.');
  try{return JSON.parse(raw);}catch{throw new HttpError(400,'Dados inválidos.');}
}
async function createOrder(request:Request){
  const input=orderInput.parse(await body(request));
  if(input.guest&&input.addressId)throw new HttpError(400,'Informe o endereço deste pedido.');
  if(input.guest&&!input.guestLocation)throw new HttpError(400,'Ative a localização para fazer um pedido sem login.');
  const customer=input.guest?{id:null,name:input.name,phone:input.phone,email:input.email}:await requireCustomer(request);
  if(input.paymentMethod==='pix'&&!customer.email)throw new HttpError(400,'Informe o e-mail para o Pix.');
  const requestHash=await digest(JSON.stringify({...input,customerId:customer.id}));
  const tokenHash=await digest(input.token);
  let order=await database().prepare('SELECT * FROM orders WHERE request_key=?').bind(input.key).first<Order>();
  if(order&&(order.customer_id!==customer.id||!safeEqual(order.request_hash,requestHash)||!safeEqual(order.token_hash,tokenHash)))throw new HttpError(409,'O pedido mudou. Atualize a sacola e tente novamente.');
  if(!order){
    await limit(request,'checkout',12);
    const [settings,catalog]=await Promise.all([getSettings(),getCatalog()]);
    if(!customerProfileSchema.safeParse({name:customer.name,phone:customer.phone}).success)throw new HttpError(400,'Complete seu nome e telefone em Minha conta antes de pedir.');
    if(!isOpen(settings))throw new HttpError(409,'A pizzaria não está recebendo pedidos agora.');
    if(input.mode==='pickup'&&!settings.pickupEnabled)throw new HttpError(400,'A retirada está indisponível.');
    const savedAddress=input.mode==='delivery'&&customer.id&&input.addressId?await findAddress(customer.id,input.addressId):null;
    const guestAddress=input.guest&&input.mode==='delivery'?input.guestAddress:undefined;
    const address=savedAddress??guestAddress;
    const zone=settings.zones.find(z=>z.id===(address?.zoneId??input.zoneId)&&z.active);
    if(input.mode==='delivery'){
      if(!address)throw new HttpError(400,'Informe o endereço de entrega.');
      if(settings.zones.some(z=>z.active)&&(!zone||((guestAddress||!address.zoneId)&&normalizeNeighborhood(address.neighborhood)!==normalizeNeighborhood(zone.name))))
        throw new HttpError(400,'Escolha um bairro atendido pela pizzaria.');
    }
    const destination=savedAddress?formatAddress(savedAddress):guestAddress?formatGuestAddress(guestAddress):'Retirada na pizzaria';
    if(input.paymentMethod==='cash'&&!settings.cashEnabled)throw new HttpError(400,'O pagamento na entrega está indisponível.');
    if(input.paymentMethod==='pix'&&(!pixAvailable(settings)||!input.cpf))throw new HttpError(400,'O Pix ainda não está disponível. Escolha outra forma de pagamento.');
    const priced=priceCart(input.items,catalog,input.promoDrink);
    if(priced.subtotal<settings.minimumOrder)throw new HttpError(400,'O valor está abaixo do pedido mínimo.');
    const fee=input.mode==='delivery'?(zone?.fee??0):0;
    if(input.expectedTotal!==priced.subtotal+fee)throw new HttpError(409,'O cardápio ou a taxa mudou. Atualize a página e confira os valores antes de pedir.');
    const guestLocation=input.guest&&input.guestLocation?JSON.stringify(input.guestLocation):null;
    const id=crypto.randomUUID();const now=new Date().toISOString();
    await database().prepare('INSERT INTO orders(public_id,token_hash,request_key,request_hash,created_at,updated_at,name,phone,email,address,neighborhood,mode,note,status,payment_method,payment_status,subtotal,delivery_fee,total,items,customer_id,guest_location) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request_key) DO NOTHING')
      .bind(id,tokenHash,input.key,requestHash,now,now,customer.name,customer.phone,customer.email,destination,input.mode==='delivery'?(zone?.name??address!.neighborhood):'Retirada',input.mode,input.note,input.paymentMethod==='pix'?'awaiting_payment':'received',input.paymentMethod,'pending',priced.subtotal,fee,priced.subtotal+fee,JSON.stringify(priced.items),customer.id,guestLocation).run();
    order=await database().prepare('SELECT * FROM orders WHERE request_key=?').bind(input.key).first<Order>();
    if(!order||order.customer_id!==customer.id||!safeEqual(order.token_hash,tokenHash)||!safeEqual(order.request_hash,requestHash))throw new HttpError(409,'Pedido divergente. Atualize a sacola.');
  }
  if(order.payment_method==='pix'&&!order.provider_id&&order.status==='awaiting_payment'){
    const payment=await mercadoPago('/v1/payments',{method:'POST',headers:{'X-Idempotency-Key':order.public_id},body:JSON.stringify({transaction_amount:order.total/100,description:`Pedido Castelinho #${order.id}`,payment_method_id:'pix',external_reference:order.public_id,notification_url:runtime().PUBLIC_SITE_URL+'/api/pix/webhook',date_of_expiration:new Date(Date.now()+30*60000).toISOString(),payer:{email:order.email,first_name:order.name,identification:{type:'CPF',number:input.cpf}}})});
    if(!payment.id)throw new HttpError(502,'Não foi possível gerar o Pix. Tente novamente.');
    const tx=payment.point_of_interaction?.transaction_data;
    const pix=tx?{code:tx.qr_code,image:tx.qr_code_base64,expiresAt:payment.date_of_expiration}:null;
    await database().prepare('UPDATE orders SET provider_id=?,payment_data=?,updated_at=? WHERE public_id=? AND provider_id IS NULL').bind(String(payment.id),JSON.stringify(pix),new Date().toISOString(),order.public_id).run();
    order=(await getOrder(order.public_id))!;
    await reconcile(order,payment);
    order=(await getOrder(order.public_id))!;
  }
  return json(await publicOrder(order),201);
}
async function webhook(request:Request){
  const env=runtime();if(!env.MP_WEBHOOK_SECRET||!env.MP_ACCESS_TOKEN)throw new HttpError(503,'Pix não configurado.');
  const url=new URL(request.url);const id=url.searchParams.get('data.id')??'';
  const requestId=request.headers.get('x-request-id')??'';
  const signature=request.headers.get('x-signature')??'';
  const fields=Object.fromEntries(signature.split(',').map(p=>p.trim().split('=')));
  if(!/^[a-zA-Z0-9-]{1,80}$/.test(id)||!requestId||!fields.ts||!fields.v1)throw new HttpError(401,'Assinatura ausente.');
  const timestamp=Number(fields.ts);const ms=timestamp<1e12?timestamp*1000:timestamp;
  if(!Number.isFinite(ms)||Math.abs(Date.now()-ms)>10*60000)throw new HttpError(401,'Assinatura expirada.');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.MP_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const manifest=`id:${id.toLowerCase()};request-id:${requestId};ts:${fields.ts};`;
  const expected=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(manifest)))).map(b=>b.toString(16).padStart(2,'0')).join('');
  if(!safeEqual(expected,fields.v1))throw new HttpError(401,'Assinatura inválida.');
  const order=await database().prepare('SELECT * FROM orders WHERE provider_id=?').bind(id).first<Order>();
  if(!order)return json({received:true});
  const payment=await mercadoPago('/v1/payments/'+encodeURIComponent(id));
  await reconcile(order,payment);
  return json({received:true});
}
function dateRange(url:URL){
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const from=url.searchParams.get('from')??today;const to=url.searchParams.get('to')??today;
  const valid=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
  if(!valid(from)||!valid(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)throw new HttpError(400,'Escolha um período válido, de até um ano.');
  return [new Date(from+'T00:00:00-03:00').toISOString(),new Date(Date.parse(to+'T00:00:00-03:00')+86400000).toISOString()];
}
async function report(url:URL){
  const range=dateRange(url);const db=database();
  const paid="payment_status='paid' AND status<>'cancelled'";
  const result=await db.batch([
    db.prepare(`SELECT COUNT(*) orders,COALESCE(SUM(CASE WHEN ${paid} THEN total ELSE 0 END),0) revenue,COALESCE(SUM(CASE WHEN ${paid} THEN 1 ELSE 0 END),0) paidOrders,COALESCE(SUM(CASE WHEN ${paid} THEN delivery_fee ELSE 0 END),0) deliveryRevenue,SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) cancelled,COALESCE(SUM(CASE WHEN refund_needed=1 THEN total ELSE 0 END),0) refunds FROM orders WHERE created_at>=? AND created_at<?`).bind(...range),
    db.prepare(`SELECT neighborhood name,COUNT(*) count,SUM(total) revenue FROM orders WHERE created_at>=? AND created_at<? AND ${paid} AND mode='delivery' GROUP BY neighborhood ORDER BY count DESC,revenue DESC`).bind(...range),
    db.prepare(`SELECT substr(datetime(created_at,'-3 hours'),1,10) day,SUM(total) revenue,COUNT(*) count FROM orders WHERE created_at>=? AND created_at<? AND ${paid} GROUP BY day ORDER BY day`).bind(...range),
    db.prepare(`SELECT payment_method name,COUNT(*) count,SUM(total) revenue FROM orders WHERE created_at>=? AND created_at<? AND ${paid} GROUP BY payment_method`).bind(...range),
    db.prepare(`SELECT json_extract(j.value,'$.name') name,SUM(json_extract(j.value,'$.quantity')) quantity,SUM(json_extract(j.value,'$.total')) revenue FROM orders o,json_each(o.items) j WHERE o.created_at>=? AND o.created_at<? AND ${paid} GROUP BY json_extract(j.value,'$.name') ORDER BY quantity DESC LIMIT 10`).bind(...range),
    db.prepare(`SELECT json_extract(j.value,'$.kind') kind,json_extract(j.value,'$.sizeName') sizeName,
      json_extract(j.value,'$.name') name,json_extract(j.value,'$.details') details,
      json_extract(j.value,'$.category') category,json_extract(j.value,'$.flavors') flavors,
      SUM(json_extract(j.value,'$.quantity')) quantity,SUM(json_extract(j.value,'$.total')) revenue
      FROM orders o,json_each(o.items) j WHERE o.created_at>=? AND o.created_at<? AND ${paid}
      GROUP BY 1,2,3,4,5,6`).bind(...range),
    db.prepare(`SELECT mode,COUNT(*) count,SUM(total) revenue FROM orders WHERE created_at>=? AND created_at<? AND ${paid} GROUP BY mode`).bind(...range),
  ]);
  const catalog=await getCatalog();
  return json({summary:result[0].results[0],neighborhoods:result[1].results,days:result[2].results,payments:result[3].results,products:result[4].results,
    channels:result[6].results,itemSales:aggregateItemSales(result[5].results as ItemSaleRow[],catalog.sizes.filter(s=>s.active).map(s=>s.name))});
}
async function handle(request:Request,context:{params:Promise<{path:string[]}>}){
  try{
    const path=(await context.params).path.join('/');const method=request.method;const url=new URL(request.url);
    if(method!=='GET'&&path!=='pix/webhook'){
      if(request.headers.get('origin')!==siteOrigin(request))throw new HttpError(403,'Origem não autorizada.');
      if(!request.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'Envie dados em JSON.');
    }
    if(path==='store'&&method==='GET'){
      const [settings,catalog,promotion,staff,customer]=await Promise.all([getSettings(),getCatalog(),getPromotion(),currentStaff(request),currentCustomer(request)]);
      return json({settings,catalog,promotion:promotion.active||can(staff,'catalog')?promotion:null,open:isOpen(settings),pixAvailable:pixAvailable(settings),admin:staff?.role==='admin',staff,customer:customer?{name:customer.name}:null});
    }
    if(path==='staff/me'&&method==='GET')return json({staff:await currentStaff(request)});
    if(path==='account'&&method==='GET')return json(await customerAccount(request));
    if(path.startsWith('account/')){
      const customer=await requireCustomer(request);
      if(path==='account/chat-unread'&&method==='GET')return json(await customerChatUnread(request));
      if(path==='account/profile'&&method==='PUT')return json({customer:await updateProfile(customer.id,await body(request))});
      if(path==='account/addresses'&&method==='GET')return json({addresses:await listAddresses(customer.id)});
      if(path==='account/addresses'&&method==='POST')return json({address:await saveAddress(customer.id,await body(request))},201);
      if(/^account\/addresses\/[a-f0-9-]{36}$/.test(path)){
        const id=path.split('/')[2];
        if(method==='PUT')return json({address:await saveAddress(customer.id,await body(request),id)});
        if(method==='DELETE'){await deleteAddress(customer.id,id);return json({deleted:true});}
      }
      if(path==='account/orders'&&method==='GET'){
        const page=Math.max(0,Math.min(10000,Number(url.searchParams.get('page')??0)||0));
        const result=await database().prepare('SELECT * FROM orders WHERE customer_id=? ORDER BY id DESC LIMIT 20 OFFSET ?').bind(customer.id,page*20).all<Order>();
        const owned=await Promise.all(result.results.map(async order=>({...await publicOrder(order),address:order.address,name:order.name,phone:order.phone})));
        return json({orders:owned,hasMore:result.results.length===20});
      }
    }
    const customerChat=path.match(/^orders\/([a-f0-9-]{36})\/messages(\/read)?$/);
    if(customerChat){
      if(method==='GET'&&!customerChat[2])return json(await readChat(request,customerChat[1],'customer'));
      if(method==='POST'&&customerChat[2])return json(await markChatRead(request,customerChat[1],'customer',await body(request)));
      if(method==='POST'){const result=await sendChat(request,customerChat[1],'customer',await body(request));return json(result,result.duplicate?200:201);}
    }
    if(path==='orders'&&method==='POST')return await createOrder(request);
    if(path==='pix/webhook'&&method==='POST')return await webhook(request);
    if(/^orders\/[a-f0-9-]{36}$/.test(path)&&method==='GET'){
      const order=await ownedOrder(request,path.split('/')[1]);return json(await publicOrder(order));
    }
    if(/^orders\/[a-f0-9-]{36}\/refresh-payment$/.test(path)&&method==='POST'){
      await limit(request,'pix-poll',120);
      const order=await ownedOrder(request,path.split('/')[1]);
      if(order.payment_method==='pix'&&order.provider_id&&order.payment_status==='pending'){
        await reconcile(order,await mercadoPago('/v1/payments/'+encodeURIComponent(order.provider_id)));
      }
      return json(await publicOrder((await getOrder(order.public_id))!));
    }
    if(path.startsWith('admin/')){
      const staff=await requireStaff(request);
      const staffChat=path.match(/^admin\/orders\/([a-f0-9-]{36})\/messages(\/read)?$/);
      const operational=Boolean(staffChat)||path==='admin/chat/inbox'||path==='admin/orders'&&method==='GET'||/^admin\/orders\/[a-f0-9-]{36}$/.test(path)&&method==='PATCH';
      const deliveryPayment=path.match(/^admin\/orders\/([a-f0-9-]{36})\/delivery-payment$/);
      const permission:StaffPermission|undefined=deliveryPayment?'payments':path==='admin/store'?'store':path==='admin/delivery'?'delivery':path==='admin/catalog'||path==='admin/promotion'?'catalog':path==='admin/reports'?'reports':path.startsWith('admin/customers')?'customers':path.startsWith('admin/printing')||/^admin\/orders\/[a-f0-9-]{36}\/(print|receipt)$/.test(path)?'print':undefined;
      if(staff.role!=='admin'&&!operational&&path!=='admin/live'&&(!permission||!can(staff,permission)))throw new HttpError(403,'Sua função não tem permissão para essa operação.');
      if(path==='admin/live'&&method==='GET'){
        const filter=staff.role==='cozinha'?"status IN ('received','confirmed','preparing','ready')":"status NOT IN ('completed','cancelled','awaiting_payment')";
        const result=await database().prepare('SELECT id,public_id,status,created_at FROM orders WHERE '+filter+' ORDER BY id DESC LIMIT 1000').all();
        const settings=await getSettings();
        return json({orders:result.results,open:isOpen(settings),settings,staff});
      }
      if(path==='admin/store'&&method==='PATCH'){
        const input=z.object({openingMode:z.enum(['schedule','open','closed']).optional(),estimatedMinutes:z.number().int().min(10).max(180).optional()}).strict().parse(await body(request));
        const settings=settingsSchema.parse({...await getSettings(),...input,...(input.openingMode?{acceptingOrders:input.openingMode!=='closed'}:{})});
        if(settings.acceptingOrders&&!settings.cashEnabled&&!pixAvailable(settings))throw new HttpError(400,'Conecte o Mercado Pago ou ative dinheiro antes de abrir a loja.');
        await setConfig('settings',settings);return json({saved:true});
      }
      if(path==='admin/delivery'&&method==='PUT'){
        const input=z.object({zones:settingsSchema.shape.zones}).strict().parse(await body(request));
        await setConfig('settings',settingsSchema.parse({...await getSettings(),zones:input.zones}));return json({saved:true});
      }
      if(path==='admin/printing'&&method==='GET')return json({settings:await getPrintSettings(),printers:staff.role==='admin'?await listPrinters():[],supported:process.platform==='win32',jobs:recentPrintJobs(staff.role==='cozinha')});
      if(path==='admin/printing'&&method==='PUT'){
        if(staff.role!=='admin')throw new HttpError(403,'Somente o administrador configura as impressoras.');
        const input=printSettingsSchema.parse(await body(request));const old=await getPrintSettings();
        if(input.printer&&!(await listPrinters()).some((p:any)=>p.name===input.printer))throw new HttpError(400,'Essa impressora não está instalada no Windows do servidor.');
        if((input.autoKitchen||input.autoReceipt)&&!input.printer)throw new HttpError(400,'Selecione a impressora antes de ativar a impressão automática.');
        const enabledSince=old.enabledSince??new Date().toISOString();
        await setConfig('printing',{...input,enabledSince:!old.autoKitchen&&!old.autoReceipt?new Date().toISOString():enabledSince});return json({saved:true});
      }
      if(path==='admin/printing/test'&&method==='POST'){
        if(staff.role!=='admin')throw new HttpError(403,'Somente o administrador envia o teste.');
        await limit(request,'printer-test',12);return json({id:enqueuePrint(null,'test',await getPrintSettings())},201);
      }
      if(deliveryPayment&&method==='PUT'){
        if(staff.role==='cozinha'||!can(staff,'payments'))throw new HttpError(403,'Somente o atendimento pode confirmar a forma de pagamento.');
        const input=deliveryPaymentInput.parse(await body(request));
        const order=await getOrder(deliveryPayment[1]);
        if(!order)throw new HttpError(404,'Pedido não encontrado.');
        if(order.mode!=='delivery'||order.status==='cancelled')throw new HttpError(409,'Esse pedido não está disponível para confirmar o pagamento da entrega.');
        if((order.payment_status==='paid'||order.payment_method==='pix'||input.method==='pix'||['out_for_delivery','completed'].includes(order.status))&&input.method!==order.payment_method){
          throw new HttpError(409,'A forma de pagamento deste pedido não pode ser alterada.');
        }
        if(input.method==='pix'&&order.payment_status!=='paid'&&!printablePixImage(order))throw new HttpError(409,'O Pix deste pedido está indisponível ou expirou.');
        const base=order.subtotal+order.delivery_fee;
        const total=base+(input.method==='credit'?creditSurcharge(base):0);
        if((input.method==='cash'&&input.tendered!==null&&input.tendered<total)||(input.method!=='cash'&&input.tendered!==null)){
          throw new HttpError(400,'Confira o valor em dinheiro informado para o troco.');
        }
        const result=await database().prepare(`UPDATE orders SET payment_method=?,total=?,cash_tendered=?,delivery_payment_confirmed=1,updated_at=?
          WHERE public_id=? AND status=? AND payment_method=? AND payment_status=?
          AND delivery_payment_confirmed=? AND cash_tendered IS ?`).bind(input.method,total,input.tendered,new Date().toISOString(),order.public_id,order.status,order.payment_method,order.payment_status,order.delivery_payment_confirmed,order.cash_tendered).run();
        if(!result.meta.changes)throw new HttpError(409,'O pedido mudou. Atualize e confira a forma de pagamento novamente.');
        return json({payment_method:input.method,total,cash_tendered:input.tendered,delivery_payment_confirmed:1});
      }
      const receipt=path.match(/^admin\/orders\/([a-f0-9-]{36})\/(print|receipt)$/);
      if(receipt){
        if(staff.role==='cozinha'||!can(staff,'print'))throw new HttpError(403,'O cupom completo está disponível para o atendimento autorizado.');
        const order=await getOrder(receipt[1]);if(!order)throw new HttpError(404,'Pedido não encontrado.');
        const pendingConfirmation=receiptNeedsPaymentConfirmation({
          mode:order.mode,status:order.status,payment_status:order.payment_status,delivery_payment_confirmed:order.delivery_payment_confirmed,
        });
        if(pendingConfirmation)throw new HttpError(409,'Confirme a forma de pagamento antes de imprimir a entrega.');
        if(receipt[2]==='print'&&method==='POST'){
          await limit(request,'printer-order',120);
          const {kind}=z.object({kind:z.enum(['receipt','kitchen','delivery']).default('receipt')}).strict().parse(await body(request));
          if(kind==='delivery'&&order.mode!=='delivery')throw new HttpError(400,'Pedido de retirada sem entregador.');
          return json({id:enqueuePrint(order.id,kind,await getPrintSettings())},201);
        }
        if(receipt[2]==='receipt'&&method==='GET'){
          const items=JSON.parse(order.items);const settings=await getSettings();
          const delivery=order.mode==='delivery';
          return json({
            width:(await getPrintSettings()).width,
            settings:{name:settings.name,address:settings.address,phone:settings.phone},
            order:{
              id:order.id,created_at:order.created_at,name:order.name,
              mode:order.mode,note:customerNote(order.note),status:order.status,
              phone:order.phone,address:delivery?order.address:undefined,neighborhood:delivery?order.neighborhood:undefined,
              payment_method:order.payment_method,payment_status:order.payment_status,
              subtotal:order.subtotal,delivery_fee:order.delivery_fee,total:order.total,
              cash_tendered:order.cash_tendered,
              items:items.map((item:any)=>({name:item.name,details:item.details,quantity:item.quantity,sizeName:item.sizeName,flavors:item.flavors,total:item.total})),
            },
            pixImage:printablePixImage(order),
          });
        }
      }
      if(path==='admin/chat/inbox'&&method==='GET')return json(await chatInbox(request));
      if(staffChat){
        if(method==='GET'&&!staffChat[2])return json(await readChat(request,staffChat[1],'staff'));
        if(method==='POST'&&staffChat[2])return json(await markChatRead(request,staffChat[1],'staff',await body(request)));
        if(method==='POST'){const result=await sendChat(request,staffChat[1],'staff',await body(request));return json(result,result.duplicate?200:201);}
      }
      if(path==='admin/team'&&method==='GET')return json({members:await listStaff()});
      if(path==='admin/team'&&method==='POST')return json({member:await createStaff(request,await body(request),staff)},201);
      if(/^admin\/team\/[A-Za-z0-9-]{1,100}$/.test(path)&&method==='PUT')return json(updateStaff(staff,path.split('/')[2],await body(request)));
      if(/^admin\/team\/[A-Za-z0-9-]{1,100}\/password$/.test(path)&&method==='POST'){const input=z.object({password:z.string()}).strict().parse(await body(request));return json(await resetStaffPassword(staff,path.split('/')[2],input.password));}

      if(path==='admin/settings'&&method==='PUT'){
        const settings=settingsSchema.parse(await body(request));
        if(settings.acceptingOrders&&!settings.cashEnabled&&!pixAvailable(settings))throw new HttpError(400,'Conecte o Mercado Pago ou ative dinheiro antes de abrir a loja.');
        await setConfig('settings',settings);return json({saved:true});
      }
      if(path==='admin/catalog'&&method==='PUT'){
        const catalog=catalogSchema.parse(await body(request));await setConfig('catalog',catalog);return json({saved:true});
      }
      if(path==='admin/promotion'&&method==='PUT'){
        const promotion=promotionSchema.parse(await body(request));
        await setConfig('promotion',promotion);
        return json({promotion});
      }
      if(path==='admin/integrations'&&method==='PUT'){
        if(staff.role!=='admin')throw new HttpError(403,'Somente o administrador pode configurar integrações.');
        const field=z.string().trim().min(8).max(1024).regex(/^[!-~]+$/,'Confira a credencial.');
        const input=z.object({provider:z.enum(['google','pix']),id:field,secret:field,password:z.string().min(1).max(128)}).strict().parse(await body(request));
        if(integrationSource(input.provider)!=='panel')throw new HttpError(409,'Configuração indisponível neste ambiente.');
        const origin=siteOrigin(request);
        if(!publicHttps(origin)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))throw new HttpError(400,'Configure o domínio HTTPS da loja.');
        if(input.provider==='google'&&!input.id.endsWith('.apps.googleusercontent.com'))throw new HttpError(400,'Confira o ID do cliente Web do Google.');
        await limit(request,'integration:'+staff.id,6);
        const account=await database().prepare("SELECT password FROM staff_auth_account WHERE user_id=? AND provider_id='credential'").bind(staff.id).first<{password:string}>();
        if(!account?.password||!await verifyPassword({hash:account.password,password:input.password}))throw new HttpError(403,'Confira a senha de administrador.');
        if(input.provider==='pix'&&await database().prepare("SELECT 1 FROM orders WHERE payment_method='pix' AND payment_status='pending' AND status='awaiting_payment' AND provider_id IS NOT NULL AND datetime(created_at)>datetime('now','-35 minutes') LIMIT 1").first())throw new HttpError(409,'Há pagamentos Pix em aberto. Aguarde a conclusão antes de trocar a conta.');
        saveIntegration(input.provider,input.id,input.secret);
        return json({saved:true});
      }
      if(path==='admin/integrations'&&method==='GET'){
        const e=runtime();return json({pixToken:Boolean(e.MP_ACCESS_TOKEN),pixWebhook:Boolean(e.MP_WEBHOOK_SECRET),pixUrl:publicHttps(e.PUBLIC_SITE_URL),pixCallback:siteOrigin(request)+"/api/pix/webhook",googleSource:integrationSource("google"),pixSource:integrationSource("pix"),pixEnabled:(await getSettings()).pixEnabled,pdvConnected:false,account:staff.email,customerAuthReady:Boolean(e.BETTER_AUTH_SECRET&&e.BETTER_AUTH_SECRET.length>=32),googleLoginReady:googleAvailable(),customerRecoveryReady:recoveryAvailable(),googleCallback:siteOrigin(request)+'/api/customer-auth/callback/google'});
      }
      if(path==='admin/reports'&&method==='GET')return await report(url);
      if(path==='admin/orders'&&method==='GET'){
        const range=dateRange(url);const page=Math.max(0,Math.min(10000,Number(url.searchParams.get('page')??0)||0));
        const kitchen=staff.role==='cozinha';
        const filter=kitchen?" AND status IN ('received','confirmed','preparing','ready')":'';
        const result=await database().prepare('SELECT * FROM orders WHERE created_at>=? AND created_at<?'+filter+' ORDER BY id DESC LIMIT 100 OFFSET ?').bind(...range,page*100).all<Order>();
        if(kitchen)return json({orders:result.results.map(o=>({id:o.id,public_id:o.public_id,name:o.name.split(' ')[0],created_at:o.created_at,mode:o.mode,note:customerNote(o.note),status:o.status,delivery_payment_confirmed:o.delivery_payment_confirmed,items:JSON.parse(o.items).map((item:any)=>({name:item.name,details:item.details,quantity:item.quantity}))})),hasMore:result.results.length===100});
        return json({orders:result.results.map(o=>({...o,...staffOrderDetails(o.note,o.guest_location),token_hash:undefined,request_hash:undefined,request_key:undefined,payment_data:undefined,items:JSON.parse(o.items)})),hasMore:result.results.length===100});
      }
      if(path==='admin/customers'&&method==='GET'){
        const result=await database().prepare(`SELECT c.id,c.phone,c.name,c.email,
          COALESCE((SELECT a.neighborhood FROM customer_addresses a WHERE a.customer_id=c.id ORDER BY a.is_default DESC,a.created_at LIMIT 1),'') neighborhood,
          COUNT(o.id) orders,COALESCE(SUM(CASE WHEN o.payment_status='paid' AND o.status<>'cancelled' THEN o.total ELSE 0 END),0) total,
          MAX(o.created_at) lastOrder,c.created_at registeredAt,1 registered
          FROM customers c LEFT JOIN orders o ON o.customer_id=c.id GROUP BY c.id
          UNION ALL
          SELECT 'guest:'||phone id,phone,name,email,neighborhood,orders,total,created_at lastOrder,registeredAt,0 registered
          FROM (
            SELECT phone,name,email,neighborhood,created_at,COUNT(*) OVER history orders,
              SUM(CASE WHEN payment_status='paid' AND status<>'cancelled' THEN total ELSE 0 END) OVER history total,
              MIN(created_at) OVER history registeredAt,ROW_NUMBER() OVER (history ORDER BY created_at DESC,id DESC) position
            FROM orders WHERE customer_id IS NULL WINDOW history AS (PARTITION BY phone)
          ) WHERE position=1 ORDER BY registeredAt DESC LIMIT 500`).all();
        return json({customers:result.results});
      }
      if(/^admin\/customers\/[a-f0-9-]{36}$/.test(path)&&method==='GET'){
        const id=path.split('/')[2];const customer=await findCustomer(id);if(!customer)throw new HttpError(404,'Cliente não encontrado.');
        return json({customer:customerView(customer),addresses:await listAddresses(id)});
      }
      if(/^admin\/orders\/[a-f0-9-]{36}$/.test(path)&&method==='PATCH'){
        const input=z.object({action:z.enum(['status','paid']),status:z.string().optional()}).strict().parse(await body(request));
        if(input.action==='paid'&&!can(staff,'payments')||input.status==='cancelled'&&!can(staff,'cancel'))throw new HttpError(403,'Solicite autorização ao administrador para essa ação.');
        if(staff.role==='cozinha'&&(input.action!=='status'||!['preparing','ready'].includes(input.status??'')))throw new HttpError(403,'A cozinha pode somente iniciar ou finalizar o preparo.');
        const order=await getOrder(path.split('/')[2]);if(!order)throw new HttpError(404,'Pedido não encontrado.');
        const now=new Date().toISOString();
        if(input.action==='paid'){
          if(!['cash','credit','debit'].includes(order.payment_method)||order.status==='cancelled')throw new HttpError(409,'Esse pagamento precisa ser confirmado pela operadora.');
          const result=await database().prepare("UPDATE orders SET payment_status='paid',paid_at=COALESCE(paid_at,?),updated_at=? WHERE public_id=? AND payment_method=? AND status<>'cancelled'").bind(now,now,order.public_id,order.payment_method).run();
          if(!result.meta.changes)throw new HttpError(409,'O pedido mudou. Confira a forma de pagamento.');
        }else{
          const status=input.status??'';
          if(!nextOrderStatuses(order.status,order.mode).includes(status))throw new HttpError(409,'Essa mudança de etapa não é permitida.');
          if(status==='completed'&&order.payment_status!=='paid')throw new HttpError(409,'Confirme o recebimento antes de concluir o pedido.');
          const result=await database().prepare("UPDATE orders SET status=?,updated_at=?,refund_needed=CASE WHEN ?='cancelled' AND payment_status='paid' THEN 1 ELSE refund_needed END WHERE public_id=? AND status=?").bind(status,now,status,order.public_id,order.status).run();
          if(!result.meta.changes)throw new HttpError(409,'O pedido foi atualizado. Recarregue a lista.');
        }
        return json({saved:true});
      }
    }
    throw new HttpError(404,'Página não encontrada.');
  }catch(error){
    if(error instanceof z.ZodError)return json({error:error.issues[0]?.message??'Confira os campos.'},400);
    if(error instanceof HttpError)return json({error:error.message},error.status);
    if(error instanceof Error&&/sacola|bebida|tamanho|sabor|borda|unidades/.test(error.message))return json({error:error.message},400);
    console.error('store_request_failed',error instanceof Error?error.name:'unknown');
    return json({error:'Não foi possível concluir agora. Tente novamente em instantes.'},500);
  }
}
export const GET=handle;export const POST=handle;export const PUT=handle;export const PATCH=handle;export const DELETE=handle;
