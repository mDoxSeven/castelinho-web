'use client';
import {useCallback,useEffect,useState} from 'react';
import {LuRefreshCw} from 'react-icons/lu';
import {api} from '@/lib/client';
import {defaultPrintSettings,printStatusLabels,type PrintSettings} from '@/lib/print-domain';
import {printPreference,savePrintPreference,useBrowserPrint,type PaperWidth} from './browser-print';

type ServerInfo={
  supported:boolean;
  settings:PrintSettings;
  printers:{name:string;offline:boolean}[];
  jobs:{id:string;order_id:number|null;kind:string;status:string;printer:string;created_at:string;error:string}[];
};

export function PrinterSettings({admin,storeName}:{admin:boolean;storeName:string}){
  const [device,setDevice]=useState(printPreference);
  const [server,setServer]=useState<ServerInfo|null>(null);
  const [edits,setEdits]=useState<Partial<PrintSettings>>({});
  const [serverError,setServerError]=useState('');
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const {printView,printLocal}=useBrowserPrint();
  const local=device.target==='browser';
  const draft={...(server?.settings??defaultPrintSettings),...edits};
  const ready=server?.supported&&!serverError;
  const automatic=server?.settings.autoKitchen||server?.settings.autoReceipt;
  const installed=admin?server?.printers.some(p=>p.name===draft.printer):Boolean(server?.settings.printer);
  const removeQueue=admin&&Boolean(server?.settings.printer)&&!draft.printer&&!draft.autoKitchen&&!draft.autoReceipt;
  const load=useCallback(async()=>{
    try{
      const info=await api<ServerInfo>('admin/printing');
      setServer(info);setServerError('');
    }catch(e){setServerError((e as Error).message);}
  },[]);
  useEffect(()=>{
    void load();
    if(local)return;
    const timer=setInterval(load,10000);
    return ()=>clearInterval(timer);
  },[load,local]);
  function clear(){setError('');setNotice('');}
  function patch(change:Partial<PrintSettings>){clear();setEdits(previous=>({...previous,...change}));}
  async function save(){
    clear();setBusy(true);
    try{
      if(!local&&admin){
        const {enabledSince,...payload}=draft;
        await api('admin/printing',{method:'PUT',body:JSON.stringify(payload)});
        await load();setEdits({});
      }
      const preference=!local&&removeQueue?{...device,target:'browser' as const}:device;
      savePrintPreference(preference);
      setDevice(preference);
      setNotice(preference.target==='browser'?'Impressão pelo navegador salva neste dispositivo.':'Impressão pelo servidor selecionada neste dispositivo.');
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  async function test(){
    clear();setBusy(true);
    try{
      if(local){
        await printLocal({width:device.width,lines:[
          {text:storeName,style:'heading'},{text:'TESTE DE IMPRESSÃO',style:'heading'},
          {text:'Papel de '+device.width+' mm',style:'center'},{text:'',style:'rule'},
          {text:'Confira as duas margens.',style:'center'},
          {text:'|'+('-'.repeat(device.width===80?46:30))+'|'},
          {text:new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),style:'center'},
        ]});
        setNotice('Confira se as duas pontas da linha saíram no papel.');
      }else{
        await api('admin/printing/test',{method:'POST',body:'{}'});
        setNotice('Teste colocado na fila do servidor. Confira a impressora.');await load();
      }
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <>
    <section className="panel form-panel full-span">
      <div className="panel-heading">
        <div><h2>Impressora da pizzaria</h2><p>Escolha onde imprimir os cupons deste dispositivo.</p></div>
        {!local&&<button className="text-button" disabled={busy} onClick={load}><LuRefreshCw/>Atualizar</button>}
      </div>
      <div className="form-panel-content">
        <label>Onde imprimir<select disabled={busy} value={device.target} onChange={e=>{
          clear();setDevice({...device,target:e.target.value==='server'?'server':'browser'});
        }}>
          <option value="browser">Neste dispositivo pelo navegador</option>
          <option value="server">No Windows do servidor</option>
        </select></label>
        {local?<p>Use esta opção se a impressora do PDV está conectada ao computador que abriu o site. No Chrome, escolha a impressora em <b>Destino</b>, confira a largura do papel e desative os cabeçalhos e rodapés. Cada impressão precisa da sua confirmação.</p>:<>
          {serverError?<p className="notice error" role="alert">Não foi possível consultar a fila do servidor. {serverError} Tente atualizar ou use a opção pelo navegador.</p>
            :!server?<p>Consultando o Windows do servidor…</p>
            :!server.supported?<p className="notice">O servidor não usa Windows. Selecione a opção pelo navegador.</p>
            :admin?<><label>Impressora do Windows<select disabled={busy} value={draft.printer} onChange={e=>patch({printer:e.target.value})}>
              <option value="">Selecione uma impressora</option>
              {draft.printer&&!server.printers.some(p=>p.name===draft.printer)&&<option value={draft.printer}>{draft.printer} — indisponível</option>}
              {server.printers.map(p=><option key={p.name} value={p.name}>{p.name}{p.offline?' — offline':''}</option>)}
            </select></label>
            <p>{server.printers.length?'A lista mostra apenas as impressoras instaladas no computador que hospeda o site.':'Nenhuma impressora instalada no Windows do servidor. Se ela estiver em outro computador, imprima pelo navegador desse computador.'}</p></>
            :<p>Impressora do servidor <b>{server.settings.printer||'ainda não configurada pelo administrador'}</b></p>}
        </>}
        {(local||admin&&ready)&&<label>Largura do papel<select disabled={busy} value={local?device.width:draft.width} onChange={e=>{
          const width=Number(e.target.value) as PaperWidth;
          clear();if(local)setDevice({...device,width});else patch({width});
        }}><option value={80}>80 mm</option><option value={58}>58 mm</option></select></label>}
        {!local&&ready&&admin&&<>
          <label>Impressão automática do cupom<select disabled={busy} value={draft.autoKitchen?draft.kitchenTrigger:draft.autoReceipt?'completed':'off'} onChange={e=>{
            const when=e.target.value;
            patch({autoKitchen:when==='received'||when==='confirmed',autoReceipt:when==='completed',kitchenTrigger:when==='confirmed'?'confirmed':'received'});
          }}>
            <option value="off">Desativada</option><option value="received">Ao receber o pedido</option>
            <option value="confirmed">Ao iniciar o preparo</option><option value="completed">Ao concluir o pedido</option>
          </select><small>Um cupom automático por pedido. Na entrega, aguarda a confirmação da forma de pagamento.</small></label>
          <p>A configuração do servidor vale para toda a loja. Salve antes do teste. O automático atende pedidos novos a partir da ativação e funciona com o painel fechado enquanto o servidor estiver ligado.</p>
        </>}
        {local&&automatic&&<p className="notice">A impressão automática no servidor continua ativa. Confira a fila antes de imprimir outra via.</p>}
        {local&&serverError&&<p className="notice">Não foi possível conferir a fila automática do servidor. Você ainda pode imprimir pelo navegador.</p>}
        <div className="operation-buttons">
          <button className="btn primary" disabled={busy||!local&&(!ready||!installed&&!removeQueue)} onClick={save}>Salvar impressão</button>
          {(local||admin)&&<button className="btn secondary" disabled={busy||!local&&(!ready||!installed||Object.keys(edits).length>0)} onClick={test}>Imprimir teste</button>}
        </div>
        {error&&<p className="notice error" role="alert">{error}</p>}
        {notice&&<p className="notice success" role="status">{notice}</p>}
      </div>
      {printView}
    </section>
    {!local&&server&&<section className="panel full-span">
      <div className="panel-heading"><div><h2>Histórico de impressão do servidor</h2><p>“Enviado ao Windows” confirma o envio à fila. Confira a impressora antes de reenviar.</p></div></div>
      <div className="table-wrap"><table><thead><tr><th>Pedido</th><th>Via</th><th>Situação</th><th>Impressora / horário</th></tr></thead>
        <tbody>{server.jobs.map(job=><tr key={job.id}>
          <td>{job.order_id?'#'+job.order_id:'Teste'}</td>
          <td>{job.kind==='kitchen'?'Cozinha':job.kind==='receipt'?'Cupom':job.kind==='delivery'?'Entregador':'Teste'}</td>
          <td><b>{printStatusLabels[job.status]??job.status}</b>{job.error&&<small className="form-error">{job.error}</small>}</td>
          <td>{job.printer}<small>{new Date(job.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></td>
        </tr>)}</tbody>
      </table></div>
      {server.jobs.length===0&&<p className="quiet-empty">Nenhuma impressão enviada.</p>}
    </section>}
  </>;
}
