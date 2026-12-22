'use client';
import { useEffect,useState } from 'react';
import { LuPlus as Plus, LuMinus as Minus, LuSearch as Search, LuPhone as Phone, LuMessageCircle, LuLoaderCircle as LoaderCircle } from 'react-icons/lu';
import { useStore,api } from '@/lib/client';
import {useCustomerChatUnread} from '@/lib/chat-client';
import {LuUser,LuReceipt} from 'react-icons/lu';
import { FoodIcon,DrinkIcon } from './food-icon';
import { FlavorArt } from './flavor-art';
import { BeverageCard } from './beverage-card';
import {WelcomeOffer} from './welcome-offer';
import { PromotionBanner } from './promotion-banner';
import { beverageGroups,beverageEntries,normalizeMenuText } from '@/lib/menu-presentation';
import { cartItemSchema,type Catalog,promoDrinks,promoChoice,type PromoChoice,priceCart,formatMoney as money,type CartItem } from '@/lib/domain';
import {ForgetGuestDetails} from './guest-details';
import { Modal,PizzaBuilder,Checkout,OrderTracking,type SavedOrder } from './ordering';

function quoteCart(items:CartItem[],catalog:Catalog,drink:PromoChoice='sem'){
  try{return {priced:priceCart(items,catalog,drink),problem:''};}
  catch(error){return {priced:null,problem:(error as Error).message};}
}

