'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {LuUser,LuPlus,LuCheck,LuLoaderCircle} from 'react-icons/lu';
import './checkout-location.css';
import {ForgetGuestDetails,readGuestDetails,saveGuestDetails} from './guest-details';
import {Modal} from './modal';
import {AddressForm} from './address-form';
import {FoodIcon} from './food-icon';
import {api,type Store} from '@/lib/client';
import {loadAccount} from '@/lib/customer-client';
import {formatAddress,normalizeNeighborhood,type CustomerAccount,type CustomerAddress} from '@/lib/customer-domain';
import {formatMoney as money,type PromoChoice,type CartItem} from '@/lib/domain';
import type {SavedOrder} from './ordering';

const returnLink='/conta?voltar='+encodeURIComponent('/?checkout=1');
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(b=>b.toString(16).padStart(2,'0')).join('');
type GuestLocation={latitude:number;longitude:number;accuracy:number};
const blankAddress={street:'',number:'',neighborhood:'',complement:'',reference:'',zoneId:''};
const manualAddress='Localização recebida. Não foi possível identificar o endereço. Confira os dados ou preencha o endereço manualmente.';
function readLocation(signal:AbortSignal){
  return new Promise<GuestLocation>((resolve,reject)=>{
    if(!navigator.geolocation){reject(new Error('Este navegador não oferece localização.'));return;}
    const unavailable='Não foi possível obter sua localização agora. Confira o GPS e tente novamente.';
    signal.addEventListener('abort',()=>reject(new Error(unavailable)),{once:true});
    navigator.geolocation.getCurrentPosition(
      ({coords})=>resolve({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy}),
      error=>reject(new Error(error.code===1?'Permissão de localização recusada. Ative a localização nas configurações do navegador e tente novamente.':unavailable)),
      {enableHighAccuracy:true,timeout:15000,maximumAge:0},
    );
  });
}
function mapText(...values:unknown[]){
  return values.find((value):value is string=>typeof value==='string'&&Boolean(value.trim()))?.trim()??'';
}
export function Checkout({store,cart,promoDrink,subtotal,onClose,onSuccess}:{store:Store;cart:CartItem[];promoDrink:PromoChoice;subtotal:number;onClose:()=>void;onSuccess:(order:any,credentials:SavedOrder)=>void}){
  const {settings}=store;const [account,setAccount]=useState<CustomerAccount|null>(null),[loading,setLoading]=useState(true),[mode,setMode]=useState(settings.pickupEnabled?'pickup':'delivery'),[addressId,setAddress]=useState(''),[payment,setPayment]=useState(store.pixAvailable?'pix':'cash'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [addingAddress,setAddingAddress]=useState(false);
  const [memory,setMemory]=useState(readGuestDetails);
  const guest=memory||null;
  const [remember,setRemember]=useState(memory!==false);
  function matchingZone(neighborhood:string){
    return settings.zones.find(z=>z.active&&normalizeNeighborhood(z.name)===normalizeNeighborhood(neighborhood))?.id??'';
  }
  const [addressDraft,setAddressDraft]=useState(()=>({
    ...blankAddress,...guest?.address,zoneId:matchingZone(guest?.address?.neighborhood??''),
  }));
  const [guestLocation,setGuestLocation]=useState<GuestLocation|null>(null);
  const [locationBusy,setLocationBusy]=useState(false);
  const [locationMessage,setLocationMessage]=useState('');
  const [locationInfo,setLocationInfo]=useState(false);
  const locationRequest=useRef<AbortController|null>(null);
  useEffect(()=>()=>{locationRequest.current?.abort();locationRequest.current=null;},[]);
  function forgetGuest(){
    setMemory(false);setRemember(false);setAddressDraft(blankAddress);
    setGuestLocation(null);setLocationMessage('');setLocationInfo(false);
  }
  async function fillFromLocation(location:GuestLocation,signal:AbortSignal){
    try{
      const response=await fetch('/api/location/reverse?lat='+location.latitude+'&lon='+location.longitude,{signal});
      if(!response.ok)throw Error('Busca de endereço indisponível.');
      const address=(await response.json())?.address;
      if(signal.aborted)return;
      const street=mapText(address?.road,address?.pedestrian,address?.residential);
      const neighborhood=mapText(address?.suburb,address?.neighbourhood,address?.city_district);
      if(!street&&!neighborhood){setLocationMessage(manualAddress);return;}
      // Uma sugestão parcial também substitui o endereço inteiro e a taxa anterior.
      setAddressDraft({...blankAddress,street,neighborhood,number:mapText(address?.house_number),zoneId:matchingZone(neighborhood)});
      setLocationMessage('Endereço sugerido pela localização. Confirme rua, número e bairro antes de pedir. Dados de mapa: © OpenStreetMap.');
    }catch{if(!signal.aborted)setLocationMessage(manualAddress);}
  }
  async function askLocation(fillAddress=false){
    if(locationRequest.current)return null;
    const request=new AbortController();
    locationRequest.current=request;
    setGuestLocation(null);setLocationBusy(true);setLocationMessage('');setLocationInfo(false);
    let timer=window.setTimeout(()=>request.abort(),15000);
    try{
      const location=await readLocation(request.signal);
      window.clearTimeout(timer);
      if(request.signal.aborted)return null;
      setGuestLocation(location);
      if(fillAddress){
        timer=window.setTimeout(()=>request.abort(),10000);
        await fillFromLocation(location,request.signal);
        if(request.signal.aborted&&locationRequest.current===request)setLocationMessage(manualAddress);
      }else setLocationMessage('Localização recebida. Confira os dados do endereço antes de pedir.');
      return location;
    }catch(error){
      if(locationRequest.current===request){setLocationInfo(true);setLocationMessage((error as Error).message);}
      return null;
    }finally{
      window.clearTimeout(timer);
      if(locationRequest.current===request){locationRequest.current=null;setLocationBusy(false);}
    }
  }
  const hasDeliveryZones=settings.zones.some(zone=>zone.active);
  function addressSaved(address:CustomerAddress){
    setAccount(current=>current&&({...current,addresses:[...current.addresses.map(item=>address.isDefault?{...item,isDefault:false}:item),address]}));
    setAddress(address.id);
    setAddingAddress(false);
  }
  const attempt=useRef<{fingerprint:string;key:string;token:string}|null>(null);
  async function reload(){setLoading(true);try{const current=await loadAccount();setAccount(current);setAddress(current.addresses.find(a=>a.isDefault)?.id??current.addresses[0]?.id??'');setError('');}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
  useEffect(()=>{void reload();},[]);
  const selected=account?.addresses.find(a=>a.id===addressId);
  function zoneFor(address:CustomerAddress|undefined){return address?settings.zones.find(zone=>zone.active&&(address.zoneId?zone.id===address.zoneId:normalizeNeighborhood(zone.name)===normalizeNeighborhood(address.neighborhood))):undefined;}
  const customer=account?.customer;
  const zone=customer?zoneFor(selected):settings.zones.find(z=>z.active&&z.id===addressDraft.zoneId);
  const deliveryReady=(!customer||Boolean(selected))&&(!hasDeliveryZones||Boolean(zone));
  const total=subtotal+(mode==='delivery'?(zone?.fee??0):0);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy||locationBusy||locationRequest.current||!account||mode==='delivery'&&(!deliveryReady||addingAddress))return;const values=new FormData(event.currentTarget);setBusy(true);setError('');
    const field=(key:string)=>String(values.get(key)??'').trim();
    const guestAddress=!customer&&mode==='delivery'?{
      street:field('street'),number:field('number'),complement:field('complement'),reference:field('reference'),
      neighborhood:zone?.name??field('neighborhood'),zoneId:zone?.id??null,
    }:undefined;
    let location=guestLocation;
    if(!customer&&!location){location=await askLocation();if(!location){setBusy(false);return;}}
    const phone=customer?.phone??field('phone').replace(/\D/g,'');
    if(!/^\d{10,11}$/.test(phone)){setBusy(false);setError('Informe o telefone com DDD.');return;}
    const payload={guest:!customer,guestLocation:!customer?location:undefined,guestAddress,name:customer?.name??field('name'),phone,email:customer?.email??field('email'),cpf:payment==='pix'?String(values.get('cpf')).replace(/\D/g,''):undefined,address:'',addressId:customer&&mode==='delivery'?addressId:null,zoneId:mode==='delivery'?zone?.id??null:null,mode,paymentMethod:payment,note:String(values.get('note')??''),items:cart,promoDrink,expectedTotal:total,consent:values.get('consent')==='on'};
    const fingerprint=JSON.stringify(payload);if(!attempt.current||attempt.current.fingerprint!==fingerprint)attempt.current={fingerprint,key:crypto.randomUUID(),token:randomToken()};const current=attempt.current;
    try{const result=await api('orders',{method:'POST',body:JSON.stringify({...payload,key:current.key,token:current.token})});
      if(!customer){
        const stored=saveGuestDetails(remember?{name:payload.name,phone,email:payload.email,address:guestAddress}:false);
        if(!stored)window.alert('Pedido recebido. Não foi possível atualizar os dados salvos neste navegador.');
      }
      onSuccess(result,{id:result.id,token:current.token});}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <Modal title="Falta pouco para pedir" onClose={()=>{if(!busy)onClose();}}>{loading?<div className="empty-state"><LuLoaderCircle className="spin" size={28}/><p>Buscando seu cadastro…</p></div>:!account?<div className="notice error"><p>{error}</p><button className="btn secondary" onClick={reload}>Tentar novamente</button></div>:customer&&!customer.phone?<div className="checkout-login"><LuUser size={40}/><h3>Complete seu cadastro</h3><p>Falta seu telefone com DDD para a pizzaria confirmar o atendimento.</p><a className="btn primary full" href={returnLink}>Completar meus dados</a></div>:<div className="checkout-form">{customer?<div className="checkout-customer"><div><b>{customer.name}</b><p>{customer.phone}<br/>{customer.email}</p></div><a href={returnLink}>Editar dados</a></div>:<>
        <div className="checkout-customer"><div><b>Pedido sem cadastro</b><p>Já tem conta? Entre para usar seus endereços salvos.</p></div><a href={returnLink}>Entrar</a></div>
        <div className="notice">Para pedidos sem login, compartilhe sua localização ao finalizar. A pizzaria usa essa informação para conferir o pedido.</div>
        <div className="form-grid" key={guest?"saved":"blank"}>
          <label>Seu nome<input form="send-order" name="name" defaultValue={guest?.name??""} autoComplete="name" required minLength={2} maxLength={100} placeholder="Nome para o pedido"/></label>
          <label>Telefone com DDD<input form="send-order" name="phone" defaultValue={guest?.phone??""} type="tel" autoComplete="tel" required maxLength={20} placeholder="(79) 99999-9999"/></label>
        </div>
        <label className="checkbox-label"><input type="checkbox" checked={remember} disabled={busy} onChange={e=>setRemember(e.target.checked)}/>Lembrar meus dados neste navegador</label>
        <ForgetGuestDetails disabled={busy||locationBusy} onForget={forgetGuest}/>
      </>}<h3>Como você quer receber?</h3><div className="segmented">{settings.pickupEnabled&&<button type="button" className={mode==='pickup'?'selected':''} disabled={busy||locationBusy} onClick={()=>setMode('pickup')}><FoodIcon name="bag" size={25}/>Retirar</button>}<button type="button" className={mode==='delivery'?'selected':''} disabled={busy||locationBusy} onClick={()=>setMode('delivery')}><FoodIcon name="delivery" size={27}/>Entrega</button></div>{mode==='pickup'&&<div className="notice"><FoodIcon name="pin" size={24}/>{settings.address}</div>}{customer&&mode==='delivery'&&<><h3>Escolha seu endereço</h3><div className="checkout-address-options">{account.addresses.map(address=>{const deliveryZone=zoneFor(address);return <label className={'checkout-address-option '+(addressId===address.id?'selected':'')} key={address.id}><input type="radio" name="addressChoice" checked={addressId===address.id} disabled={hasDeliveryZones&&!deliveryZone} onChange={()=>setAddress(address.id)}/><span><b>{address.label}{address.isDefault?' · Principal':''}</b><small>{formatAddress(address)}</small><strong>{deliveryZone?'Entrega: '+money(deliveryZone.fee):hasDeliveryZones?'Bairro sem entrega disponível no momento':'Entrega: '+money(0)}</strong></span></label>;})}</div>
      {account.addresses.length>0&&<button type="button" className="checkout-address-link text-button" disabled={account.addresses.length>=8||busy} onClick={()=>setAddingAddress(value=>!value)}><LuPlus size={18}/>{addingAddress?'Cancelar novo endereço':'Adicionar novo endereço'}</button>}
      {(!account.addresses.length||addingAddress)&&<AddressForm initial={null} zones={settings.zones} onSave={addressSaved}/>}</>}
      <form id="send-order" onSubmit={submit} className="checkout-form">
        {!customer&&mode==='delivery'&&<>
          <h3>Endereço de entrega</h3><button type="button" className="btn secondary" disabled={locationBusy||busy} onClick={()=>void askLocation(true)}>{locationBusy?'Buscando localização…':'Usar minha localização'}</button>{locationMessage&&<p role="status">{locationMessage}</p>}
          {hasDeliveryZones?<label>Bairro<select name="zone" required disabled={busy||locationBusy} value={addressDraft.zoneId} onChange={e=>{
            const selected=settings.zones.find(z=>z.active&&z.id===e.target.value);
            setAddressDraft({...addressDraft,zoneId:selected?.id??'',neighborhood:selected?.name??''});
          }}>
            <option value="">Selecione o bairro</option>
            {settings.zones.filter(z=>z.active).map(z=><option key={z.id} value={z.id}>{z.name} · {money(z.fee)}</option>)}
          </select></label>:<label>Bairro<input name="neighborhood" disabled={busy||locationBusy} value={addressDraft.neighborhood} onChange={e=>setAddressDraft({...addressDraft,neighborhood:e.target.value})} autoComplete="address-level3" required minLength={2} maxLength={120}/></label>}
          <div className="form-grid">
            <label>Rua ou avenida<input name="street" disabled={busy||locationBusy} value={addressDraft.street} onChange={e=>setAddressDraft({...addressDraft,street:e.target.value})} autoComplete="address-line1" required minLength={2} maxLength={160}/></label>
            <label>Número<input name="number" disabled={busy||locationBusy} value={addressDraft.number} onChange={e=>setAddressDraft({...addressDraft,number:e.target.value})} required maxLength={20} placeholder="Número ou S/N"/></label>
          </div>
          <label>Complemento (opcional)<input name="complement" disabled={busy||locationBusy} value={addressDraft.complement} onChange={e=>setAddressDraft({...addressDraft,complement:e.target.value})} autoComplete="address-line2" maxLength={120} placeholder="Apartamento, bloco, casa…"/></label>
          <label>Ponto de referência (opcional)<input name="reference" disabled={busy||locationBusy} value={addressDraft.reference} onChange={e=>setAddressDraft({...addressDraft,reference:e.target.value})} maxLength={200}/></label>
        </>}
        <h3>Pagamento</h3><div className="payment-options">{store.pixAvailable&&<label><input type="radio" name="payment" checked={payment==='pix'} onChange={()=>setPayment('pix')}/>Pix · Mercado Pago<small>Confirmação automática</small></label>}{settings.cashEnabled&&<label><input type="radio" name="payment" checked={payment==='cash'} onChange={()=>setPayment('cash')}/>Dinheiro na {mode==='pickup'?'retirada':'entrega'}<small>Pagamento confirmado pela pizzaria</small></label>}</div>{!customer&&payment==='pix'&&<label>E-mail para o Pix<input name="email" defaultValue={guest?.email??""} key={guest?"saved-email":"blank-email"} type="email" autoComplete="email" required maxLength={180}/></label>}{payment==='pix'&&<label>CPF do pagador<input name="cpf" inputMode="numeric" required minLength={11} maxLength={14} placeholder="Apenas para a cobrança Pix"/></label>}<label>Observações<textarea name="note" maxLength={500} placeholder="Algum detalhe para o atendimento?" rows={2}/></label><label className="checkbox-label"><input name="consent" type="checkbox" required/>Confirmo os dados e autorizo seu uso para atender e entregar este pedido.</label><div className="checkout-total"><div><span>Itens</span><b>{money(subtotal-(promoDrink==='coca'?300:0))}</b></div>{promoDrink!=='sem'&&<div><span>{promoDrink==='coca'?'Coca-Cola 1 L · Promoção':'Guaraná 1 L'}</span><b>{promoDrink==='coca'?'+ R$ 3,00':'Grátis'}</b></div>}<div><span>Entrega</span><b>{mode==='pickup'?'Retirada no balcão':deliveryReady?money(zone?.fee??0):'Escolha um endereço atendido'}</b></div><div className="total-row"><span>Total</span><strong>{money(total)}</strong></div></div>{error&&<p className="form-error" role="alert">{error}</p>}<button className="btn primary full" disabled={busy||locationBusy||payment==='cash'&&!settings.cashEnabled||mode==='delivery'&&(!deliveryReady||addingAddress)||subtotal<settings.minimumOrder}>{busy?<LuLoaderCircle className="spin" size={18}/>:<LuCheck size={18}/>} {busy?'Enviando pedido…':payment==='pix'?'Gerar Pix e enviar pedido':'Enviar pedido'}</button>{subtotal<settings.minimumOrder&&<p className="form-error">Pedido mínimo: {money(settings.minimumOrder)}</p>}{!customer&&<small>Acompanhe o último pedido e converse com a pizzaria neste navegador em “Meu pedido”.</small>}<small>Previsão de atendimento: {settings.estimatedMinutes} minutos.</small></form>{!customer&&locationInfo&&<div className="location-info-backdrop" role="dialog" aria-modal="true" aria-label="Localização necessária"><div className="location-info"><h3>Precisamos da sua localização</h3><p>Ela ajuda a pizzaria a confirmar o pedido sem login e a entrega. Ative a localização para este site nas configurações do navegador e tente novamente.</p><p>{locationMessage}</p><button type="button" className="btn primary full" onClick={()=>setLocationInfo(false)}>Entendi</button></div></div>}</div>}</Modal>;
}
