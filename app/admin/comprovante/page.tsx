'use client';
import {useEffect,useState} from 'react';
import {api} from '@/lib/client';
import {receiptLines,type ReceiptOrder} from '@/lib/print-domain';
import type {Settings} from '@/lib/domain';
import './receipt.css';

type ReceiptData={
  order:ReceiptOrder;
  settings:Pick<Settings,'name'|'address'|'phone'>;
  pixImage:string|null;
  width:58|80;
};

export default function ReceiptPage(){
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
      setWidth(receipt.width);
      setData(receipt);
    }).catch(e=>setError(e.message));
  },[]);

  const lines=data?receiptLines(data.order,data.settings,width):null;
  return <main className={'receipt-document paper-'+width}>
    <div className="receipt-controls">
      <a href="/admin">Voltar ao painel</a>
      <label>Papel<select value={width} disabled={!data} onChange={e=>setWidth(Number(e.target.value) as 58|80)}>
        <option value={80}>80 mm</option><option value={58}>58 mm</option>
      </select></label>
      <button disabled={!lines} onClick={()=>window.print()}>Imprimir / PDF</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {!data&&!error&&<p>Carregando pedido.</p>}
    {lines&&<article>
      <img src="/logo-cupom.png" alt="Castelinho"/>
      <div className="receipt-lines">
        {lines.map((line,i)=>line.style==='rule'
          ? <hr key={i}/>
          : <div key={i} className={line.style}>{line.text||'\u00a0'}</div>)}
      </div>
      {data?.pixImage&&<img className="receipt-pix" src={'data:image/png;base64,'+data.pixImage} alt="QR Code do Pix"/>}
    </article>}
  </main>;
}