export default function Storefront(){
  const {store,error,reload}=useStore();
  const chatUnread=useCustomerChatUnread(Boolean(store?.customer));
  const [choice,setChoice]=useState<PromoChoice>('sem');
  const [pizzaSize,setPizzaSize]=useState('');
  const [drinkGroup,setDrinkGroup]=useState('Todas');
  const [category,setCategory]=useState('Salgadas'),[search,setSearch]=useState(''),[cart,setCart]=useState<CartItem[]>([]),[bag,setBag]=useState(false),[builder,setBuilder]=useState<string|null>(null),[checkout,setCheckout]=useState(false),[order,setOrder]=useState<any>(null),[saved,setSaved]=useState<SavedOrder|null>(null),[tracking,setTracking]=useState(false),[toast,setToast]=useState(''),[hydrated,setHydrated]=useState(false);
  const [cartWarning,setCartWarning]=useState('');
  useEffect(()=>{
    try{
      const rows:unknown=JSON.parse(localStorage.getItem('castelinho-cart')??'[]');
      if(Array.isArray(rows)){
        const valid=rows.flatMap(row=>{
          const result=cartItemSchema.safeParse(row);
          return result.success?[result.data]:[];
        });
        setCart(valid);
        if(valid.length!==rows.length)setCartWarning('Alguns itens salvos não puderam ser recuperados. Confira a sacola.');
      }else setCartWarning('Não foi possível recuperar a sacola salva.');
    }catch{setCartWarning('Não foi possível recuperar a sacola salva.');}
    try{
      const savedChoice=promoChoice.safeParse(localStorage.getItem('castelinho-brinde-optin'));
      if(savedChoice.success)setChoice(savedChoice.data);
      const o=JSON.parse(localStorage.getItem('castelinho-order')??'null');
      if(o?.id&&o?.token)setSaved(o);
    }catch{}
    setHydrated(true);
  },[]);
  useEffect(()=>{if(hydrated)try{localStorage.setItem('castelinho-cart',JSON.stringify(cart));}catch{}},[cart,hydrated]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3500);return()=>clearTimeout(t);},[toast]);
  const refreshPix=order?.id===saved?.id&&order?.status==='awaiting_payment'&&order?.paymentMethod==='pix'&&order?.paymentStatus==='pending';
  useEffect(()=>{
    if(!saved)return;
    let active=true,loading=false;
    const path='orders/'+saved.id,headers={'x-order-token':saved.token};
    const refresh=async()=>{
      if(loading)return;
      loading=true;
      try{
        const current=refreshPix
          ?await api(path+'/refresh-payment',{method:'POST',body:'{}',headers}).catch(()=>api(path,{headers}))
          :await api(path,{headers});
        if(active)setOrder(current);
      }catch{}finally{loading=false;}
    };
    void refresh();
    const interval=setInterval(refresh,refreshPix?20000:15000);
    return()=>{active=false;clearInterval(interval);};
  },[saved,refreshPix]);
  const hasPizza=cart.some(i=>i.kind==='pizza');
  const options=store&&hasPizza?promoDrinks(store.catalog):{guarana:undefined,coca:undefined};
  const drink:PromoChoice=choice!=='sem'&&options[choice]?choice:'sem';
  useEffect(()=>{
    if(!hydrated)return;
    if(!hasPizza)setChoice('sem');
    try{localStorage.setItem('castelinho-brinde-optin',hasPizza?choice:'sem');}catch{}
  },[choice,hasPizza,hydrated]);
  const {priced,problem}=store&&cart.length?quoteCart(cart,store.catalog,drink):{priced:null,problem:''};
  const count=cart.reduce((n,item)=>n+item.quantity,0);
  const canResumeCheckout=Boolean(priced&&store?.open&&!cartWarning);
  useEffect(()=>{
    if(!hydrated||!store||!cart.length)return;
    const query=new URLSearchParams(window.location.search);
    if(query.get('checkout')==='1'){
      if(canResumeCheckout)setCheckout(true);
      else setBag(true);
      query.delete('checkout');
      window.history.replaceState(null,'',window.location.pathname+(query.size?'?'+query.toString():''));
    }
  },[hydrated,store,cart.length,canResumeCheckout]);
  function closeBag(){setBag(false);setCartWarning('');}
  function increase(next:CartItem[]){
    if(!store)return false;
    const result=quoteCart(next,store.catalog,drink);
    if(!result.priced){
      setToast('');
      setCartWarning('Não foi possível adicionar. '+result.problem);
      setBag(true);
      return false;
    }
    setCart(next);
    return true;
  }
  function add(item:CartItem){
    if(increase([...cart,item]))setToast('Adicionado à sacola');
    setBuilder(null);
  }
  function decrease(index:number,removeAll=false){
    setCartWarning('');
    setCart(rows=>rows.flatMap((row,i)=>i!==index?[row]:removeAll||row.quantity===1?[]:[{...row,quantity:row.quantity-1}]));
  }
  if(!store)return <main className="loading-page"><img src="/logo.png" alt="Pizzaria Castelinho"/><h1>Sua próxima pizza começa aqui.</h1>{error?<><p role="alert">{error}</p><button className="btn primary" onClick={reload}>Tentar novamente</button></>:<LoaderCircle className="spin" size={28}/>}</main>;
  const {settings,catalog}=store,categories=['Salgadas','Doces','Bebidas'];
  const phoneDigits=settings.phone.replace(/\D/g,'');
  const whatsappNumber=/^\d{10,11}$/.test(phoneDigits)?'55'+phoneDigits:/^55\d{10,11}$/.test(phoneDigits)?phoneDigits:null;
  const normalize=normalizeMenuText;
  const groups=beverageGroups(catalog.products);
  const allBeverages=beverageEntries(catalog.products);
  const selectedDrinkGroup=groups.includes(drinkGroup)?drinkGroup:'Todas';
  const flavors=catalog.flavors.filter(f=>f.active&&f.category===category&&normalize(f.name+' '+f.description).includes(normalize(search)));
  const beverages=category==='Bebidas'?allBeverages.filter(entry=>(selectedDrinkGroup==='Todas'||entry.category===selectedDrinkGroup)&&normalize(entry.name+' '+entry.category+' '+(entry.kind==='juice'?entry.variants.map(v=>v.product.name).join(' '):'')).includes(normalize(search))):[];
  const sizes=catalog.sizes.filter(s=>s.active),selectedSize=sizes.find(s=>s.id===pizzaSize),minimum=selectedSize?.price??0;
  return <>
    {hydrated&&!bag&&!checkout&&!builder&&!tracking&&<WelcomeOffer enabled={catalog.welcomeOfferEnabled!==false&&Boolean(promoDrinks(catalog).guarana)}/>}
    <header className="site-header"><a href="/" className="brand" aria-label="Castelinho, início"><img src="/logo.png" alt="Castelinho Pizzaria"/></a><nav aria-label="Principal"><a href="#cardapio">Cardápio</a><a href="#como-pedir">Como pedir</a><a href="#contato">A pizzaria</a></nav><div className="header-actions"><a className="customer-entry" href={chatUnread.unread?'/conta?aba=pedidos':'/conta'} aria-label={store.customer?"Minha conta":"Entrar ou criar conta"}><LuUser size={20}/><span>{store.customer?"Minha conta":"Entrar"}</span>{chatUnread.unread>0&&<b className="chat-badge" aria-label={chatUnread.unread+" mensagens não lidas"}>{chatUnread.unread>99?"99+":chatUnread.unread}</b>}</a>{saved&&<button className="text-button tracking-button" aria-label="Acompanhar último pedido" onClick={()=>setTracking(true)}><LuReceipt size={19}/><span>Meu pedido</span></button>}<button className="btn primary bag-button" aria-label={'Abrir sacola, '+count+' itens'} onClick={()=>setBag(true)}><FoodIcon name="bag" size={25}/><span>Sacola</span><b>{count}</b></button></div></header>
    <main>{store.promotion?.active&&<PromotionBanner promotion={store.promotion}/>}<section className="hero"><div className="hero-photo" role="img" aria-label="Pizza com queijo, tomate e manjericão"/><div className="hero-shade"/><div className="hero-content"><div className="hero-kicker"><FoodIcon name="fire" size={30}/><span>Hoje combina com pizza.</span></div><h1><span>Bateu a fome?</span>Vai de<br/><em>Castelinho.</em></h1><p>Pequena, média ou grande.<br/>Misture os sabores, escolha a borda e bora pedir.</p><a href="#cardapio" className="btn primary hero-cta"><FoodIcon name="pizza" size={31}/>Montar minha pizza</a><div className="hero-detail"><span><FoodIcon name="pizza" size={26}/>{catalog.flavors.filter(f=>f.active).length} sabores</span><span><FoodIcon name="bag" size={26}/>Pedido pelo site</span></div></div><div className="hero-stamp"><FoodIcon name="pizza" size={45}/><strong>Bora<br/>de pizza!</strong><small>do seu jeito</small></div><span className="image-credit">Imagem ilustrativa</span></section>
    <div className="store-strip"><div><span className={'store-state '+(store.open?'open':'')}><i/>{store.open?'Recebendo pedidos':'Pedidos on-line fechados'}</span>{store.open&&<span><FoodIcon name="clock" size={24}/>Previsão: {settings.estimatedMinutes} min</span>}</div><a href="#contato"><FoodIcon name="pin" size={25}/>{settings.address?'Entrega e retirada':'Conheça a Castelinho'}</a></div>
    <section className="menu-section section-shell" id="cardapio"><div className="section-heading"><div><span className="eyebrow">CARDÁPIO CASTELINHO</span><h2>Escolhe a sua.</h2></div><p>A clássica, a caprichada ou<br/>uma doce pra fechar?</p></div><div className="menu-tools"><div className="category-tabs" role="tablist" aria-label="Categorias">{categories.map(c=><button key={c} role="tab" aria-selected={category===c} className={category===c?'active':''} onClick={()=>{setCategory(c);setSearch('');setDrinkGroup('Todas');}}><FoodIcon name={c==='Salgadas'?'pizza':c==='Doces'?'cake':'drink'} size={28}/><span>{c==='Salgadas'?'Pizzas salgadas':c==='Doces'?'Pizzas doces':c}</span></button>)}</div><label className="search-field"><Search size={18}/><input aria-label="Buscar no cardápio" value={search} onChange={e=>setSearch(e.target.value)} placeholder={category==='Bebidas'?'Qual bebida você procura?':'Qual sabor você procura?'}/></label></div>
    {category!=='Bebidas'&&<div className="builder-section"><h3>1. Escolha o tamanho da pizza</h3><p>Depois, escolha os sabores. Os valores abaixo são os preços base.</p><div className="size-options">{sizes.map(s=><button key={s.id} aria-pressed={pizzaSize===s.id} className={pizzaSize===s.id?'selected':''} onClick={()=>setPizzaSize(s.id)}><FoodIcon name="pizza" size={38}/><b>{s.name}</b><small>{s.slices} fatias · até {s.maxFlavors} sabores</small><strong>{money(s.price)}</strong></button>)}</div>{selectedSize&&<h3 style={{marginTop:24}}>2. Escolha os sabores · {selectedSize.name}</h3>}</div>}
    {category==='Bebidas'&&<div className="beverage-filter" role="group" aria-label="Tipos de bebidas">{['Todas',...groups].map(group=><button key={group} aria-pressed={selectedDrinkGroup===group} className={selectedDrinkGroup===group?'active':''} onClick={()=>setDrinkGroup(group)}>{group}<span>{allBeverages.filter(entry=>group==='Todas'||entry.category===group).length}</span></button>)}</div>}
    {category!=='Bebidas'&&selectedSize&&<div className="menu-grid pizza-menu-grid">{flavors.map(f=><article className="menu-card" key={f.id}><FlavorArt flavor={f}/><div className="menu-card-body"><div className="card-topline"><span>{f.category==='Doces'?'PIZZA DOCE':'PIZZA SALGADA'}</span>{f.premiumExtra>0&&<span className="special-label">Especial</span>}</div><h3>{f.name}</h3><p>{f.description}</p><div className="card-bottom"><div><small>{selectedSize?.name}</small><strong>{money(minimum+f.premiumExtra)}</strong></div><button className="add-button" aria-label={'Montar pizza '+f.name} onClick={()=>setBuilder(f.id)}><Plus size={22}/></button></div></div></article>)}</div>}
    {category!=='Bebidas'&&<p className="menu-image-note">Imagens ilustrativas.</p>}
    {category==='Bebidas'&&<div className="beverage-sections">{groups.map(group=>{const items=beverages.filter(entry=>entry.category===group);if(!items.length)return null;return <section className="beverage-section" key={group} aria-label={group}><div className="beverage-heading"><div className="beverage-heading-icon"><DrinkIcon name={items[0].name} category={items[0].category} size={26}/></div><div><h3>{group}</h3><p>{items.length} {items.length===1?'opção para acompanhar':'opções para acompanhar'}</p></div></div><div className="menu-grid beverage-grid">{items.map(entry=><BeverageCard key={entry.key} entry={entry} onAdd={productId=>add({kind:'product',productId,quantity:1})}/>)}</div></section>})}</div>}
    {!flavors.length&&!beverages.length&&<div className="empty-state"><Search size={32}/><h3>Nenhum item encontrado</h3><p>Tente outro nome ou explore uma categoria.</p><button className="btn secondary" onClick={()=>{setSearch('');setDrinkGroup('Todas');}}>Limpar busca</button></div>}</section>
    <section className="how-section" id="como-pedir"><div className="section-shell"><span className="eyebrow">PEDIR É RAPIDINHO</span><h2>Bora fazer seu pedido?</h2><div className="how-grid"><div><span className="how-icon"><FoodIcon name="pizza" size={44}/></span><h3>Monte do seu jeito</h3><p>Escolha o tamanho, combine seus sabores e acrescente uma borda.</p></div><div><span className="how-icon"><FoodIcon name="delivery" size={44}/></span><h3>Escolha como receber</h3><p>Confira os bairros atendidos ou combine a retirada na pizzaria.</p></div><div><span className="how-icon"><FoodIcon name="check" size={42}/></span><h3>Acompanhe por aqui</h3><p>Veja a confirmação e cada etapa do preparo na tela do seu pedido.</p></div></div></div></section>
    <section className="contact-section section-shell" id="contato"><div><span className="eyebrow">BEM-VINDO À CASTELINHO</span><h2>Pizza pra juntar<br/>a galera.</h2><p>Do jantar em família ao encontro com os amigos.<br/>Escolha os sabores e deixe a pizza com a Castelinho.</p></div><div className="contact-details"><h3>Vamos de pizza?</h3>{settings.address?<p><FoodIcon name="pin" size={25}/>{settings.address}</p>:<p>Os dados de atendimento serão divulgados em breve.</p>}{phoneDigits&&<a href={'tel:'+(whatsappNumber?'+'+whatsappNumber:phoneDigits)}><Phone/>{settings.phone}</a>}{whatsappNumber&&<a href={'https://wa.me/'+whatsappNumber}><LuMessageCircle/>WhatsApp</a>}{settings.hours.length>0&&<div className="hours-list"><FoodIcon name="clock" size={25}/><div>{settings.hours.map((h,i)=><p key={i}>{['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'][h.day]} · {h.open} às {h.close}</p>)}</div></div>}<a href="#cardapio" className="btn primary">Ver cardápio</a></div></section></main>
    <footer className="site-footer"><div><b>Castelinho Pizzaria</b><span>Pizza, conversa boa e mais um pedaço.</span></div><div><a href="/privacidade">Privacidade</a><a href="/equipe">Área da equipe</a></div><small>© {new Date().getFullYear()} Castelinho</small></footer>
    {toast&&!bag&&!checkout&&<div className="toast" role="status"><FoodIcon name="check" size={24}/>{toast}</div>}{builder&&<PizzaBuilder catalog={catalog} initialFlavor={builder} initialSize={selectedSize?.id} onClose={()=>setBuilder(null)} onAdd={add}/>}
    {bag&&<Modal title={'Sua sacola · '+count+(count===1?' item':' itens')} onClose={closeBag}><div className="cart-content">
      {(problem||cartWarning)&&<p role="alert" className="notice error">{problem||cartWarning}</p>}
      {!cart.length?<div className="empty-state"><FoodIcon name="bag" size={64}/><h3>Ainda cabe uma pizza aqui.</h3><p>Escolha seu sabor favorito para começar.</p><button className="btn primary" onClick={closeBag}>Explorar cardápio</button></div>:cart.map((row,i)=>{
        const item=priced?priced.items[i]:quoteCart([row],catalog).priced?.items[0];
        if(!item)return <div className="cart-row" key={i}>
          <h3>{row.quantity} × {row.kind==='pizza'?'Pizza indisponível':'Bebida indisponível'}</h3>
          <button className="text-button" aria-label={'Remover item indisponível '+(i+1)} onClick={()=>decrease(i,true)}>Remover</button>
        </div>;
        return <div className="cart-row" key={i}>
          <div><h3>{item.name}</h3><p>{item.details}</p><strong>{money(item.total)}</strong></div>
          <div className="quantity-control">
            <button aria-label={'Diminuir '+item.name} onClick={()=>decrease(i)}><Minus size={15}/></button>
            <span>{item.quantity}</span>
            <button aria-label={'Aumentar '+item.name} disabled={!priced||row.quantity>=20} onClick={()=>increase(cart.map((c,j)=>j===i?{...c,quantity:c.quantity+1}:c))}><Plus size={15}/></button>
          </div>
        </div>;
      })}
      {!store.customer&&<ForgetGuestDetails/>}</div>{cart.length>0&&priced&&<div className="bag-footer">{(options.guarana||options.coca)&&<div className="drink-offer">
      <label><input type="checkbox" checked={drink!=='sem'} onChange={e=>setChoice(e.target.checked?(options.guarana?'guarana':'coca'):'sem')}/>
        {options.guarana?(drink==='coca'?'Refrigerante da promoção':'Quero Guaraná 1 L grátis'):'Quero Coca-Cola 1 L (+ R$ 3,00)'}</label>
      {drink!=='sem'&&options.guarana&&options.coca&&<label><input type="checkbox" checked={drink==='coca'} onChange={e=>setChoice(e.target.checked?'coca':'guarana')}/>Trocar por Coca-Cola 1 L (+ R$ 3,00)</label>}
    </div>}<div className="total-row"><span>Subtotal</span><strong>{money(priced.subtotal)}</strong></div><p>A taxa de entrega aparece ao escolher o bairro.</p>{!store.open&&<div className="notice">Os pedidos on-line estão fechados no momento. Você pode continuar montando sua sacola.</div>}<button className="btn primary full" disabled={!store.open} onClick={()=>{closeBag();setCheckout(true);}}>Continuar pedido</button></div>}</Modal>}
    {checkout&&priced&&<Checkout store={store} promoDrink={drink} cart={cart} subtotal={priced.subtotal} onClose={()=>setCheckout(false)} onSuccess={(result,credentials)=>{setOrder(result);setSaved(credentials);try{localStorage.setItem('castelinho-order',JSON.stringify(credentials));}catch{}setCart([]);setCheckout(false);setTracking(true);}}/>}
    {tracking&&<Modal title="Acompanhe seu pedido" onClose={()=>setTracking(false)}>{!store.customer&&<ForgetGuestDetails/>}{order?<OrderTracking order={order} orderToken={saved?.id===order.id?saved?.token:undefined} onCopy={()=>setToast('Código Pix copiado')}/>:<div className="empty-state"><LoaderCircle className="spin"/><p>Buscando seu pedido…</p></div>}</Modal>}
  </>;
}
