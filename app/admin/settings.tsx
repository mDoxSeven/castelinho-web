'use client';
import { useEffect,useState,type FormEvent } from 'react';
import { LuPlus as Plus, LuSave as Save, LuSearch as Search, LuTrash2 as Trash2, LuCheck as Check, LuShieldCheck as ShieldCheck, LuCreditCard as CreditCard, LuMonitor as Monitor, LuExternalLink as ExternalLink, LuMapPin as MapPin } from 'react-icons/lu';
import { api } from '@/lib/client';
import { catalogSchema,settingsSchema,formatMoney as money,pizzaPricingHint,priceCart,type Catalog,type Settings } from '@/lib/domain';
import './pizza-pricing.css';

const clone=<T,>(value:T):T=>structuredClone(value);
function Message({error,success}:{error:string;success?:boolean}){return error?<p className="form-error" role="alert">{error}</p>:success?<p className="saved-message" role="status"><Check size={17}/>Alterações salvas</p>:null;}
function PriceInput({value,onChange,nullable=false}:{value:number|null;onChange:(n:number|null)=>void;nullable?:boolean}){return <div className="price-input"><span>R$</span><input aria-label="Preço em reais" type="number" min="0" max="10000" step="0.01" placeholder={nullable?'Não definido':'0,00'} value={value===null?'':value/100} onChange={e=>onChange(e.target.value===''&&nullable?null:Math.round(Number(e.target.value)*100))}/></div>;}

function PizzaPriceAdjustment({sizes,onApply}:{sizes:Catalog['sizes'];onApply:(sizes:Catalog['sizes'])=>void}){
  const [type,setType]=useState<'percent'|'fixed'>('percent');
  const [direction,setDirection]=useState('increase');
  const [sizeId,setSizeId]=useState('');
  const [value,setValue]=useState('');
  const input=value.trim();
  const units=/^\d{1,5}(?:[.,]\d{1,2})?$/.test(input)?Math.round(Number(input.replace(',','.'))*100):0;
  const delta=direction==='increase'?units:-units;
  const preview=sizes.filter(size=>!sizeId||size.id===sizeId).map(size=>{
    const price=type==='fixed'?size.price+delta:Math.round(size.price*(10000+delta)/10000);
    return {...size,previousPrice:size.price,price};
  });
  const invalid=preview.some(size=>size.price<1||size.price>1000000);
  const changed=preview.some(size=>size.price!==size.previousPrice);

  function apply(){
    if(!units||invalid||!changed)return;
    const prices=new Map(preview.map(size=>[size.id,size.price]));
    onApply(sizes.map(size=>({...size,price:prices.get(size.id)??size.price})));
    setValue('');
  }

  return <details className="editor-notice">
    <summary>Ajustar preços das pizzas</summary>
    <div className="form-panel-content">
      <div className="form-grid">
        <label>Tamanhos<select value={sizeId} onChange={event=>setSizeId(event.target.value)}>
          <option value="">Todos os tamanhos</option>
          {sizes.map(size=><option key={size.id} value={size.id}>{size.name}{size.active?'':' (pausado)'}</option>)}
        </select></label>
        <label>Ação<select value={direction} onChange={event=>setDirection(event.target.value)}>
          <option value="increase">Aumentar</option><option value="decrease">Reduzir</option>
        </select></label>
        <label>Tipo de ajuste<select value={type} onChange={event=>setType(event.target.value==='fixed'?'fixed':'percent')}>
          <option value="percent">Porcentagem (%)</option><option value="fixed">Valor fixo (R$)</option>
        </select></label>
        <label>{type==='percent'?'Porcentagem (%)':'Valor em reais (R$)'}<input value={value} onChange={event=>setValue(event.target.value)} inputMode="decimal" maxLength={8} placeholder="0,00"/></label>
      </div>
      {units>0&&<ul aria-label="Prévia do ajuste">{preview.map(size=><li key={size.id}>{size.name} · {money(size.previousPrice)} → <strong>{money(size.price)}</strong></li>)}</ul>}
      {input&&!units&&<p className="form-error" role="alert">Informe um valor maior que zero, com até duas casas decimais.</p>}
      {units>0&&invalid&&<p className="form-error" role="alert">Cada preço base precisa ficar entre R$ 0,01 e R$ 10.000,00.</p>}
      {units>0&&!invalid&&!changed&&<p>O ajuste é menor que um centavo nos tamanhos escolhidos.</p>}
      <p>O ajuste vale para o preço base. Para publicar, clique em Salvar cardápio.</p>
      <div><button type="button" className="btn secondary" disabled={!units||invalid||!changed} onClick={apply}>Aplicar ao rascunho</button></div>
    </div>
  </details>;
}

