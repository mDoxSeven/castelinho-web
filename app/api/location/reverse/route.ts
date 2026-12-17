import {runtime} from '@/lib/server';

export const dynamic='force-dynamic';

const cache=new Map<string,{value:unknown;expires:number}>();
let queue=Promise.resolve();
let nextRequest=0;

export async function GET(request:Request){
  const url=new URL(request.url);
  const latitude=Number(url.searchParams.get('lat'));
  const longitude=Number(url.searchParams.get('lon'));
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)
    return Response.json({error:'Coordenadas inválidas.'},{status:400});
  const key=latitude.toFixed(5)+','+longitude.toFixed(5);
  const cached=cache.get(key);
  if(cached&&cached.expires>Date.now())return Response.json(cached.value);
  if(cache.size>200)cache.clear();
  const lookup=queue.then(async()=>{
    const again=cache.get(key);
    if(again&&again.expires>Date.now())return again.value;
    const wait=Math.max(0,nextRequest-Date.now());
    if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
    nextRequest=Date.now()+1100;
    const target=new URL('https://nominatim.openstreetmap.org/reverse');
    target.search=new URLSearchParams({format:'jsonv2',addressdetails:'1',lat:String(latitude),lon:String(longitude),'accept-language':'pt-BR'}).toString();
    const response=await fetch(target,{headers:{'User-Agent':'CastelinhoPizzaria/1.0 (reverse geocoding for customer delivery; '+(runtime().PUBLIC_SITE_URL??'https://github.com/mDoxSeven/castelinho-web')+')','Accept':'application/json'}});
    if(!response.ok)throw Error('Serviço de endereços indisponível.');
    const body=await response.json();
    const value={address:body.address??{},attribution:'© OpenStreetMap contributors'};
    cache.set(key,{value,expires:Date.now()+24*60*60*1000});
    return value;
  });
  queue=lookup.then(()=>{},()=>{});
  try{return Response.json(await lookup,{headers:{'Cache-Control':'private, max-age=3600'}});}
  catch{return Response.json({error:'Endereço indisponível.'},{status:502});}
}
