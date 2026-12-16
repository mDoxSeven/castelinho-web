'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {LuMessageCircle,LuSendHorizontal,LuRefreshCw,LuCheckCheck,LuChevronUp,LuChevronDown,LuLoaderCircle} from 'react-icons/lu';
import {api as request} from '@/lib/client';
import type {ChatAudience,ChatMessage,ChatPage,ChatSummary} from '@/lib/chat-domain';
const merge=(old:ChatMessage[],next:ChatMessage[])=>Array.from(new Map([...old,...next].map(message=>[message.id,message])).values()).sort((a,b)=>a.id-b.id);
const stamp=(time:string)=>new Date(time).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const clock=(time:string)=>new Date(time).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
export function OrderChat({orderId,orderToken,audience='customer',defaultOpen=false}:{orderId:string;orderToken?:string;audience?:ChatAudience;defaultOpen?:boolean}){
  const [open,setOpen]=useState(defaultOpen),[messages,setMessages]=useState<ChatMessage[]>([]),[summary,setSummary]=useState<ChatSummary>({latestId:0,unread:0,otherReadId:0}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[draft,setDraft]=useState(''),[sending,setSending]=useState(false),[older,setOlder]=useState(false),[loadingOlder,setLoadingOlder]=useState(false),[atBottom,setAtBottom]=useState(true),[updated,setUpdated]=useState('');
  const list=useRef<HTMLDivElement>(null),form=useRef<HTMLFormElement>(null),cursor=useRef(0),initialized=useRef(false),nearBottom=useRef(true),alive=useRef(true),refresh=useRef<()=>Promise<void>>(async()=>{}),attempt=useRef<{body:string;clientKey:string}|null>(null),ack=useRef(0),readTarget=useRef(0),readBusy=useRef(false);
  function api<T>(path:string,options:RequestInit={}){
    return request<T>(path,orderToken&&audience==='customer'?{...options,headers:{...options.headers,'x-order-token':orderToken}}:options);
  }
  const base=(audience==='staff'?'admin/':'')+'orders/'+orderId+'/messages';
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  async function markSeen(){
    if(!open||!nearBottom.current||document.visibilityState!=='visible')return;
    readTarget.current=Math.max(readTarget.current,cursor.current);if(readBusy.current)return;
    readBusy.current=true;
    try{while(alive.current&&readTarget.current>ack.current){const result=await api<ChatSummary&{lastReadId:number}>(base+'/read',{method:'POST',body:JSON.stringify({lastReadId:readTarget.current})});if(!alive.current)return;ack.current=Math.max(ack.current,result.lastReadId);setSummary(old=>({...old,unread:result.unread,otherReadId:Math.max(old.otherReadId,result.otherReadId)}));window.dispatchEvent(new Event('castelinho-chat-update'));}}
    catch{}finally{readBusy.current=false;}
  }
  useEffect(()=>{
    let cancelled=false,inFlight=false;const controller=new AbortController();
    const poll=async()=>{if(cancelled||inFlight||document.visibilityState!=='visible')return;inFlight=true;try{
      if(!open){const data=await api<ChatSummary>(base+'?summary=1',{signal:controller.signal});if(!cancelled){setSummary(data);setError('');setUpdated(new Date().toISOString());}}
      else for(let page=0;page<4;page++){
        const incremental=initialized.current;const data=await api<ChatPage>(base+(incremental?'?after='+cursor.current:''),{signal:controller.signal});if(cancelled)return;
        setMessages(old=>incremental?merge(old,data.messages):data.messages);if(!incremental)setOlder(data.hasMore);
        initialized.current=true;if(data.messages.length)cursor.current=Math.max(cursor.current,data.messages.at(-1)!.id);
        setSummary(data);setError('');setUpdated(new Date().toISOString());if(!incremental||!data.hasMore)break;
      }
    }catch(e){if(!cancelled){setError((e as Error).message);if(/conversa não|não está disponível|Entre|conta|função/i.test((e as Error).message)){setMessages([]);initialized.current=false;cursor.current=0;}}}finally{inFlight=false;if(!cancelled)setLoading(false);}};
    refresh.current=poll;void poll();const tick=()=>{void poll();};const timer=setInterval(tick,open?3000:8000);document.addEventListener('visibilitychange',tick);
    return()=>{cancelled=true;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[base,open]);
  useEffect(()=>{if(open&&nearBottom.current){if(list.current)list.current.scrollTop=list.current.scrollHeight;void markSeen();}},[messages,open]);
  async function loadOlder(){if(loadingOlder||!messages.length)return;setLoadingOlder(true);setError('');const height=list.current?.scrollHeight??0;nearBottom.current=false;setAtBottom(false);try{const data=await api<ChatPage>(base+'?before='+messages[0].id);if(!alive.current)return;setMessages(old=>merge(old,data.messages));setOlder(data.hasMore);requestAnimationFrame(()=>{if(list.current)list.current.scrollTop+=list.current.scrollHeight-height;});}catch(e){setError((e as Error).message);}finally{if(alive.current)setLoadingOlder(false);}}
  async function send(event:FormEvent){event.preventDefault();const body=draft.trim();if(sending||!body)return;setSending(true);setError('');if(attempt.current?.body!==body)attempt.current={body,clientKey:crypto.randomUUID()};try{const result=await api<{message:ChatMessage}>(base,{method:'POST',body:JSON.stringify(attempt.current)});if(!alive.current)return;nearBottom.current=true;setAtBottom(true);setMessages(old=>merge(old,[result.message]));setDraft('');attempt.current=null;window.dispatchEvent(new Event('castelinho-chat-update'));await refresh.current();}catch(e){if(alive.current)setError((e as Error).message);}finally{if(alive.current)setSending(false);}}
  const readLabel=audience==='staff'?'Lida pelo cliente':'Visualizada pela equipe';
  return <section className={'order-chat '+(open?'is-open':'')} aria-label="Conversa do pedido"><button type="button" className="chat-toggle" aria-expanded={open} onClick={()=>{nearBottom.current=true;setAtBottom(true);setOpen(!open);}}><span><LuMessageCircle size={21}/>{audience==='staff'?'Conversa com o cliente':'Falar com a equipe'}{summary.unread>0&&<b className="chat-badge" aria-label={summary.unread+' mensagens não lidas'}>{summary.unread>99?'99+':summary.unread}</b>}</span>{open?<LuChevronUp/>:<LuChevronDown/>}</button>{!open&&<p className="chat-collapsed-help">{summary.unread?'Você recebeu novas mensagens.':'Tire uma dúvida sobre este pedido com a pizzaria.'}</p>}
  {open&&<><div className="chat-connection"><span>{loading?'Carregando conversa…':error?'Não foi possível atualizar':updated?'Atualizado às '+clock(updated):'Conectando…'}</span><button className="text-button" type="button" aria-label="Atualizar conversa" onClick={()=>void refresh.current()}><LuRefreshCw size={15}/>Atualizar</button></div>{error&&<p className="form-error chat-error" role="alert">{error}</p>}{older&&<button className="chat-older text-button" type="button" disabled={loadingOlder} onClick={loadOlder}>{loadingOlder?'Carregando…':'Ver mensagens anteriores'}</button>}
  <div className="chat-messages" ref={list} role="log" aria-label="Mensagens do pedido" aria-live="polite" aria-relevant="additions" onScroll={()=>{if(!list.current)return;const bottom=list.current.scrollHeight-list.current.scrollTop-list.current.clientHeight<70;nearBottom.current=bottom;setAtBottom(bottom);if(bottom)void markSeen();}}>{loading&&!messages.length?<div className="chat-empty"><LuLoaderCircle className="spin"/>Carregando…</div>:!messages.length?<div className="chat-empty"><LuMessageCircle size={30}/><b>A conversa começa por aqui</b><span>{audience==='staff'?'Responda às dúvidas do cliente sobre este pedido.':'Envie sua mensagem para o atendimento ou a cozinha.'}</span></div>:messages.map(message=><article className={'chat-message '+(message.mine?'mine':'')} key={message.id}><div className="chat-message-author"><b>{message.mine?'Você':message.author}</b><span>{message.authorRole}</span></div><p>{message.body}</p><footer><time dateTime={message.createdAt} title={new Date(message.createdAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}>{stamp(message.createdAt)}</time>{message.mine&&message.id<=summary.otherReadId&&<span className="chat-read" aria-label={readLabel}><LuCheckCheck size={14}/>{readLabel}</span>}</footer></article>)}</div>
  {!atBottom&&<button type="button" className="chat-jump" onClick={()=>{nearBottom.current=true;setAtBottom(true);if(list.current)list.current.scrollTop=list.current.scrollHeight;void markSeen();}}><LuChevronDown size={15}/>{summary.unread?summary.unread+' mensagens não lidas':'Ir para as mais recentes'}</button>}
  <form className="chat-compose" ref={form} onSubmit={send}><label className="sr-only" htmlFor={'chat-'+orderId+'-'+audience}>Mensagem para {audience==='staff'?'o cliente':'a equipe'}</label><textarea id={'chat-'+orderId+'-'+audience} name="message" rows={2} placeholder={audience==='staff'?'Responder ao cliente…':'Escreva sua mensagem para a equipe…'} value={draft} maxLength={2000} disabled={sending} onChange={e=>setDraft(e.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();form.current?.requestSubmit();}}}/><button type="submit" className="btn primary" disabled={sending||!draft.trim()||loading} aria-label="Enviar mensagem">{sending?<LuLoaderCircle className="spin" size={19}/>:<LuSendHorizontal size={19}/>}</button><small>{draft.length}/2.000 · Enter envia</small></form></>}
  </section>;
}
