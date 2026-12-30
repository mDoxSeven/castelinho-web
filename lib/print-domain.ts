import {z} from 'zod';
import {customerNote} from './order-location';
import {formatMoney,orderStatusLabel,paymentLabels,type Settings} from './domain';
export const printSettingsSchema=z.object({printer:z.string().trim().max(240),width:z.union([z.literal(58),z.literal(80)]),autoKitchen:z.boolean(),autoReceipt:z.boolean(),kitchenTrigger:z.enum(['received','confirmed'])}).strict();
export const defaultPrintSettings:z.infer<typeof printSettingsSchema>={printer:'',width:80,autoKitchen:false,autoReceipt:false,kitchenTrigger:'received'};
export type PrintSettings=z.infer<typeof printSettingsSchema>&{enabledSince?:string};
export type ReceiptOrder={id:number;created_at:string;name:string;phone?:string;address?:string;neighborhood?:string;mode:string;note:string;status:string;payment_method?:string;payment_status?:string;subtotal?:number;delivery_fee?:number;total?:number;cash_tendered?:number|null;items:{name:string;details:string;quantity:number;total?:number;sizeName?:string;flavors?:{name:string;fraction:number}[]}[]};
export type ReceiptLine={text:string;style?:'center'|'heading'|'pizza-size'|'strong'|'rule'};
export function receiptNeedsPaymentConfirmation(order:{mode:string;status:string;payment_status?:string;delivery_payment_confirmed?:number}){
  return order.mode==='delivery'&&order.status!=='cancelled'&&order.payment_status!=='paid'&&!order.delivery_payment_confirmed;
}
export function printablePixImage(order:{status?:unknown;payment_method?:unknown;payment_status?:unknown;payment_data?:unknown}){
  if(order.status==='cancelled'||order.payment_method!=='pix'||order.payment_status!=='pending'||typeof order.payment_data!=='string')return null;
  try{
    const {image,expiresAt}=JSON.parse(order.payment_data);
    return typeof image==='string'&&image.length<=250000&&/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(image)
      &&Date.parse(expiresAt)>Date.now()?image:null;
  }catch{return null;}
}
export const printStatusLabels:Record<string,string>={pending:'Na fila',sending:'Enviando — confira a impressora',sent:'Enviado ao Windows',cancelled:'Cancelada — pedido cancelado',failed:'Falhou — confira antes de repetir'};
const receiptText=(value:unknown)=>String(value??'').normalize('NFC').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g,'');
export const copyLabels={receipt:'Via do cliente',kitchen:'Via da cozinha',delivery:'Via do entregador'};
export type ReceiptCopy=keyof typeof copyLabels;
export function receiptLines(order:ReceiptOrder,settings:Pick<Settings,'name'|'address'|'phone'>,width:58|80,copy:ReceiptCopy='receipt'){
  const columns=width===58?32:48;const lines:ReceiptLine[]=[];
  function line(value:unknown='',style?:ReceiptLine['style']){
    for(const paragraph of receiptText(value).split('\n')){
      let rest=paragraph;
      while(rest.length>columns){
        const at=rest.lastIndexOf(' ',columns);const cut=at>0?at:columns;
        lines.push({text:rest.slice(0,cut),style});rest=rest.slice(cut).trimStart();
      }
      lines.push({text:rest,style});
    }
  }
  const rule=()=>line('','rule');
  function amount(label:string,value:number,style?:ReceiptLine['style']){
    const formatted=formatMoney(value);
    const spacing=columns-label.length-formatted.length;
    if(spacing<1){line(label,style);line(formatted,style);}
    else line(label+' '.repeat(spacing)+formatted,style);
  }
  const delivery=order.mode==='delivery';
  const paid=order.payment_status==='paid';
  const pending=order.payment_status==='pending'&&order.status!=='cancelled';
  const total=order.total??0;
  line(settings.name,'heading');
  line(copyLabels[copy].toLocaleUpperCase('pt-BR'),'center');
  line('PEDIDO #'+String(order.id).padStart(4,'0'),'heading');
  line(new Date(order.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),'center');
  line((delivery?'ENTREGA':'RETIRADA')+' · '+orderStatusLabel(order.status,order.mode),'center');
  rule();
  line('Cliente: '+order.name);
  if(order.phone)line('Telefone: '+order.phone);
  if(delivery){
    line('ENDEREÇO DE ENTREGA','strong');
    const address=order.address??'';
    const referenceMarker=' · Referência: ';
    const marker=address.lastIndexOf(referenceMarker);
    line(marker<0?address:address.slice(0,marker));
    if(order.neighborhood)line('Bairro: '+order.neighborhood);
    if(marker>=0)line('REF: '+address.slice(marker+referenceMarker.length),'strong');
  }
  rule();
  const pizzas:ReceiptOrder['items']=[];
  const drinks=new Map<string,ReceiptOrder['items'][number]>();
  for(const item of order.items){
    if(item.sizeName||/^Pizza\s+/i.test(item.name)){pizzas.push(item);continue;}
    const key=JSON.stringify([item.name,item.details,item.total==null?null:item.total/item.quantity]);
    const previous=drinks.get(key);
    if(!previous)drinks.set(key,{...item});
    else{
      previous.quantity+=item.quantity;
      if(previous.total!=null)previous.total+=item.total??0;
    }
  }
  let free=0,promo=0;
  for(const item of [...pizzas,...drinks.values()]){
    const size=item.sizeName??(/^Pizza\s+(.+)$/i.exec(item.name)?.[1]);
    if(size){
      line(size.toLocaleUpperCase('pt-BR'),'pizza-size');
      if(item.quantity>1)line(item.quantity+'x Pizza','strong');
      const [flavorDetails,border]=item.details.split(' · Borda ');
      if(item.flavors?.length){
        for(const flavor of item.flavors)line((item.flavors.length>1?'1/'+item.flavors.length+' ':'')+flavor.name);
      }else{
        const names=flavorDetails.split(' / ').filter(Boolean);
        for(const name of names)line((names.length>1?'1/'+names.length+' ':'')+name);
      }
      if(border)line('Borda: '+border,'strong');
    }else{
      line(item.quantity+'x '+item.name);
      if(item.details==='Cortesia da pizzaria'){free+=item.quantity;line('BRINDE - GRÁTIS','strong');}
      else if(item.details.startsWith('Promoção · Troca')){promo+=item.quantity;line('BEBIDA PROMOCIONAL','strong');}
      else if(item.details&&item.details!=='Bebidas')line(item.details);
    }
    if(item.total!=null)amount('Valor',item.total);
    rule();
  }
  if(free)line('TOTAL DE REFRIS GRÁTIS: '+free,'strong');
  if(promo)line('TOTAL DE REFRIS PROMO: '+promo,'strong');
  const note=customerNote(order.note);
  if(note){line('OBSERVAÇÕES','strong');line(note);rule();}
  amount('Itens',order.subtotal??0);
  if(delivery)amount('Taxa de entrega',order.delivery_fee??0);
  if(order.payment_method==='credit')amount('Crédito +5%',total-(order.subtotal??0)-(order.delivery_fee??0));
  amount('TOTAL DO PEDIDO',total,'strong');
  line('Pagamento: '+(paymentLabels[order.payment_method??'']??'A confirmar'));
  if(delivery&&(pending||paid))amount('A RECEBER NA ENTREGA',paid?0:total,'strong');
  if(delivery&&order.payment_method==='cash'&&pending){
    if(order.cash_tendered!=null&&order.cash_tendered>total){
      amount('Cliente paga com',order.cash_tendered);
      amount('LEVAR TROCO',order.cash_tendered-total,'strong');
    }else line('DINHEIRO SEM TROCO');
  }
  if(paid)line(order.payment_method==='pix'?'PAGO ONLINE PELO SITE':'PAGAMENTO RECEBIDO','strong');
  else if(pending)line('PAGAMENTO PENDENTE');
  rule();
  if(settings.address)line(settings.address,'center');
  if(settings.phone)line(settings.phone,'center');
  line('Obrigado pela preferência!','center');
  line('SEM VALOR FISCAL','center');
  return lines;
}
