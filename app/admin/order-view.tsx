'use client';
import {useState} from 'react';
import {LuArrowRight,LuBike,LuCheck,LuChefHat,LuClipboardList,LuCookingPot,LuPackageCheck,LuShoppingBag,LuWallet,LuUser} from 'react-icons/lu';
import {formatMoney as money,nextStatus,orderStatusLabel,paymentLabels} from '@/lib/domain';
import {can,type StaffMember} from '@/lib/staff-domain';
import {OrderChat} from '../order-chat';
import {Modal} from '../modal';
import {DeliveryPaymentForm,PrintActions} from './operation';
import './order-view.css';

const stages=[
  ['received','Recebido',LuClipboardList],['confirmed','Cozinha',LuChefHat],
  ['preparing','Em preparo',LuCookingPot],['ready','Pronto',LuShoppingBag],
  ['out_for_delivery','Em rota',LuBike],['completed','Entregue',LuPackageCheck]
] as const;
const verbs:Record<string,string>={confirmed:'Enviar à cozinha',preparing:'Iniciar preparo',ready:'Marcar como pronto',out_for_delivery:'Enviar para entrega',completed:'Confirmar entrega'};
const payments:Record<string,string>={paid:'Pago',pending:'Pendente',refunded:'Estornado',charged_back:'Contestado',rejected:'Recusado',cancelled:'Cancelado'};
function advance(order:any){
  const target=nextStatus[order.status]?.find(s=>s!=='cancelled'&&(order.mode==='delivery'||s!=='out_for_delivery'));
  return {target,label:target==='completed'&&order.mode==='pickup'?'Confirmar retirada':target?verbs[target]:''};
}
export function nextHint(order:any){
  const {target,label}=advance(order);
  return target==='completed'&&order.payment_status!=='paid'?'Confirmar recebimento':label;
}
type Props={order:any;staff:StaffMember;busy:boolean;onClose:()=>void;onUpdate:(order:any,action:string,status?:string)=>Promise<void>;onPayment:(payment:object)=>void};
export function OrderView({order:o,staff,busy,onClose,onUpdate,onPayment}:Props){
  const [error,setError]=useState(''),[editing,setEditing]=useState(false);
  const kitchen=staff.role==='cozinha',delivery=o.mode==='delivery',paid=o.payment_status==='paid';
  const steps=stages.filter(([id])=>delivery||id!=='out_for_delivery');
  const current=steps.findIndex(([id])=>id===o.status);
  const {target,label}=advance(o);
  const needsPayment=target==='completed'&&!paid;
  const manual=!kitchen&&can(staff,'payments')&&!paid&&o.status!=='cancelled'&&['cash','credit','debit'].includes(o.payment_method);
  const canAdvance=target&&(!kitchen||['preparing','ready'].includes(target));
  const canEdit=manual&&delivery&&(!['out_for_delivery','completed'].includes(o.status)||o.payment_method==='cash');
  const extra=o.total-o.subtotal-o.delivery_fee;
  async function change(status?:string){
    if(!status&&!window.confirm('Confirma que recebeu '+money(o.total)+' em '+paymentLabels[o.payment_method]+'?'))return;
    setError('');
    try{await onUpdate(o,status?'status':'paid',status);}
    catch(e){setError((e as Error).message);}
  }
  const receive=<button className={'btn '+(needsPayment?'primary':'secondary')} disabled={busy} onClick={()=>change()}>Confirmar recebimento de {money(o.total)}</button>;
  return <Modal wide title={'Pedido #'+String(o.id).padStart(4,'0')} onClose={onClose}>
    <div className="ov">
      <section className="ov-flow">
        <div className="ov-top">
          <div aria-live="polite"><small>{delivery?'Entrega':'Retirada'} · {new Date(o.created_at).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'})}</small>
            <h3>{orderStatusLabel(o.status,o.mode)}</h3></div>
          {canAdvance&&(needsPayment?manual?receive:<small>Aguardando confirmação do pagamento</small>:
            <button key={target} className="btn primary" disabled={busy} onClick={event=>{if(event.detail<2)void change(target);}}>{busy?'Atualizando…':label}<LuArrowRight/></button>)}
        </div>
        {current>=0&&<ol className="ov-steps" aria-label="Etapas do pedido">{steps.map(([id,name,Icon],i)=>
          <li key={id} aria-label={!delivery&&id==='completed'?'Retirado':name} aria-current={i===current?'step':undefined} className={i<current?'done':''}><span>{i<current?<LuCheck/>:<Icon/>}</span>{!delivery&&id==='completed'?'Retirado':name}</li>)}</ol>}
        {o.status==='awaiting_payment'&&<p>O pedido seguirá para a cozinha quando o Pix for aprovado.</p>}
        {needsPayment&&!kitchen&&<p>Confirme o pagamento antes de finalizar a {delivery?'entrega':'retirada'}.</p>}
      </section>
      {error&&<div className="notice error" role="alert">{error}</div>}
      <div className={'ov-grid'+(kitchen?' kitchen':'')}>
        <div>
          <section><h4><LuUser/>{o.name}</h4>
            {!kitchen&&<><p>{[o.phone,o.email].filter(Boolean).join(' · ')}</p>
            <div className="ov-destination">{delivery?<LuBike/>:<LuShoppingBag/>}<div>
              <b>{delivery?'Endereço de entrega':'Retirada na pizzaria'}</b>{delivery&&<p>{o.address||o.neighborhood}</p>}
              {o.guest_location&&<p><a className="text-button" target="_blank" rel="noreferrer" href={'https://www.google.com/maps?q='+o.guest_location.latitude+','+o.guest_location.longitude}>Ver onde o pedido foi feito</a> (precisão de aprox. {Math.round(o.guest_location.accuracy)} m)</p>}
            </div></div></>}
          </section>
          <section><h4><LuClipboardList/>Itens do pedido</h4>
            {o.items.map((item:any,i:number)=><div className="ov-item" key={i}><b>{item.quantity}×</b><div><strong>{item.name}</strong><p>{item.details}</p></div>{!kitchen&&<strong>{money(item.total)}</strong>}</div>)}
            {o.note&&<div className="ov-note"><b>Observação</b><p>{o.note}</p></div>}
          </section>
        </div>
        {!kitchen&&<div>
          <section><h4><LuWallet/>Pagamento <small className={paid?'paid':''}>{payments[o.payment_status]??o.payment_status}</small></h4>
            <div className="ov-line">Itens<span>{money(o.subtotal)}</span></div>
            {delivery&&<div className="ov-line">Entrega<span>{money(o.delivery_fee)}</span></div>}
            {extra>0&&<div className="ov-line">Crédito (5%)<span>{money(extra)}</span></div>}
            <div className="ov-line ov-total">Total<strong>{money(o.total)}</strong></div>
            <div className="ov-line"><b>{paymentLabels[o.payment_method]??o.payment_method}</b>{canEdit&&<button className="text-button" onClick={()=>setEditing(!editing)}>{editing?'Fechar':o.delivery_payment_confirmed?'Editar':'Definir forma'}</button>}</div>
            {o.cash_tendered>o.total&&<p>Troco de {money(o.cash_tendered-o.total)} para {money(o.cash_tendered)}</p>}
            {o.refund_needed===1&&<div className="notice error">Acompanhe a devolução do pagamento recebido.</div>}
            {canEdit&&editing&&<DeliveryPaymentForm key={o.payment_method+'-'+o.cash_tendered} order={o} onSave={p=>{setEditing(false);onPayment(p);}}/>}
            {manual&&!needsPayment&&receive}
          </section>
          {can(staff,'print')&&<section><PrintActions order={o} onError={setError}/></section>}
        </div>}
      </div>
      <OrderChat orderId={o.public_id} audience="staff"/>
      <footer>{!kitchen&&can(staff,'cancel')&&nextStatus[o.status]?.includes('cancelled')&&<button className="text-button" disabled={busy} onClick={()=>change('cancelled')}>Cancelar pedido</button>}
        {delivery&&o.status==='ready'&&!kitchen&&<button className="text-button" disabled={busy||!paid} title={!paid?'Confirme o pagamento antes de concluir':undefined} onClick={()=>change('completed')}>Já foi entregue</button>}
      </footer>
    </div>
  </Modal>;
}
