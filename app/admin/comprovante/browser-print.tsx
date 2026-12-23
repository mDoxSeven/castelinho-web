'use client';
import {useRef,useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import type {ReceiptLine,ReceiptOrder} from '@/lib/print-domain';
import type {Settings} from '@/lib/domain';
import './receipt.css';

export type PaperWidth=58|80;
export type ReceiptData={
  order:ReceiptOrder;
  settings:Pick<Settings,'name'|'address'|'phone'>;
  pixImage:string|null;
  width:PaperWidth;
};
type DevicePreference={target:'browser'|'server';width:PaperWidth};
const preferenceKey='castelinho-print-device';
export function printPreference():DevicePreference{
  try{
    const value=JSON.parse(localStorage.getItem(preferenceKey)??'null');
    return {target:value?.target==='server'?'server':'browser',width:value?.width===58?58:80};
  }catch{return {target:'browser',width:80};}
}
export function savePrintPreference(value:DevicePreference){
  try{localStorage.setItem(preferenceKey,JSON.stringify(value));}
  catch{throw Error('O navegador bloqueou o armazenamento. Permita salvar dados deste site e tente de novo.');}
}

type ReceiptContent={lines:ReceiptLine[];pixImage?:string|null};
export function ReceiptBody({lines,pixImage}:ReceiptContent){
  return <article>
    <img src="/logo-cupom.png" alt="Castelinho"/>
    <div className="receipt-lines">
      {lines.map((line,i)=>line.style==='rule'
        ? <hr key={i}/>
        : <div key={i} className={(line.style??'')+(line.text.length>40?' long-line':'')}>{line.text||'\u00a0'}</div>)}
    </div>
    {pixImage&&<img className="receipt-pix" src={'data:image/png;base64,'+pixImage} alt="QR Code do Pix"/>}
  </article>;
}

// O cupom fica fora da janela do pedido. Na impressão, só ele aparece no papel.
export function useBrowserPrint(){
  const [job,setJob]=useState<(ReceiptContent&{width:PaperWidth})|null>(null);
  const documentRef=useRef<HTMLDivElement>(null);
  async function printLocal(content:ReceiptContent&{width:PaperWidth}){
    if(typeof window.print!=='function')throw Error('Abra o site no Chrome para imprimir neste dispositivo.');
    flushSync(()=>setJob(content));
    const receipt=documentRef.current;
    if(!receipt)return;
    try{
      await Promise.all(Array.from(receipt.querySelectorAll('img'),image=>image.decode().catch(()=>{
        if(image.classList.contains('receipt-pix'))throw Error('Não foi possível carregar o código Pix. Tente novamente.');
      })));
      if(!receipt.isConnected)return;
      document.body.classList.add('printing-local-receipt');
      window.print();
    }finally{
      document.body.classList.remove('printing-local-receipt');
      setJob(null);
    }
  }
  const printView=job&&createPortal(<div className={'local-receipt receipt-document paper-'+job.width} ref={documentRef}>
    <ReceiptBody lines={job.lines} pixImage={job.pixImage}/>
  </div>,document.body);
  return {printLocal,printView};
}
