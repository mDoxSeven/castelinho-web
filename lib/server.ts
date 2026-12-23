import {credentials,publicHttps} from './integrations';
import {sqliteDatabase} from './database';
import { defaultCatalog,defaultSettings,emptyPromotion,type Catalog,type Promotion,type Settings } from './domain';

export type Runtime={MP_ACCESS_TOKEN?:string;MP_WEBHOOK_SECRET?:string;PUBLIC_SITE_URL?:string;BETTER_AUTH_SECRET?:string;RESEND_API_KEY?:string;CUSTOMER_EMAIL_FROM?:string;GOOGLE_CLIENT_ID?:string;GOOGLE_CLIENT_SECRET?:string};
export const runtime=():Runtime=>{
  const env=process.env;
  return {PUBLIC_SITE_URL:(env.APP_URL||env.PUBLIC_SITE_URL)?.replace(/\/$/,''),BETTER_AUTH_SECRET:env.BETTER_AUTH_SECRET,RESEND_API_KEY:env.RESEND_API_KEY,CUSTOMER_EMAIL_FROM:env.CUSTOMER_EMAIL_FROM,
    get GOOGLE_CLIENT_ID(){return credentials('google')[0]},get GOOGLE_CLIENT_SECRET(){return credentials('google')[1]},
    get MP_ACCESS_TOKEN(){return credentials('pix')[0]},get MP_WEBHOOK_SECRET(){return credentials('pix')[1]}};
};
export const database=()=>sqliteDatabase();
export function siteOrigin(request:Request){
  const configured=new URL(runtime().PUBLIC_SITE_URL||'http://localhost:3000');
  const origin=request.headers.get('origin');
  if(['localhost','127.0.0.1'].includes(configured.hostname)&&origin){
    try{const candidate=new URL(origin);if(['localhost','127.0.0.1'].includes(candidate.hostname)&&candidate.protocol===configured.protocol&&candidate.port===configured.port)return candidate.origin;}catch{}
  }
  return configured.origin;
}
export async function config<T>(key:string,fallback:T):Promise<T>{
  const row=await database().prepare('SELECT value FROM configuration WHERE key=?').bind(key).first<{value:string}>();
  return row?JSON.parse(row.value):structuredClone(fallback);
}
export const getSettings=()=>config<Settings>('settings',defaultSettings);
export async function getCatalog(){
  const catalog=await config<Catalog>('catalog',defaultCatalog);
  return {...catalog,pizzaPricing:catalog.pizzaPricing??defaultCatalog.pizzaPricing,borderPricing:catalog.borderPricing??defaultCatalog.borderPricing};
}
export const getPromotion=()=>config<Promotion>('promotion',emptyPromotion);
export async function setConfig(key:string,value:unknown){await database().prepare('INSERT INTO configuration(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,JSON.stringify(value)).run();}
export async function adminUser(request:Request){
  const {currentStaff}=await import('./staff-auth');
  const staff=await currentStaff(request);return staff?.role==='admin'?staff:null;
}
export function pixAvailable(settings:Settings){const e=runtime();return settings.pixEnabled&&Boolean(e.MP_ACCESS_TOKEN&&e.MP_WEBHOOK_SECRET&&publicHttps(e.PUBLIC_SITE_URL));}
export async function digest(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(b=>b.toString(16).padStart(2,'0')).join('');}
export function safeEqual(a:string,b:string){if(a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0;}
export class HttpError extends Error { constructor(public status:number,message:string){super(message);} }
export async function limit(request:Request,bucket:string,max:number){
  const ip=process.env.TRUST_PROXY==='1'?(request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local'):'local';
  const key=bucket+':'+await digest(ip);
  const window=Math.floor(Date.now()/600000);
  const row=await database().prepare('INSERT INTO rate_limits(key,window,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET window=excluded.window,count=CASE WHEN rate_limits.window=excluded.window THEN rate_limits.count+1 ELSE 1 END RETURNING count').bind(key,window).first<{count:number}>();
  if((row?.count??0)>max)throw new HttpError(429,'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
  // Only hashed IPs are retained, in bounded ten minute windows.
  if(Math.random()<0.01)await database().prepare('DELETE FROM rate_limits WHERE window<?').bind(window-6).run();
}
export async function mercadoPago(path:string,init:RequestInit={}){
  const response=await fetch('https://api.mercadopago.com'+path,{...init,signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+runtime().MP_ACCESS_TOKEN,'Content-Type':'application/json',...init.headers}});
  if(!response.ok)throw new HttpError(502,'Não foi possível consultar o Pix agora. Tente novamente.');
  return response.json() as Promise<Record<string,any>>;
}
export type Order=Record<string,any>;
export async function reconcile(order:Order,payment:Record<string,any>){
  if(String(payment.id)!==String(order.provider_id)||payment.external_reference!==order.public_id||payment.currency_id!=='BRL'||payment.payment_method_id!=='pix'||Math.round(Number(payment.transaction_amount)*100)!==order.total)throw new HttpError(409,'Pagamento divergente. Procure a pizzaria.');
  const now=new Date().toISOString();
  if(payment.status==='approved'){
    // Never reopen cancelled/completed orders. Repeated callbacks cannot duplicate acceptance.
    await database().prepare("UPDATE orders SET payment_status='paid',paid_at=COALESCE(paid_at,?),updated_at=?,refund_needed=CASE WHEN status='cancelled' THEN 1 ELSE refund_needed END,status=CASE WHEN status='awaiting_payment' THEN 'received' ELSE status END WHERE public_id=? AND payment_status NOT IN ('refunded','charged_back')").bind(now,now,order.public_id).run();
  }else if(['refunded','charged_back'].includes(payment.status)){
    await database().prepare("UPDATE orders SET payment_status=?,refund_needed=0,status='cancelled',updated_at=? WHERE public_id=?").bind(payment.status,now,order.public_id).run();
  }else if(['rejected','cancelled'].includes(payment.status)){
    await database().prepare("UPDATE orders SET payment_status=?,status=CASE WHEN status='awaiting_payment' THEN 'cancelled' ELSE status END,updated_at=? WHERE public_id=? AND payment_status='pending'").bind(payment.status,now,order.public_id).run();
  }
}
function customerPix(order:Order){
  const unavailable={pix:null,pixExpired:false};
  if(order.status!=='awaiting_payment'||order.payment_method!=='pix'||order.payment_status!=='pending'||!order.payment_data)return unavailable;
  try{
    const data=JSON.parse(order.payment_data);
    if(!data?.code)return unavailable;
    const expires=data.expiresAt?Date.parse(data.expiresAt):Date.parse(order.created_at)+30*60000;
    if(!Number.isFinite(expires)||expires<=Date.now())return {pix:null,pixExpired:true};
    return {pix:{code:data.code,image:data.image,expiresAt:new Date(expires).toISOString()},pixExpired:false};
  }catch{return unavailable;}
}
export async function publicOrder(order:Order){
  return {id:order.public_id,number:order.id,createdAt:order.created_at,status:order.status,paymentStatus:order.payment_status,paymentMethod:order.payment_method,total:order.total,subtotal:order.subtotal,deliveryFee:order.delivery_fee,mode:order.mode,items:JSON.parse(order.items),...customerPix(order),refundNeeded:Boolean(order.refund_needed)};
}
