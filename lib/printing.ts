import {execFile} from 'node:child_process';
import {resolve} from 'node:path';
import {rawDatabase} from './database';
import {config,getSettings,HttpError} from './server';
import {defaultPrintSettings,receiptLines,receiptNeedsPaymentConfirmation,printablePixImage,type PrintSettings,type ReceiptLine,type ReceiptOrder} from './print-domain';

export const getPrintSettings=()=>config<PrintSettings>('printing',defaultPrintSettings);
function windowsPrinter(action:'list'|'print',payload?:unknown):Promise<any>{
  if(process.platform!=='win32')return action==='list'?Promise.resolve([]):Promise.reject(new HttpError(409,'A impressão direta precisa do servidor no Windows da pizzaria. Use a via pelo navegador.'));
  return new Promise((resolveResult,reject)=>{
    const child=execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve('scripts/windows-printer.ps1'),'-Action',action],{windowsHide:true,timeout:25000,maxBuffer:1024*1024,encoding:'utf8'},(error,stdout)=>{
      if(error)return reject(new Error('Não foi possível enviar à fila do Windows. Confira a impressora e o serviço de impressão.'));
      try{resolveResult(JSON.parse(stdout.replace(/^\uFEFF/,'')));}catch{reject(new Error('O Windows retornou uma resposta de impressão inválida.'));}
    });child.stdin?.end(payload?JSON.stringify(payload):'');
  });
}
export async function listPrinters(){const result=await windowsPrinter('list');return Array.isArray(result)?result:result?[result]:[];}
export function enqueuePrint(orderId:number|null,kind:'receipt'|'kitchen'|'delivery'|'test',settings:PrintSettings,automaticKey:string|null=null){
  if(!settings.printer)throw new HttpError(409,'Selecione e salve uma impressora em Operação e impressão.');
  const id=crypto.randomUUID(),now=new Date().toISOString();
  rawDatabase().prepare('INSERT INTO print_jobs(id,order_id,kind,automatic_key,printer,width,status,created_at,updated_at) VALUES(?,?,?,?,?,?,\'pending\',?,?) ON CONFLICT(automatic_key) DO NOTHING').run(id,orderId,kind,automaticKey,settings.printer,settings.width,now,now);
  return id;
}
export async function queueAutomaticPrints(){
  const settings=await getPrintSettings();if(!settings.printer||!settings.enabledSince||!settings.autoKitchen&&!settings.autoReceipt)return;
  const db=rawDatabase();
  const orders=db.prepare(`SELECT id,status,mode,payment_status,delivery_payment_confirmed FROM orders
    WHERE status NOT IN ('cancelled','awaiting_payment') AND (created_at>=? OR paid_at>=?)
      AND (payment_method<>'pix' OR payment_status='paid')
      AND NOT EXISTS (SELECT 1 FROM print_jobs WHERE automatic_key IN ('cupom:'||orders.id,'kitchen:'||orders.id,'receipt:'||orders.id))`
  ).all(settings.enabledSince,settings.enabledSince) as {id:number;status:string;mode:string;payment_status:string;delivery_payment_confirmed:number}[];
  for(const o of orders){
    if(receiptNeedsPaymentConfirmation(o))continue;
    const early=settings.autoKitchen&&(settings.kitchenTrigger==='received'||['preparing','ready','out_for_delivery','completed'].includes(o.status));
    if(early||settings.autoReceipt&&o.status==='completed')enqueuePrint(o.id,'receipt',settings,'cupom:'+o.id);
  }
}
export async function processPrintQueue(print=windowsPrinter){
  const db=rawDatabase();const row=db.prepare("UPDATE print_jobs SET status='sending',updated_at=? WHERE id=(SELECT id FROM print_jobs WHERE status='pending' ORDER BY created_at,id LIMIT 1) AND status='pending' RETURNING *").get(new Date().toISOString()) as {id:string;order_id:number|null;kind:string;automatic_key:string|null;printer:string;width:58|80}|undefined;
  if(!row)return;
  try{
    const settings=await getSettings();let lines:ReceiptLine[];let pixImage:string|null=null;
    if(row.kind==='test')lines=[
      {text:settings.name,style:'heading'},{text:'TESTE DE IMPRESSÃO',style:'center'},{text:'',style:'rule'},
      {text:'Impressora conectada ao Castelinho.'},{text:new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),style:'center'},
    ];
    else{
      const order=db.prepare('SELECT * FROM orders WHERE id=?').get(row.order_id) as unknown as (Omit<ReceiptOrder,'items'>&{items:string;payment_data:string|null;delivery_payment_confirmed:number})|undefined;
      if(!order)throw new Error('Pedido não encontrado.');
      if(row.automatic_key!==null&&order.status==='cancelled'){
        db.prepare("UPDATE print_jobs SET status='cancelled',error='',updated_at=? WHERE id=?").run(new Date().toISOString(),row.id);
        return;
      }
      if(receiptNeedsPaymentConfirmation(order))throw new Error('Confirme a forma de pagamento antes de imprimir a entrega.');
      lines=receiptLines({...order,items:JSON.parse(order.items)},settings,row.width,row.kind==='kitchen'||row.kind==='delivery'?row.kind:'receipt');
      if(row.kind!=='kitchen')pixImage=printablePixImage(order);
    }
    await print('print',{printer:row.printer,lines,width:row.width,logo:resolve('public/logo-cupom.png'),pixImage});
    db.prepare("UPDATE print_jobs SET status='sent',error='',updated_at=? WHERE id=?").run(new Date().toISOString(),row.id);
  }catch(error){db.prepare("UPDATE print_jobs SET status='failed',error=?,updated_at=? WHERE id=?").run(error instanceof Error?error.message:'Falha de impressão.',new Date().toISOString(),row.id);}
}
const worker=globalThis as typeof globalThis&{castelinhoPrintTimer?:ReturnType<typeof setInterval>};
export function startPrintWorker(){
  if(worker.castelinhoPrintTimer)return;
  let running=false;
  worker.castelinhoPrintTimer=setInterval(async()=>{if(running)return;running=true;try{await queueAutomaticPrints();await processPrintQueue();}catch{console.error('print_worker_failed');}finally{running=false;}},3000);
  worker.castelinhoPrintTimer.unref();
}
export function recentPrintJobs(kitchen=false){return rawDatabase().prepare('SELECT id,order_id,kind,printer,status,error,created_at FROM print_jobs'+(kitchen?" WHERE kind='kitchen'":'')+' ORDER BY created_at DESC,id DESC LIMIT 30').all();}
