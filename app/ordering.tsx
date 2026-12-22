'use client';
import {OrderChat} from './order-chat';
import './pizza-builder.css';
import {useEffect,useState} from 'react';
import { LuSearch as Search, LuX as X, LuPlus as Plus, LuCheck as Check, LuCopy as Copy, LuLoaderCircle as LoaderCircle } from 'react-icons/lu';
import {Modal} from './modal';
export {Modal} from './modal';
export {Checkout} from './customer-checkout';
import { FoodIcon } from './food-icon';
import { FlavorArt } from './flavor-art';
import { normalizeMenuText } from '@/lib/menu-presentation';
import { priceCart,formatMoney as money,orderStatusLabel,type Catalog,type CartItem } from '@/lib/domain';
export type SavedOrder={id:string;token:string};
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(b=>b.toString(16).padStart(2,'0')).join('');
export function PizzaBuilder({catalog,initialFlavor,initialSize,onClose,onAdd}:{catalog:Catalog;initialFlavor:string;initialSize?:string;onClose:()=>void;onAdd:(i:CartItem)=>void}){
  const sizes=catalog.sizes.filter(s=>s.active);const [sizeId,setSizeId]=useState(sizes.find(s=>s.id===initialSize)?.id??sizes[0]?.id??''),[flavorIds,setFlavors]=useState([initialFlavor]),[borderId,setBorder]=useState<string|null>(null),[query,setQuery]=useState(''),[error,setError]=useState('');
  const size=sizes.find(s=>s.id===sizeId),limitReached=flavorIds.length>=(size?.maxFlavors??0),item:CartItem={kind:'pizza',sizeId,flavorIds,borderId,quantity:1};let price=0;try{price=priceCart([item],catalog).subtotal;}catch{}
  const term=normalizeMenuText(query);
  const activeFlavors=catalog.flavors.filter(f=>f.active);
  const results=activeFlavors.filter(f=>normalizeMenuText(f.name+' '+f.description).includes(term));
  function removeFlavor(id:string){
    setFlavors(old=>old.filter(value=>value!==id));
    setError('');
  }
  return <Modal title="Monte sua pizza" onClose={onClose}><div className="builder-section"><h3>Qual tamanho?</h3><div className="size-options">{sizes.map(s=><button key={s.id} className={sizeId===s.id?'selected':''} onClick={()=>{setSizeId(s.id);setFlavors(old=>old.slice(0,s.maxFlavors));setError('');}}><FoodIcon name="pizza" size={38}/><b>{s.name}</b><small>{s.slices} fatias · {s.maxFlavors} sabores</small><strong>{money(s.price)}</strong></button>)}</div></div><div className="builder-section"><div className="inline-heading"><h3>Escolha os sabores</h3><span>{flavorIds.length}/{size?.maxFlavors??0}</span></div><p>Ao misturar sabores, você paga o preço inteiro do sabor mais caro.</p>{limitReached&&<p className="flavor-limit-hint" role="status">Limite de sabores atingido. Desmarque um sabor escolhido para trocar.</p>}
    {flavorIds.length>0&&<div className="builder-selected-flavors" role="group" aria-label="Sabores escolhidos">
      {activeFlavors.filter(f=>flavorIds.includes(f.id)).map(f=>
        <button key={f.id} type="button" aria-label={'Remover '+f.name} onClick={()=>removeFlavor(f.id)}>{f.name}<X size={16}/></button>
      )}
    </div>}
    <label className="search-field"><Search size={17}/><input aria-label="Buscar sabor" placeholder="Buscar sabor" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {!results.length&&<p role="status">Nenhum sabor encontrado. <button type="button" className="text-button" onClick={()=>setQuery('')}>Limpar busca</button></p>}
    <div className="flavor-options">{results.map(f=><label key={f.id} className={flavorIds.includes(f.id)?'checked':limitReached?'unavailable':''} aria-disabled={limitReached&&!flavorIds.includes(f.id)}><input type="checkbox" disabled={limitReached&&!flavorIds.includes(f.id)} checked={flavorIds.includes(f.id)} onChange={e=>{if(e.target.checked){if(flavorIds.length>=(size?.maxFlavors??0)){setError('Esse tamanho permite até '+size?.maxFlavors+' sabores. Desmarque um para trocar.');return;}setFlavors(old=>[...old,f.id]);setError('');}else removeFlavor(f.id);}}/><FlavorArt flavor={f} compact/><div><b>{f.name}</b>{flavorIds.includes(f.id)&&<span className="flavor-selected"><Check size={14}/> Escolhido</span>}<small>{f.description}</small>{size&&<span className="special-text">{money(size.price+f.premiumExtra)} · {size.name}</span>}</div></label>)}</div></div><div className="builder-section"><h3>Uma borda para completar?</h3><select aria-label="Borda" value={borderId??''} onChange={e=>setBorder(e.target.value||null)}><option value="">Sem borda recheada</option>{catalog.borders.filter(b=>b.active&&b.price!==null).map(b=><option key={b.id} value={b.id}>{b.name} · + {money(b.price!)}</option>)}</select></div>{error&&<p className="form-error" role="alert">{error}</p>}<div className="builder-bottom"><div><small>Total da pizza</small><strong>{money(price)}</strong></div><button className="btn primary" disabled={!price} onClick={()=>onAdd(item)}><Plus size={18}/>Adicionar à sacola</button></div></Modal>;
}
export function OrderTracking({order,orderToken,onCopy}:{order:any;orderToken?:string;onCopy:()=>void}){
  const steps=['received','confirmed','preparing','ready',order.mode==='delivery'?'out_for_delivery':'completed',...(order.mode==='delivery'?['completed']:[])],index=steps.indexOf(order.status);
  const pendingPix=order.status==='awaiting_payment'&&order.paymentMethod==='pix'&&order.paymentStatus==='pending';
  const expiresAt=Date.parse(order.pix?.expiresAt);
  const [expiredAt,setExpiredAt]=useState<number|null>(null);
  useEffect(()=>{
    if(!pendingPix||!Number.isFinite(expiresAt))return;
    const timeout=setTimeout(()=>setExpiredAt(expiresAt),Math.max(0,expiresAt-Date.now()));
    return ()=>clearTimeout(timeout);
  },[pendingPix,expiresAt]);
  const expired=pendingPix&&(order.pixExpired||expiredAt===expiresAt||expiresAt<=Date.now());
  return <div className="order-tracking"><span className="eyebrow">PEDIDO #{String(order.number).padStart(4,'0')}</span><h3>{orderStatusLabel(order.status,order.mode)}</h3>
    {order.status!=='cancelled'&&(expired
      ?<div role="status" className="notice error">O código Pix venceu. Se já pagou, aguarde a confirmação. Caso contrário, fale com a pizzaria pelo chat antes de fazer outro pedido.</div>
      :<p>{order.paymentStatus==='paid'?'Pagamento confirmado.':pendingPix?'O pedido é confirmado assim que o Mercado Pago aprovar o Pix.':'Aguarde a pizzaria confirmar o atendimento.'}</p>)}
    {order.status==='cancelled'?<div className="notice error">Pedido cancelado.{order.refundNeeded?' Há um pagamento recebido: fale com a pizzaria sobre a devolução.':''}</div>:<ol className="order-steps">{steps.map((step,i)=><li key={step} className={i<=index?'done':''}><span>{i<=index?<Check size={14}/>:<i/>}</span>{orderStatusLabel(step,order.mode)}</li>)}</ol>}
    {pendingPix&&!expired&&order.pix&&<div className="pix-box"><h4>Pague com Pix</h4>{order.pix.image&&<img src={'data:image/png;base64,'+order.pix.image} alt="QR Code Pix do seu pedido"/>}<p>Abra o aplicativo do seu banco e confira o destinatário e o total de {money(order.total)}.</p><button className="btn secondary full" onClick={async()=>{if(expiresAt<=Date.now()){setExpiredAt(expiresAt);return;}try{await navigator.clipboard.writeText(order.pix.code);onCopy();}catch{}}}><Copy size={17}/>Copiar código Pix</button><label>Código Pix<input readOnly value={order.pix.code} onFocus={e=>e.currentTarget.select()}/></label>{order.pix.expiresAt&&<small>Válido até {new Date(order.pix.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'})}.</small>}</div>}<div className="order-items">{order.items.map((item:any,i:number)=><div key={i}><div><b>{item.quantity}× {item.name}</b><small>{item.details}</small></div><strong>{money(item.total)}</strong></div>)}</div><div className="total-row"><span>Total do pedido</span><strong>{money(order.total)}</strong></div><small>Confira as atualizações deste pedido por aqui.</small><OrderChat key={order.id} orderId={order.id} orderToken={orderToken}/></div>;
}
