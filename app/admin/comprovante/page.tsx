'use client';
import {useEffect,useState} from 'react';
import {api} from '@/lib/client';
import {receiptLines,copyLabels,type ReceiptCopy} from '@/lib/print-domain';
import {ReceiptBody,printPreference,type ReceiptData} from './browser-print';

export default function ReceiptPage(){
  const [kind,setKind]=useState<ReceiptCopy>('receipt');
  const [error,setError]=useState('');
  const [width,setWidth]=useState<58|80>(80);
  const [data,setData]=useState<ReceiptData|null>(null);

  useEffect(()=>{
    const query=new URLSearchParams(window.location.search);
    const id=query.get('id');
    if(!id||!/^[a-f0-9-]{36}$/.test(id)){
      setError('Pedido inválido.');
      return;
    }
    api<ReceiptData>('admin/orders/'+id+'/receipt').then(receipt=>{
      const device=printPreference();
      setWidth(device.target==='browser'?device.width:receipt.width);
      const via=query.get('via');
      if(via==='kitchen'||via==='delivery'&&receipt.order.mode==='delivery')setKind(via);
      setData(receipt);
    }).catch(e=>setError(e.message));
  },[]);

  const lines=data?receiptLines(data.order,data.settings,width,kind):null;
  return <main className={'receipt-document paper-'+width}>
    <div className="receipt-controls">
      <a href="/admin">Voltar ao painel</a>
      <label>Papel<select value={width} disabled={!data} onChange={e=>setWidth(Number(e.target.value) as 58|80)}>
        <option value={80}>80 mm</option><option value={58}>58 mm</option>
      </select></label>
      <label>Via<select value={kind} disabled={!data} onChange={e=>setKind(e.target.value as ReceiptCopy)}>{Object.entries(copyLabels).filter(([id])=>id!=='delivery'||data?.order.mode==='delivery').map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <button disabled={!lines} onClick={()=>window.print()}>Imprimir / PDF</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {!data&&!error&&<p>Carregando pedido.</p>}
    {lines&&<ReceiptBody lines={lines} pixImage={data?.pixImage}/>}
  </main>;
}