type PricingRules=Pick<Catalog,'pizzaPricing'|'borderPricing'>;
function PizzaPricing({catalog,onChange}:{catalog:Catalog;onChange:(rules:Partial<PricingRules>)=>void}){
  const size=catalog.sizes.find(s=>s.active&&s.maxFlavors>=2);
  const flavors=catalog.flavors.filter(f=>f.active).sort((a,b)=>a.premiumExtra-b.premiumExtra);
  const sample=size&&flavors.length>=2?priceCart([{
    kind:'pizza',sizeId:size.id,flavorIds:[flavors[0].id,flavors[flavors.length-1].id],borderId:null,quantity:1,
  }],catalog).items[0]:null;
  return <section className="panel pizza-pricing" aria-label="Preços das pizzas">
    <p>Sabores especiais · inteira / por sabor na mista<br/>Pequena R$ 15 / R$ 10 · Média R$ 20 / R$ 15 · Grande R$ 30 / R$ 20</p>
    <p>Para marcar um sabor como especial, informe um acréscimo acima de zero. O valor informado só se aplica a tamanhos personalizados.</p>
    <div className="form-grid">
      <label>Regra para tamanhos personalizados
        <select name="pizzaPricing" value={catalog.pizzaPricing??'proporcional'} onChange={e=>onChange({pizzaPricing:e.target.value as Catalog['pizzaPricing']})}>
          <option value="proporcional">Proporcional</option>
          <option value="maior_valor">Maior valor</option>
          <option value="media_aritmetica">Média aritmética</option>
        </select>
        <small>{pizzaPricingHint(catalog)}</small>
      </label>
      <label>Cobrança da borda
        <select name="borderPricing" value={catalog.borderPricing??'por_pizza'} onChange={e=>onChange({borderPricing:e.target.value as Catalog['borderPricing']})}>
          <option value="por_pizza">Por pizza</option>
          <option value="por_sabor">Por sabor</option>
        </select>
        <small>{catalog.borderPricing==='por_sabor'?'A borda é cobrada uma vez por sabor. Com dois sabores, custa o dobro.':'O valor da borda é o mesmo para qualquer quantidade de sabores.'}</small>
      </label>
    </div>
    {sample&&<output>
      <span>Exemplo · {size?.name} sem borda<br/><b>{sample.flavors?.map(f=>'½ '+f.name).join(' + ')}</b></span>
      <strong>{money(sample.unitPrice)}</strong>
    </output>}
  </section>;
}

