import {runtime} from '@/lib/server';

export const dynamic='force-dynamic';

const cache=new Map<string,{value:unknown;expires:number}>();
let queue=Promise.resolve();
let nextRequest=0;
let pending=0;
const headers={'Cache-Control':'private, no-store'};

export async function GET(request:Request){
  const url=new URL(request.url);
  const latitude=Number(url.searchParams.get('lat')?.trim()||NaN);
  const longitude=Number(url.searchParams.get('lon')?.trim()||NaN);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)
    return Response.json({error:'Coordenadas inválidas.'},{status:400,headers});
  const key=latitude.toFixed(5)+','+longitude.toFixed(5);
  const cached=cache.get(key);
  if(cached&&cached.expires>Date.now())return Response.json(cached.value,{headers});
  if(pending>=6)return Response.json({error:'Busca ocupada. Tente novamente em instantes.'},{status:429,headers});
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(9000)]);
  if(cache.size>200)cache.clear();
  pending++;
  const lookup=queue.then(async()=>{
    signal.throwIfAborted();
    const again=cache.get(key);
    if(again&&again.expires>Date.now())return again.value;
    const wait=Math.max(0,nextRequest-Date.now());
    if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
    signal.throwIfAborted();
    nextRequest=Date.now()+1100;
    const target=new URL('https://nominatim.openstreetmap.org/reverse');
    target.search=new URLSearchParams({format:'jsonv2',addressdetails:'1',lat:String(latitude),lon:String(longitude),'accept-language':'pt-BR'}).toString();
    const response=await fetch(target,{signal,cache:'no-store',headers:{'User-Agent':'CastelinhoPizzaria/1.0 (reverse geocoding for customer delivery; '+(runtime().PUBLIC_SITE_URL??'https://github.com/mDoxSeven/castelinho-web')+')','Accept':'application/json'}});
    if(!response.ok)throw Error('Serviço de endereços indisponível.');
    const body=await response.json();
    const value={address:body.address??{},attribution:'© OpenStreetMap contributors'};
    cache.set(key,{value,expires:Date.now()+24*60*60*1000});
    return value;
  });
  queue=lookup.then(()=>{},()=>{});
  try{return Response.json(await lookup,{headers});}
  catch{return Response.json({error:'Endereço indisponível.'},{status:502,headers});}
  finally{pending--;}
}
