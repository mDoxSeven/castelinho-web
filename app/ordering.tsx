'use client';
import {OrderChat} from './order-chat';
import './pizza-builder.css';
import {useEffect,useRef,useState} from 'react';
import { LuSearch as Search, LuX as X, LuCheck as Check, LuCopy as Copy } from 'react-icons/lu';
export {Modal} from './modal';
export {Checkout} from './customer-checkout';
import { FoodIcon } from './food-icon';
import { FlavorArt } from './flavor-art';
import { normalizeMenuText } from '@/lib/menu-presentation';
import { pizzaBorderPrice,pizzaFlavorPrice,pizzaPricingHint,priceCart,formatMoney as money,orderStage,orderSteps,orderStatusLabel,type Catalog,type CartItem } from '@/lib/domain';
export type SavedOrder={id:string;token:string};
type PizzaBuilderProps={
  catalog:Catalog;
  category:string;
  search:string;
  onSearch:(value:string)=>void;
  onAdd:(item:CartItem)=>boolean;
};

export function PizzaBuilder({catalog,category,search,onSearch,onAdd}:PizzaBuilderProps){
  const [sizeId,setSize]=useState('');
  const [flavorIds,setFlavors]=useState<string[]>([]);
  const [borderId,setBorder]=useState<string|null>(null);
  const flavorsPanel=useRef<HTMLDivElement>(null);
  // Mantenha a montagem quando o cliente alternar entre pizzas e bebidas.
  if(category==='Bebidas')return null;
  const sizes=catalog.sizes.filter(s=>s.active);
  const size=sizes.find(s=>s.id===sizeId);
  const flavors=catalog.flavors.filter(f=>f.active);
  const borders=catalog.borders.filter(b=>b.active&&b.price!==null);
  const term=normalizeMenuText(search);
  const results=flavors.filter(f=>term?normalizeMenuText(f.name+' '+f.description).includes(term):f.category===category);
  const count=flavorIds.length;
  const limitReached=Boolean(size&&count>=size.maxFlavors);
  const item:CartItem={kind:'pizza',sizeId,flavorIds,borderId,quantity:1};
  let price=0,error='';
  if(size&&count>size.maxFlavors){
    error='A pizza '+size.name+' permite até '+size.maxFlavors+(size.maxFlavors===1?' sabor.':' sabores.')+' Desmarque os sabores extras para continuar.';
  }else if(size&&count){
    try{price=priceCart([item],catalog).subtotal;}
    catch(e){error=(e as Error).message;}
  }

  function searchFlavor(value:string){
    // Ao filtrar uma lista longa, mantenha os primeiros resultados abaixo da busca.
    const panel=flavorsPanel.current;
    if(panel&&panel.getBoundingClientRect().top<0)panel.scrollIntoView({block:'start',behavior:'instant'});
    onSearch(value);
  }
  function toggleFlavor(id:string){
    if(flavorIds.includes(id)){
      if(count===1)setBorder(null);
      setFlavors(flavorIds.filter(v=>v!==id));
    }else if(!limitReached)setFlavors([...flavorIds,id]);
  }
  function addPizza(){
    if(!price||!onAdd(item))return;
    setFlavors([]);setBorder(null);onSearch('');
  }
  if(!sizes.length||!flavors.length)return <p className="notice">As pizzas estão indisponíveis no momento.</p>;
  return <div className="pizza-builder">
    <div className="builder-section">
      <h3>1. Escolha o tamanho da pizza</h3>
      <p>Depois, escolha os sabores. Os valores abaixo são os preços base.</p>
      <div className="size-options">{sizes.map(s=>
        <button key={s.id} type="button" aria-pressed={sizeId===s.id} className={sizeId===s.id?'selected':''} onClick={()=>setSize(s.id)}>
          <FoodIcon name="pizza" size={38}/><b>{s.name}</b>
          <small>{s.slices} fatias · {s.maxFlavors===1?'1 sabor':'até '+s.maxFlavors+' sabores'}</small>
          <strong>{money(s.price)}</strong>
        </button>
      )}</div>
    </div>
    {size&&<div className="pizza-flavor-panel" ref={flavorsPanel}>
      <h3>2. Escolha os sabores · {size.name}</h3>
      <p className="pizza-pricing-hint">{pizzaPricingHint(catalog,size.id)}</p>
      <div className="pizza-search-tools">
        <div className="search-field">
          <Search size={18}/>
          <input aria-label="Buscar sabor" placeholder="Buscar sabor" value={search} autoComplete="off" enterKeyHint="search" onChange={e=>searchFlavor(e.target.value)}/>
          {search&&<button type="button" aria-label="Limpar busca" onClick={()=>searchFlavor('')}><X size={18}/></button>}
        </div>
        <span className="pizza-count" role="status">{count} de {size.maxFlavors} {size.maxFlavors===1?'sabor':'sabores'}</span>
      </div>
      {term&&<p className="pizza-search-note">Buscando em pizzas salgadas e doces</p>}
      {results.length>0?<div className="menu-grid pizza-menu-grid">{results.map(f=>{
        const selected=flavorIds.includes(f.id);
        const blocked=limitReached&&!selected;
        return <article key={f.id} className={'menu-card'+(selected?' checked':blocked?' unavailable':'')}>
          <FlavorArt flavor={f}/>
          <div className="menu-card-body">
            <div className="card-topline"><span>{f.category==='Doces'?'PIZZA DOCE':'PIZZA SALGADA'}</span>{f.premiumExtra>0&&<span className="special-label">Especial</span>}</div>
            <h3>{f.name}</h3><p id={'recipe-'+f.id}>{f.description}</p>
            <div className="card-bottom">
              <div id={'price-'+f.id}><small>{size.name} inteira</small><strong>{money(pizzaFlavorPrice(size,f))}</strong></div>
              <button type="button" className="flavor-toggle" aria-label={f.name} aria-describedby={'recipe-'+f.id+' price-'+f.id}
                aria-pressed={selected} disabled={blocked} onClick={()=>toggleFlavor(f.id)}>
                {selected&&<Check size={17} strokeWidth={3}/>}
              </button>
            </div>
          </div>
        </article>;
      })}</div>:<div className="empty-state"><Search size={32}/><h3>Nenhum sabor encontrado</h3><p>Tente outro nome ou pesquise um ingrediente.</p></div>}
      <p className="menu-image-note">Imagens ilustrativas.</p>
      {count>0&&<div className="pizza-review">
        <div className="pizza-selection">
          <div className="builder-selected-flavors" role="group" aria-label="Sabores escolhidos">
            {flavorIds.map(id=>{
              const name=flavors.find(f=>f.id===id)?.name??'Sabor indisponível';
              return <button type="button" key={id} aria-label={'Remover '+name} onClick={()=>toggleFlavor(id)}>
                <span>{count>1?'1/'+count+' ':''}{name}</span><X size={15}/>
              </button>;
            })}
          </div>
          {error?<p className="form-error" role="alert">{error}</p>:limitReached&&<small>Para trocar, desmarque um sabor.</small>}
        </div>
        {borders.length>0&&<select aria-label="Borda" value={borderId??''} onChange={e=>setBorder(e.target.value||null)}>
          <option value="">Sem borda recheada</option>
          {borders.map(b=><option key={b.id} value={b.id}>{b.name} · + {money(pizzaBorderPrice(catalog,b,count))}</option>)}
        </select>}
        <div className="builder-bottom">
          <div aria-live="polite"><small>Total da pizza</small><strong>{price?money(price):'—'}</strong></div>
          <button className="btn primary" type="button" disabled={!price} onClick={addPizza}>Adicionar à sacola</button>
        </div>
      </div>}
    </div>}
  </div>;
}
export function OrderTracking({order,orderToken,onCopy}:{order:any;orderToken?:string;onCopy:()=>void}){
  const steps=orderSteps(order.mode),index=steps.indexOf(orderStage(order.status,order.mode));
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
      :<p>{order.paymentStatus==='paid'?'Pagamento confirmado.':pendingPix?'O pedido é confirmado assim que o Mercado Pago aprovar o Pix.':order.mode==='delivery'?'Pagamento na entrega.':'Pagamento na retirada.'}</p>)}
    {order.status==='cancelled'?<div className="notice error">Pedido cancelado.{order.refundNeeded?' Há um pagamento recebido: fale com a pizzaria sobre a devolução.':''}</div>:<ol className="order-steps">{steps.map((step,i)=><li key={step} className={i<=index?'done':''}><span>{i<=index?<Check size={14}/>:<i/>}</span>{orderStatusLabel(step,order.mode)}</li>)}</ol>}
    {pendingPix&&!expired&&order.pix&&<div className="pix-box"><h4>Pague com Pix</h4>{order.pix.image&&<img src={'data:image/png;base64,'+order.pix.image} alt="QR Code Pix do seu pedido"/>}<p>Abra o aplicativo do seu banco e confira o destinatário e o total de {money(order.total)}.</p><button className="btn secondary full" onClick={async()=>{if(expiresAt<=Date.now()){setExpiredAt(expiresAt);return;}try{await navigator.clipboard.writeText(order.pix.code);onCopy();}catch{}}}><Copy size={17}/>Copiar código Pix</button><label>Código Pix<input readOnly value={order.pix.code} onFocus={e=>e.currentTarget.select()}/></label>{order.pix.expiresAt&&<small>Válido até {new Date(order.pix.expiresAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'})}.</small>}</div>}<div className="order-items">{order.items.map((item:any,i:number)=><div key={i}><div><b>{item.quantity}× {item.name}</b><small>{item.details}</small></div><strong>{money(item.total)}</strong></div>)}</div><div className="total-row"><span>Total do pedido</span><strong>{money(order.total)}</strong></div><small>Confira as atualizações deste pedido por aqui.</small><OrderChat key={order.id} orderId={order.id} orderToken={orderToken}/></div>;
}