export function CatalogEditor({catalog,onSave}:{catalog:Catalog;onSave:()=>Promise<void>}){
  const [draft,setDraft]=useState(clone(catalog)),[tab,setTab]=useState('flavors'),[search,setSearch]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[success,setSuccess]=useState(false);
  useEffect(()=>{setDraft(clone(catalog));},[catalog]);
  const dirty=JSON.stringify(catalog)!==JSON.stringify(draft);
  async function save(){setBusy(true);setError('');setSuccess(false);try{catalogSchema.parse(draft);await api('admin/catalog',{method:'PUT',body:JSON.stringify(draft)});await onSave();setSuccess(true);}catch(e){setError((e as any).issues?.[0]?.message??(e as Error).message);}finally{setBusy(false);}}
  function patch(key:'flavors'|'sizes'|'borders'|'products',index:number,changes:Record<string,unknown>){setDraft(old=>({...old,[key]:old[key].map((item,i)=>i===index?{...item,...changes}:item)}));setSuccess(false);}
  function add(){const id=crypto.randomUUID();setSearch('');setDraft(old=>tab==='flavors'?{...old,flavors:[...old.flavors,{id,name:'Novo sabor',description:'',category:'Salgadas',premiumExtra:0,active:false}]}:tab==='products'?{...old,products:[...old.products,{id,name:'Nova bebida',price:600,category:'Bebidas',active:false}]}:tab==='sizes'?{...old,sizes:[...old.sizes,{id,name:'Novo tamanho',price:5000,slices:6,maxFlavors:2,active:false}]}:{...old,borders:[...old.borders,{id,name:'Nova borda',price:null,active:false}]});}
  const matches=(s:string)=>s.toLowerCase().includes(search.toLowerCase());
  return <div className="editor-layout"><label className="switch-label" style={{marginBottom:14}}><input type="checkbox" checked={draft.drinkPromo!==false} onChange={e=>{setDraft({...draft,drinkPromo:e.target.checked});setSuccess(false);}}/><span>Promoção de refrigerante em pedidos com pizza</span></label><label className="switch-label" style={{marginBottom:8}}><input type="checkbox" checked={draft.welcomeOfferEnabled!==false} onChange={e=>{setDraft({...draft,welcomeOfferEnabled:e.target.checked});setSuccess(false);}}/><span>Mostrar anúncio de refrigerante na página inicial</span></label><p style={{marginBottom:20,fontSize:14}}>Desative para ocultar o anúncio de entrada. O brinde continua disponível na sacola enquanto a promoção estiver ativa. Salve as alterações para aplicar.</p>
  <PizzaPricing catalog={draft} onChange={rules=>{setDraft(old=>({...old,...rules}));setSuccess(false);}}/>
  <section className="panel"><div className="editor-toolbar"><div className="editor-tabs">{[['flavors','Sabores'],['products','Bebidas e sucos'],['sizes','Tamanhos'],['borders','Bordas']].map(([id,name])=><button key={id} className={tab===id?'active':''} onClick={()=>{setTab(id);setSearch('');}}>{name}</button>)}</div><button className="btn secondary" onClick={add}><Plus size={17}/>Adicionar</button></div><div className="editor-search"><label className="search-field"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} aria-label="Buscar item para editar" placeholder="Buscar no cadastro"/></label></div>
  {tab==='flavors'&&<div className="catalog-list">{draft.flavors.map((f,i)=>matches(f.name)&&<div className="catalog-edit-row" key={f.id}><div className="catalog-fields"><label>Nome<input value={f.name} maxLength={120} onChange={e=>patch('flavors',i,{name:e.target.value})}/></label><label>Descrição<input value={f.description} maxLength={600} onChange={e=>patch('flavors',i,{description:e.target.value})}/></label><div className="form-grid"><label>Categoria<select value={f.category} onChange={e=>patch('flavors',i,{category:e.target.value})}><option>Salgadas</option><option>Doces</option></select></label><label>Acréscimo em tamanhos personalizados<PriceInput value={f.premiumExtra} onChange={n=>patch('flavors',i,{premiumExtra:n??0})}/></label></div>{f.premiumExtra>0&&<small>Sabor especial. Nos tamanhos P, M e G vale a tabela acima.</small>}</div><label className="switch-label"><input type="checkbox" checked={f.active} onChange={e=>patch('flavors',i,{active:e.target.checked})}/><span>{f.active?'Ativo':'Pausado'}</span></label></div>)}</div>}
  {tab==='products'&&<div className="catalog-list">{draft.products.map((p,i)=>matches(p.name)&&<div className="catalog-edit-row compact" key={p.id}><div className="catalog-fields"><label>Nome<input value={p.name} maxLength={120} onChange={e=>patch('products',i,{name:e.target.value})}/></label><div className="form-grid"><label>Categoria<select value={p.category} onChange={e=>patch('products',i,{category:e.target.value})}><option>Bebidas</option><option>Sucos da fruta</option><option>Sucos de polpa</option></select></label><label>Preço de venda<PriceInput value={p.price} onChange={n=>patch('products',i,{price:n??0})}/></label></div></div><label className="switch-label"><input type="checkbox" checked={p.active} onChange={e=>patch('products',i,{active:e.target.checked})}/><span>{p.active?'Ativo':'Pausado'}</span></label></div>)}</div>}
  {tab==='sizes'&&<PizzaPriceAdjustment sizes={draft.sizes} onApply={sizes=>{setDraft(current=>({...current,sizes}));setSuccess(false);}}/>}
  {tab==='sizes'&&<div className="catalog-list">{draft.sizes.map((s,i)=>matches(s.name)&&<div className="catalog-edit-row" key={s.id}><div className="catalog-fields"><div className="form-grid"><label>Nome do tamanho<input value={s.name} maxLength={120} onChange={e=>patch('sizes',i,{name:e.target.value})}/></label><label>Preço base<PriceInput value={s.price} onChange={n=>patch('sizes',i,{price:n??0})}/></label></div><div className="form-grid"><label>Fatias<input type="number" value={s.slices} min={1} max={30} onChange={e=>patch('sizes',i,{slices:Number(e.target.value)})}/></label><label>Máximo de sabores<input type="number" value={s.maxFlavors} min={1} max={6} onChange={e=>patch('sizes',i,{maxFlavors:Number(e.target.value)})}/></label></div></div><label className="switch-label"><input type="checkbox" checked={s.active} onChange={e=>patch('sizes',i,{active:e.target.checked})}/><span>{s.active?'Ativo':'Pausado'}</span></label></div>)}</div>}
  {tab==='borders'&&<><div className="notice editor-notice">As bordas são cobradas à parte. Informe o preço e ative as opções que a pizzaria oferece.</div><div className="catalog-list">{draft.borders.map((b,i)=>matches(b.name)&&<div className="catalog-edit-row compact" key={b.id}><div className="catalog-fields form-grid"><label>Nome da borda<input value={b.name} onChange={e=>patch('borders',i,{name:e.target.value})}/></label><label>Valor adicional<PriceInput nullable value={b.price} onChange={n=>patch('borders',i,{price:n,active:n===null?false:b.active})}/></label></div><label className="switch-label"><input type="checkbox" checked={b.active} disabled={b.price===null} onChange={e=>patch('borders',i,{active:e.target.checked})}/><span>{b.active?'Ativa':b.price===null?'Defina o preço':'Pausada'}</span></label></div>)}</div></>}
  </section><div className="sticky-save"><Message error={error} success={success}/><span>{dirty?'Há alterações não salvas':'Cardápio atualizado'}</span><button className="btn primary" disabled={busy||!dirty} onClick={save}><Save size={17}/>{busy?'Salvando…':'Salvar cardápio'}</button></div><p className="report-footnote">Pausar um item o remove das opções de novos pedidos. O histórico dos pedidos anteriores é preservado. Estes preços são do site; a sincronização com o PDV ainda não está conectada.</p></div>;
}
function useSettingsDraft(settings:Settings,endpoint:'admin/settings'|'admin/delivery',onSave:()=>Promise<void>){
  // A operação atualiza a loja a cada 5 s. Só os campos editados têm prioridade sobre esses dados.
  const [edits,setEdits]=useState<Partial<Settings>|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);
  const draft={...settings,...edits};
  function patch(changes:Partial<Settings>){
    setEdits(old=>({...old,...changes}));
    setError('');
  }
  async function save(){
    setBusy(true);setError('');setSaved(false);
    try{
      const validated=settingsSchema.parse(draft);
      const body=endpoint==='admin/delivery'?{zones:validated.zones}:validated;
      await api(endpoint,{method:'PUT',body:JSON.stringify(body)});
      await onSave();
      // Não descarte edições feitas enquanto o salvamento estava em andamento.
      setEdits(current=>current===edits?null:current);
      setSaved(true);
    }catch(e){setError((e as any).issues?.[0]?.message??(e as Error).message);}
    finally{setBusy(false);}
  }
  return {draft,patch,save,error,busy,success:saved&&edits===null};
}
export function SettingsEditor({settings,onSave}:{settings:Settings;onSave:()=>Promise<void>}){
  const {draft,patch,save,error,busy,success}=useSettingsDraft(settings,'admin/settings',onSave);
  function submit(e:FormEvent){e.preventDefault();void save();}
  return <form onSubmit={submit} className="settings-layout"><section className="panel form-panel"><div className="panel-heading"><div><h2>Sobre a pizzaria</h2><p>Informações que os clientes encontram no site</p></div></div><div className="form-panel-content"><label>Nome da pizzaria<input required value={draft.name} maxLength={120} onChange={e=>patch({name:e.target.value})}/></label><label>Endereço completo<input value={draft.address} maxLength={300} placeholder="Rua, número, bairro, cidade e estado" onChange={e=>patch({address:e.target.value})}/></label><label>Telefone com DDD<input type="tel" value={draft.phone} maxLength={30} onChange={e=>patch({phone:e.target.value})}/></label><div className="form-grid"><label>Previsão de atendimento (min)<input type="number" required min={10} max={180} value={draft.estimatedMinutes} onChange={e=>patch({estimatedMinutes:Number(e.target.value)})}/></label><label>Pedido mínimo<PriceInput value={draft.minimumOrder} onChange={n=>patch({minimumOrder:n??0})}/></label></div></div></section>
  <section className="panel form-panel"><div className="panel-heading"><div><h2>Recebimento de pedidos</h2><p>Controle quando e como os clientes podem pedir</p></div></div><div className="form-panel-content"><label className="toggle-row"><span><b>Receber pedidos on-line</b><small>Requer endereço preenchido. Respeita os horários, quando cadastrados.</small></span><input type="checkbox" checked={draft.acceptingOrders} onChange={e=>patch({acceptingOrders:e.target.checked,openingMode:e.target.checked?'schedule':'closed'})}/></label><label className="toggle-row"><span><b>Permitir retirada na pizzaria</b><small>Sem taxa de entrega.</small></span><input type="checkbox" checked={draft.pickupEnabled} onChange={e=>patch({pickupEnabled:e.target.checked})}/></label><label className="toggle-row"><span><b>Dinheiro na entrega ou retirada</b><small>A equipe confirma o recebimento no pedido.</small></span><input type="checkbox" checked={draft.cashEnabled} onChange={e=>patch({cashEnabled:e.target.checked})}/></label><label className="toggle-row"><span><b>Pix pelo Mercado Pago</b><small>Disponível aos clientes após conectar a conta com segurança.</small></span><input type="checkbox" checked={draft.pixEnabled} onChange={e=>patch({pixEnabled:e.target.checked})}/></label></div></section>
  <section className="panel form-panel full-span"><div className="panel-heading"><div><h2>Horários de atendimento</h2><p>Sem horários cadastrados, a abertura é manual. O fechamento após a meia-noite é aceito.</p></div></div><div className="form-panel-content hours-editor">{['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'].map((day,index)=>{const h=draft.hours.find(h=>h.day===index);return <div className="hour-row" key={day}><label className="checkbox-label"><input type="checkbox" checked={Boolean(h)} onChange={e=>patch({hours:e.target.checked?[...draft.hours,{day:index,open:'18:00',close:'23:00'}]:draft.hours.filter(h=>h.day!==index)})}/>{day}</label>{h?<><label><span className="sr-only">Abertura de {day}</span><input type="time" value={h.open} onChange={e=>patch({hours:draft.hours.map(v=>v.day===index?{...v,open:e.target.value}:v)})}/></label><span>até</span><label><span className="sr-only">Fechamento de {day}</span><input type="time" value={h.close} onChange={e=>patch({hours:draft.hours.map(v=>v.day===index?{...v,close:e.target.value}:v)})}/></label></>:<span className="muted-text">Não cadastrado</span>}</div>;})}</div></section><div className="sticky-save full-span"><Message error={error} success={success}/><button className="btn primary" disabled={busy}><Save size={17}/>{busy?'Salvando…':'Salvar configurações'}</button></div></form>;
}
export function DeliveryEditor({settings,onSave}:{settings:Settings;onSave:()=>Promise<void>}){
  const {draft:{zones},patch,save,error,busy,success}=useSettingsDraft(settings,'admin/delivery',onSave);
  function setZones(change:(current:Settings['zones'])=>Settings['zones']){patch({zones:change(zones)});}
  return <><section className="panel"><div className="panel-heading"><div><h2>Bairros atendidos e taxas</h2><p>O cliente escolhe um bairro cadastrado. O nome também organiza o ranking de vendas.</p></div><button className="btn secondary" onClick={()=>setZones(old=>[...old,{id:crypto.randomUUID(),name:'',fee:0,active:true}])}><Plus size={17}/>Adicionar bairro</button></div>{zones.length?<div className="zone-list">{zones.map((z,i)=><div className="zone-row" key={z.id}><MapPin size={20}/><label>Bairro<input value={z.name} maxLength={120} onChange={e=>setZones(old=>old.map((v,j)=>j===i?{...v,name:e.target.value}:v))}/></label><label>Taxa de entrega<PriceInput value={z.fee} onChange={n=>setZones(old=>old.map((v,j)=>j===i?{...v,fee:n??0}:v))}/></label><label className="switch-label"><input type="checkbox" checked={z.active} onChange={e=>setZones(old=>old.map((v,j)=>j===i?{...v,active:e.target.checked}:v))}/><span>{z.active?'Atendido':'Pausado'}</span></label><button className="icon-button" aria-label={'Remover bairro '+z.name} onClick={()=>setZones(old=>old.filter((_,j)=>j!==i))}><Trash2 size={18}/></button></div>)}</div>:<div className="empty-state"><MapPin size={32}/><h3>Até onde vai a Castelinho?</h3><p>Cadastre os bairros e as taxas para habilitar as entregas.</p></div>}</section><div className="sticky-save"><Message error={error} success={success}/><button className="btn primary" disabled={busy} onClick={save}><Save size={17}/>{busy?'Salvando…':'Salvar bairros e taxas'}</button></div></>;
}
type IntegrationStatus={
  googleSource:string;pixSource:string;googleCallback:string;pixCallback:string;
  googleLoginReady:boolean;pixToken:boolean;pixWebhook:boolean;pixEnabled:boolean;pixUrl:boolean;
  account:string;customerAuthReady:boolean;customerRecoveryReady:boolean;
};
function CredentialForm({provider,source,reload}:{provider:'google'|'pix';source:string;reload:()=>Promise<void>}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
  const google=provider==='google';
  if(source!=='panel')return <p className="notice">{source==='env'?'Credenciais gerenciadas na hospedagem.':source==='preview'?'Configuração desativada nesta demonstração.':'Configure a chave de segurança do servidor.'}</p>;
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    setBusy(true);setError('');setSaved(false);
    try{
      await api('admin/integrations',{method:'PUT',body:JSON.stringify({provider,...Object.fromEntries(new FormData(form))})});
      form.reset();await reload();setSaved(true);
    }catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }
  return <details style={{width:'100%',marginBlock:16}}><summary style={{cursor:'pointer',fontWeight:700}}>Configurar ou substituir credenciais</summary>
    <form onSubmit={save} onChange={()=>setSaved(false)} style={{display:'grid',gap:14,marginTop:14}} autoComplete="off">
      <label>{google?'ID do cliente Web':'Access Token do Mercado Pago'}<input name="id" type={google?'text':'password'} required minLength={8} maxLength={1024} autoComplete="off" spellCheck={false}/></label>
      <label>{google?'Chave secreta do cliente':'Assinatura secreta do webhook'}<input name="secret" type="password" required minLength={8} maxLength={1024} autoComplete="new-password"/></label>
      <label>Sua senha de administrador<input name="password" type="password" required maxLength={128} autoComplete="current-password"/></label>
      <Message error={error} success={saved}/>
      <button className="btn primary" disabled={busy}><Save size={16}/>{busy?'Salvando…':'Salvar credenciais'}</button>
    </form>
  </details>;
}
export function Integrations(){
  const [status,setStatus]=useState<IntegrationStatus|null>(null),[error,setError]=useState('');
  async function reload(){setStatus(await api<IntegrationStatus>('admin/integrations'));}
  useEffect(()=>{reload().catch(e=>setError(e.message));},[]);
  if(!status)return error?<Message error={error}/>:<p>Carregando integrações…</p>;
  return <div className="integration-grid">
    <section className="panel integration-card">
      <span className="integration-icon"><ShieldCheck size={28}/></span><span className="badge muted">ACESSO DOS CLIENTES</span>
      <h2>Login com Google</h2>
      <p>{status.googleLoginReady?'Credenciais configuradas. Teste o acesso com uma conta Google.':'Aguardando configuração do Google.'}</p>
      <p>Crie um cliente OAuth do tipo aplicativo Web e cadastre o endereço abaixo como URI de redirecionamento autorizado.</p>
      <label style={{width:'100%'}}>Retorno do Google<input readOnly value={status.googleCallback} onFocus={e=>e.currentTarget.select()}/></label>
      <CredentialForm provider="google" source={status.googleSource} reload={reload}/>
      <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer" className="btn secondary"><ExternalLink size={16}/>Abrir Google Cloud</a>
    </section>
    <section className="panel integration-card">
      <span className="integration-icon"><CreditCard size={28}/></span><span className="badge muted">PAGAMENTOS</span><h2>Pix · Mercado Pago</h2>
      <p>{status.pixToken&&status.pixWebhook?'Credenciais cadastradas. Faça um pagamento de teste.':'Aguardando token e assinatura secreta.'}</p>
      <p>Em Webhooks, marque o evento de pagamentos e cadastre este endereço para produção.</p>
      <label style={{width:'100%'}}>Notificações de pagamento<input readOnly value={status.pixCallback} onFocus={e=>e.currentTarget.select()}/></label>
      <div className="notice">{!status.pixUrl?'O Pix exige o domínio HTTPS da loja.':!status.pixEnabled?'Ative o Pix em Configurações após cadastrar as credenciais.':status.pixToken&&status.pixWebhook?'Pix habilitado na sacola.':'Pix indisponível até concluir a configuração.'}</div>
      <CredentialForm provider="pix" source={status.pixSource} reload={reload}/>
      <a href="https://www.mercadopago.com.br/developers/panel/app" className="btn secondary" target="_blank" rel="noreferrer"><ExternalLink size={16}/>Abrir Mercado Pago</a>
    </section>
    <section className="panel integration-card"><span className="integration-icon"><Monitor size={28}/></span><span className="badge muted">OPERAÇÃO</span><h2>PDV da pizzaria</h2><p>Os pedidos deste site ficam no painel on-line. A conexão automática com o programa instalado ainda precisa ser habilitada.</p><div className="notice">Enquanto a conexão não estiver ativa, use a fila de pedidos e a cozinha deste painel. Vendas do caixa local não entram nos relatórios do site.</div><p>O site usa o cardápio enviado pela pizzaria. Alterações de preço feitas aqui ficam no site.</p></section><section className="panel integration-card full-span"><div className="inline-heading"><ShieldCheck size={25}/><h2>Acesso administrativo</h2></div><p>As permissões administrativas são verificadas no servidor. Conta administradora: <b>{status?.account??'Carregando…'}</b>.</p><p>Acesso por senha {status.customerAuthReady?'configurado':'pendente'}. Recuperação por e-mail {status.customerRecoveryReady?'configurada':'pendente'}.</p><Message error={error}/></section></div>;
}
