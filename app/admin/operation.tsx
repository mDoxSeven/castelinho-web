'use client';
import {useEffect,useRef,useState} from 'react';
import {LuBell,LuVolume2,LuVolumeX,LuPrinter,LuStore} from 'react-icons/lu';
import {api,type Store} from '@/lib/client';
import {can,type StaffMember} from '@/lib/staff-domain';
import {copyLabels,type ReceiptCopy,receiptLines,receiptNeedsPaymentConfirmation} from '@/lib/print-domain';
import {PrinterSettings} from './comprovante/printer-settings';
import {printPreference,useBrowserPrint,type ReceiptData} from './comprovante/browser-print';
import {creditSurcharge,formatMoney,paymentLabels,type Settings} from '@/lib/domain';
type Live={orders:{id:number;public_id:string;status:string;created_at:string}[];open:boolean;staff:StaffMember;settings:Settings};

const orderAlarmNotes=[
  [0,620,1180], [.13,1180,700], [.26,660,1350], [.39,1400,880], [.54,980,1560],
  [.84,620,1180], [.97,1180,700], [1.10,660,1350], [1.23,1400,880], [1.38,980,1560],
];

export function OperationBar({store,onSync,onOrders,onOperation}:{store:Store;onSync:(data:Live)=>void;onOrders:()=>void;onOperation:()=>void}){
  const [live,setLive]=useState<Live|null>(null),[error,setError]=useState(''),[sound,setSound]=useState(false),[desktop,setDesktop]=useState(false),[newOrders,setNewOrders]=useState(0),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false);
  const audio=useRef<AudioContext|null>(null),seen=useRef<Set<string>|null>(null),sync=useRef(onSync),soundOn=useRef(false),desktopOn=useRef(false);sync.current=onSync;
  const alarmOutput=useRef<GainNode|null>(null);
  const staff=store.staff!;const current=live?.settings??store.settings;
  function playOrderAlarm(){
    const ctx=audio.current;
    if(!ctx||ctx.state!=='running')return;
    alarmOutput.current?.disconnect();
    const output=ctx.createGain();
    output.gain.value=.44;
    output.connect(ctx.destination);
    alarmOutput.current=output;
    const beginning=ctx.currentTime+.02;
    for(const [offset,from,to] of orderAlarmNotes){
      const start=beginning+offset;
      const tone=ctx.createOscillator();
      const envelope=ctx.createGain();
      tone.type='square';
      tone.frequency.setValueAtTime(from,start);
      tone.frequency.exponentialRampToValueAtTime(to,start+.084);
      envelope.gain.setValueAtTime(0,start);
      envelope.gain.linearRampToValueAtTime(1,start+.006);
      envelope.gain.setValueAtTime(1,start+.075);
      envelope.gain.linearRampToValueAtTime(0,start+.108);
      tone.connect(envelope).connect(output);
      tone.onended=()=>{tone.disconnect();envelope.disconnect();};
      tone.start(start);
      tone.stop(start+.11);
    }
  }
  useEffect(()=>{
    let disposed=false,timer:ReturnType<typeof setTimeout>;const key='castelinho-seen-orders:'+staff.id;
    try{const saved=sessionStorage.getItem(key);seen.current=saved?new Set(JSON.parse(saved)):null;desktopOn.current=localStorage.getItem('castelinho-desktop:'+staff.id)==='1'&&'Notification' in window&&Notification.permission==='granted';setDesktop(desktopOn.current);}catch{}
    async function poll(){
      try{const data:Live=await api('admin/live');if(disposed)return;
        const ids=data.orders.map(o=>o.public_id);const fresh=seen.current?data.orders.filter(o=>!seen.current!.has(o.public_id)):[];
        if(fresh.length){setNewOrders(n=>n+fresh.length);if(soundOn.current)playOrderAlarm();if(desktopOn.current&&'Notification' in window&&Notification.permission==='granted'){try{const notification=new Notification('Castelinho - novo pedido',{body:fresh.map(o=>'#'+o.id).join(', '),tag:'castelinho-orders',icon:'/logo.png'});notification.onclick=()=>{window.focus();onOrders();notification.close();};}catch{}}}
        seen.current=new Set([...(seen.current??[]),...ids].slice(-5000));try{sessionStorage.setItem(key,JSON.stringify([...seen.current]));}catch{}
        setLive(data);sync.current(data);setConnected(true);setError('');
      }catch(e){if(!disposed){setConnected(false);setError((e as Error).message);if((e as any).status===403)window.location.replace('/equipe/entrar');}}
      finally{if(!disposed)timer=setTimeout(poll,5000);}
    }
    void poll();return()=>{disposed=true;clearTimeout(timer);};
  },[staff.id]);
  useEffect(()=>()=>{
    alarmOutput.current?.disconnect();
    alarmOutput.current=null;
    const ctx=audio.current;
    audio.current=null;
    if(ctx)void ctx.close();
  },[]);
  async function toggleSound(){
    if(soundOn.current){
      soundOn.current=false;
      setSound(false);
      alarmOutput.current?.disconnect();
      alarmOutput.current=null;
      return;
    }
    try{
      audio.current??=new AudioContext();
      await audio.current.resume();
      soundOn.current=true;
      setSound(true);
      playOrderAlarm();
    }catch{setError('Não foi possível ativar o áudio neste navegador.');}
  }
  async function toggleDesktop(){if(!('Notification' in window)){setError('Este navegador não oferece notificações do sistema. Os avisos do painel continuam ativos.');return;}const enabled=!desktopOn.current&&(Notification.permission==='granted'||await Notification.requestPermission()==='granted');desktopOn.current=enabled;setDesktop(enabled);try{localStorage.setItem('castelinho-desktop:'+staff.id,enabled?'1':'0');}catch{}if(!enabled&&Notification.permission==='denied')setError('As notificações foram bloqueadas nas permissões do navegador.');}
  async function mode(openingMode:'open'|'closed'|'schedule'){setBusy(true);setError('');try{await api('admin/store',{method:'PATCH',body:JSON.stringify({openingMode})});const data=await api('admin/live');setLive(data);sync.current(data);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section className="operation-bar" aria-label="Controle da operação"><div className="operation-status"><LuStore size={23}/><div><strong>{(live?.open??store.open)?'Loja on-line, recebendo pedidos':'Loja fechada para novos pedidos'}</strong><small>{current.openingMode==='open'?'Abertura manual até você pausar ou voltar à agenda':current.openingMode==='closed'||!current.acceptingOrders?'Recebimento pausado pela equipe':current.hours.length?'Seguindo os horários cadastrados':'Abertura manual, sem horários cadastrados'} · Prazo: {current.estimatedMinutes} min</small></div></div>{can(staff,'store')&&<div className="operation-buttons"><button className="btn secondary" disabled={busy} onClick={()=>mode((live?.open??store.open)?'closed':'open')}>{(live?.open??store.open)?'Pausar loja':'Abrir agora'}</button><button className="text-button" disabled={busy} onClick={()=>mode('schedule')}>Usar horários</button></div>}<div className="operation-alerts"><button className="text-button" onClick={toggleSound} aria-pressed={sound}>{sound?<LuVolume2/>:<LuVolumeX/>}{sound?'Som ativado':'Ativar som'}</button><button className="text-button" onClick={toggleDesktop} aria-pressed={desktop}><LuBell/>{desktop?'Avisos ativados':'Notificações'}</button>{can(staff,'print')&&<button className="text-button" onClick={onOperation}><LuPrinter/>Impressão</button>}<small className={connected?'live-connected':'muted-text'} role="status">{connected?'Monitorando pedidos · 5 s':'Reconectando ao servidor…'}</small></div>{newOrders>0&&<button className="new-order-alert" onClick={()=>{setNewOrders(0);onOrders();}}><LuBell/>{newOrders} {newOrders===1?'novo pedido':'novos pedidos'} — abrir fila</button>}{error&&<p className="form-error" role="alert">{error}</p>}</section>;
}

export function OperationSettings({store,onSave}:{store:Store;onSave:()=>Promise<void>}){
  const [minutes,setMinutes]=useState(store.settings.estimatedMinutes),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const staff=store.staff!;
  useEffect(()=>setMinutes(store.settings.estimatedMinutes),[store.settings.estimatedMinutes]);
  async function action(fn:()=>Promise<unknown>,message:string){setBusy(true);setError('');setNotice('');try{await fn();setNotice(message);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <div className="settings-layout operation-settings">{error&&<p className="notice error full-span" role="alert">{error}</p>}{notice&&<p className="notice success full-span" role="status">{notice}</p>}
    {can(staff,'store')&&<section className="panel form-panel full-span"><div className="panel-heading"><div><h2>Prazo do atendimento</h2><p>Ajuste a previsão exibida para os próximos pedidos.</p></div></div><div className="form-panel-content"><div className="operation-buttons"><label>Tempo estimado em minutos<input type="number" min={10} max={180} value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label><button className="btn secondary" disabled={busy} onClick={()=>action(async()=>{await api('admin/store',{method:'PATCH',body:JSON.stringify({estimatedMinutes:minutes})});await onSave();},'Prazo atualizado.')}>Atualizar prazo</button></div></div></section>}
    {can(staff,'print')&&<PrinterSettings admin={staff.role==='admin'} storeName={store.settings.name}/>}
  </div>;
}

type DeliveryPrintOrder={
  public_id:string;mode:string;status:string;payment_method:string;payment_status:string;
  delivery_payment_confirmed?:number;cash_tendered?:number|null;subtotal:number;delivery_fee:number;
};
type DeliveryPayment={payment_method:string;total:number;cash_tendered:number|null;delivery_payment_confirmed:number};

export function DeliveryPaymentForm({order,onSave}:{order:DeliveryPrintOrder;onSave:(payment:DeliveryPayment)=>void}){
  const [method,setMethod]=useState(order.payment_method);
  const [cash,setCash]=useState(order.cash_tendered==null?'':(order.cash_tendered/100).toFixed(2).replace('.',','));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const fixed=order.payment_status==='paid'||order.payment_method==='pix'||['out_for_delivery','completed'].includes(order.status);
  const base=order.subtotal+order.delivery_fee;
  const total=base+(method==='credit'?creditSurcharge(base):0);
  const value=cash.trim();
  const tendered=method==='cash'&&value?Math.round(Number(value.replace(',','.'))*100):null;
  const invalid=tendered!==null&&(!/^\d+(?:[,.]\d{1,2})?$/.test(value)||tendered<total||tendered>100000000);
  async function save(){
    setError('');setBusy(true);
    try{
      const payment=await api('admin/orders/'+order.public_id+'/delivery-payment',{method:'PUT',body:JSON.stringify({method,tendered})});
      onSave(payment);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <div className="print-actions">
    <h3>Pagamento da entrega</h3>
    <div className="operation-buttons">
      <label>Forma de pagamento<select value={method} disabled={fixed||busy} onChange={e=>setMethod(e.target.value)}>
        {(fixed?[order.payment_method]:['cash','credit','debit']).map(option=><option key={option} value={option}>{paymentLabels[option]}</option>)}
      </select></label>
      {method==='cash'&&<label>Troco para<input inputMode="decimal" placeholder="Sem troco" value={cash} disabled={busy} onChange={e=>setCash(e.target.value)}/></label>}
    </div>
    {method==='credit'&&<p>Adicional de 5% no crédito: {formatMoney(total-base)}</p>}
    <p>Total da entrega: <strong>{formatMoney(total)}</strong></p>
    {method==='cash'&&tendered!==null&&!invalid&&<p>Levar de troco: <strong>{formatMoney(tendered-total)}</strong></p>}
    {invalid&&<p className="form-error">Informe um valor em dinheiro igual ou maior que o total.</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    <button className="btn primary" disabled={busy||invalid} onClick={save}>Confirmar forma de pagamento</button>
  </div>;
}

export function PrintActions({order,onError}:{order:{public_id:string;mode:string;status:string;payment_status?:string;delivery_payment_confirmed?:number};onError:(message:string)=>void}){
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const {printView,printLocal}=useBrowserPrint();
  const [kind,setKind]=useState<ReceiptCopy>('receipt');
  async function print(){
    setBusy(true);
    setNotice('');
    try{
      const device=printPreference();
      const path='admin/orders/'+order.public_id;
      if(device.target==='browser'){
        const data=await api<ReceiptData>(path+'/receipt');
        await printLocal({width:device.width,lines:receiptLines(data.order,data.settings,device.width,kind),pixImage:kind==='kitchen'?null:data.pixImage});
      }else{
        await api(path+'/print',{method:'POST',body:JSON.stringify({kind})});
        setNotice('Cupom colocado na fila. Confira o histórico em Operação e impressão.');
      }
    }catch(error){onError((error as Error).message);}
    finally{setBusy(false);}
  }
  const blocked=receiptNeedsPaymentConfirmation(order);
  return <div className="print-actions">
    <h3>Impressão manual</h3>
    {blocked
      ? <p className="notice">Confirme a forma de pagamento da entrega para imprimir.</p>
      : <div className="operation-buttons">
        <label>Via<select value={kind} disabled={busy} onChange={e=>setKind(e.target.value as ReceiptCopy)}>
          {Object.entries(copyLabels).filter(([id])=>id!=='delivery'||order.mode==='delivery').map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <button className="btn secondary" disabled={busy} onClick={print}><LuPrinter/>Imprimir cupom</button>
        <a target="_blank" rel="noreferrer" className="text-button" href={'/admin/comprovante?id='+order.public_id+'&via='+kind}>Prévia do cupom / PDF</a>
      </div>}
    {printView}
    {notice&&<p role="status">{notice}</p>}
  </div>;
}
