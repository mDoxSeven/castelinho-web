import { z } from 'zod';
import originalMenu from './menu.json';

const money = z.number().int().min(0).max(1000000);
const label = z.string().trim().min(1).max(120);
const identified = {id:z.string().regex(/^[a-zA-Z0-9-]{1,80}$/),name:label,active:z.boolean()};
export const catalogSchema = z.object({
  drinkPromo:z.boolean().optional(),
  welcomeOfferEnabled:z.boolean().optional(),
  pizzaPricing:z.enum(['proporcional','maior_valor','media_aritmetica']).default('proporcional'),
  borderPricing:z.enum(['por_pizza','por_sabor']).default('por_pizza'),
  flavors:z.array(z.object({...identified,description:z.string().max(600),premiumExtra:money,category:z.enum(['Salgadas','Doces'])})).min(1).max(300),
  sizes:z.array(z.object({...identified,price:money.refine(v=>v>0),slices:z.number().int().min(1).max(30),maxFlavors:z.number().int().min(1).max(6)})).min(1).max(12),
  borders:z.array(z.object({...identified,price:money.nullable()})).max(40),
  products:z.array(z.object({...identified,price:money.refine(v=>v>0),category:label})).max(400),
}).superRefine((c,ctx)=>{
  for(const list of [c.flavors,c.sizes,c.borders,c.products]) if(new Set(list.map(v=>v.id)).size!==list.length)ctx.addIssue({code:'custom',message:'Há códigos duplicados no cardápio.'});
  if(c.borders.some(b=>b.active&&b.price===null))ctx.addIssue({code:'custom',message:'Defina o preço antes de ativar uma borda.'});
  if(c.flavors.some(f=>f.active)&&!c.sizes.some(s=>s.active))ctx.addIssue({code:'custom',message:'Mantenha pelo menos um tamanho ativo para oferecer pizzas.'});
});
export type Catalog = z.infer<typeof catalogSchema>;
export const defaultCatalog = catalogSchema.parse(originalMenu);
export const promotionSchema=z.object({
  active:z.boolean(),
  title:z.string().trim().max(70),
  description:z.string().trim().max(160),
}).strict().refine(promotion=>!promotion.active||promotion.title.length>0,{
  path:['title'],message:'Escreva um título para publicar a promoção.',
});
export type Promotion=z.infer<typeof promotionSchema>;
export const emptyPromotion:Promotion={active:false,title:'',description:''};
export const settingsSchema = z.object({
  name:label,address:z.string().trim().max(300),phone:z.string().trim().max(30),instagram:z.string().max(120),
  acceptingOrders:z.boolean(),pickupEnabled:z.boolean(),cashEnabled:z.boolean(),pixEnabled:z.boolean(),
  openingMode:z.enum(['schedule','open','closed']).optional(),
  minimumOrder:money,estimatedMinutes:z.number().int().min(10).max(180),
  // Each day uses local Sao Paulo time. An empty schedule means manual opening.
  hours:z.array(z.object({day:z.number().int().min(0).max(6),open:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),close:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)})).max(14),
  zones:z.array(z.object({id:z.string().regex(/^[a-zA-Z0-9-]{1,80}$/),name:label,fee:money,active:z.boolean()})).max(150),
}).superRefine((s,ctx)=>{
  const names=s.zones.map(z=>z.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
  if(new Set(names).size!==names.length||new Set(s.zones.map(z=>z.id)).size!==s.zones.length)ctx.addIssue({code:'custom',message:'Os bairros precisam ter nomes e códigos únicos.'});
  if(s.acceptingOrders&&!s.address)ctx.addIssue({code:'custom',message:'Informe o endereço da pizzaria antes de receber pedidos.'});
  if(s.hours.some(h=>h.open===h.close))ctx.addIssue({code:'custom',message:'Os horários de abertura e fechamento precisam ser diferentes.'});
  if(s.acceptingOrders&&!s.cashEnabled&&!s.pixEnabled)ctx.addIssue({code:'custom',message:'Escolha uma forma de pagamento antes de abrir a loja.'});
});
export type Settings=z.infer<typeof settingsSchema>;
export const defaultSettings:Settings={name:'Pizzaria Castelinho',address:'Rua Francisco Severo, Itabaininha',phone:'(79) 99968-4401',instagram:'',acceptingOrders:false,pickupEnabled:true,cashEnabled:true,pixEnabled:false,minimumOrder:0,estimatedMinutes:50,hours:[],zones:[]};
export const MAX_PIZZA_QUANTITY=20;
export const MAX_ORDER_QUANTITY=60;
export const cartItemSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('pizza'),sizeId:z.string().max(80),flavorIds:z.array(z.string().max(80)).min(1).max(6),borderId:z.string().max(80).nullable(),quantity:z.number().int().min(1).max(MAX_PIZZA_QUANTITY)}),
  z.object({kind:z.literal('product'),productId:z.string().max(80),quantity:z.number().int().min(1).max(MAX_ORDER_QUANTITY)})
]);
export type CartItem=z.infer<typeof cartItemSchema>;
export type PricedItem={name:string;details:string;quantity:number;unitPrice:number;total:number;kind?:'pizza'|'product';sizeId?:string;sizeName?:string;flavors?:{id:string;name:string;fraction:number}[];productId?:string;category?:string};
export const promoChoice=z.enum(['guarana','coca','sem']);
export type PromoChoice=z.infer<typeof promoChoice>;
export function promoDrinks(catalog:Catalog){
  const find=(pattern:RegExp)=>catalog.drinkPromo===false?undefined:catalog.products.find(p=>p.active&&pattern.test(p.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()));
  return {guarana:find(/^guarana +1 *(litro|l)$/i),coca:find(/^coca[- ]?cola +1 *(litro|l)$/i)};
}
// Valores em centavos. Os IDs permanecem estáveis mesmo se o nome mudar.
export const sizeExtras = new Map([
  ['pequena',{whole:1500, mixed:1000}],
  ['media',{whole:2000, mixed:1500}],
  ['grande',{whole:3000, mixed:2000}],
]);
export function pizzaPricingHint(catalog:Catalog,sizeId?:string){
  const extra=sizeExtras.get(sizeId??'');
  if(extra)return 'Sabor especial: +'+formatMoney(extra.whole)+' na inteira ou +'+formatMoney(extra.mixed)+' por sabor especial na pizza mista.';
  if(catalog.pizzaPricing==='maior_valor')return 'Ao misturar sabores, você paga o preço inteiro do sabor mais caro.';
  if(catalog.pizzaPricing==='media_aritmetica')return 'O preço é a média dos valores dos sabores escolhidos.';
  return 'Cada sabor é cobrado pela sua parte da pizza.';
}
export function pizzaFlavorPrice(size:Catalog['sizes'][number],flavor:Catalog['flavors'][number]){
  const extra=sizeExtras.get(size.id);
  return size.price+(extra&&flavor.premiumExtra>0?extra.whole:flavor.premiumExtra);
}
export function pizzaBorderPrice(catalog:Catalog,border:Catalog['borders'][number]|null|undefined,flavorCount:number){
  return (border?.price??0)*(catalog.borderPricing==='por_sabor'?Math.max(1,flavorCount):1);
}
function pizzaMixPrice(catalog:Catalog,prices:number[]){
  if(catalog.pizzaPricing==='maior_valor')return Math.max(...prices);
  // Como as frações são iguais, a soma proporcional e a média coincidem.
  // Arredonde uma única vez por pizza para não perder centavos nas divisões.
  return Math.round(prices.reduce((sum,price)=>sum+price,0)/prices.length);
}
export function priceCart(items:CartItem[],catalog:Catalog,drink:PromoChoice='sem'):{items:PricedItem[];subtotal:number}{
  if(!items.length||items.length>40)throw new Error('Sua sacola deve ter de 1 a 40 itens.');
  let count=0;
  const priced:PricedItem[]=items.map(item=>{
    count+=item.quantity;
    if(item.kind==='product'){
      const product=catalog.products.find(p=>p.id===item.productId&&p.active);
      if(!product)throw new Error('Uma bebida ficou indisponível. Atualize o cardápio.');
      return {kind:'product' as const,productId:product.id,category:product.category,name:product.name,details:product.category,quantity:item.quantity,unitPrice:product.price,total:product.price*item.quantity};
    }
    const size=catalog.sizes.find(s=>s.id===item.sizeId&&s.active);
    if(!size||!item.flavorIds.length||item.flavorIds.length>size.maxFlavors||new Set(item.flavorIds).size!==item.flavorIds.length)throw new Error('Confira o tamanho e a quantidade de sabores.');
    const flavors=item.flavorIds.map(id=>catalog.flavors.find(f=>f.id===id&&f.active));
    if(flavors.some(f=>!f))throw new Error('Um sabor ficou indisponível. Atualize o cardápio.');
    const border=item.borderId?catalog.borders.find(b=>b.id===item.borderId&&b.active&&b.price!==null):null;
    if(item.borderId&&!border)throw new Error('Essa borda ainda não está disponível.');
    const extra=sizeExtras.get(size.id);
    const specials=flavors.filter(f=>f!.premiumExtra>0).length;
    // O divisor de custo não altera as frações físicas usadas no relatório.
    const pizzaPrice=extra
      ? size.price+specials*(flavors.length===1?extra.whole:extra.mixed)
      : pizzaMixPrice(catalog,flavors.map(f=>pizzaFlavorPrice(size,f!)));
    const unitPrice=pizzaPrice+pizzaBorderPrice(catalog,border,flavors.length);
    return {kind:'pizza' as const,sizeId:size.id,sizeName:size.name,flavors:flavors.map(f=>({id:f!.id,name:f!.name,fraction:1/flavors.length})),name:`Pizza ${size.name}`,details:flavors.map(f=>f!.name).join(' / ')+(border?` · Borda ${border.name}`:''),quantity:item.quantity,unitPrice,total:unitPrice*item.quantity};
  });
  if(count>MAX_ORDER_QUANTITY)throw new Error('Para pedidos acima de 60 unidades, fale com a pizzaria.');
  if(drink!=='sem'){
    const product=promoDrinks(catalog)[drink];
    if(!product||!items.some(i=>i.kind==='pizza'))throw new Error('Bebida promocional indisponível. Atualize a sacola.');
    const price=drink==='coca'?300:0;
    priced.push({kind:'product',productId:product.id,name:product.name,category:product.category,quantity:1,unitPrice:price,total:price,details:price?'Promoção · Troca do Guaraná por Coca-Cola':'Cortesia da pizzaria'});
  }
  return {items:priced,subtotal:priced.reduce((sum,item)=>sum+item.total,0)};
}
export function isOpen(settings:Settings,now=new Date()):boolean{
  if(!settings.acceptingOrders)return false;
  if(settings.openingMode==='closed')return false;
  if(settings.openingMode==='open')return true;
  if(!settings.hours.length)return true;
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const val=(key:string)=>parts.find(p=>p.type===key)?.value??'';
  const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(val('weekday'));
  const time=val('hour')+':'+val('minute');
  return settings.hours.some(h=>h.open<h.close?h.day===day&&time>=h.open&&time<h.close:(h.day===day&&time>=h.open)||((h.day+1)%7===day&&time<h.close));
}
export const statuses:Record<string,string>={awaiting_payment:'Aguardando Pix',received:'Recebido',preparing:'Em preparo',ready:'Pronto',out_for_delivery:'Enviado',completed:'Entregue',cancelled:'Cancelado'};
export function orderSteps(mode:string){
  return mode==='pickup'?['received','preparing','ready','completed']:['received','preparing','out_for_delivery','completed'];
}
// Pedidos anteriores ao fluxo simplificado mantêm os registros originais.
export function orderStage(status:string,mode?:string){
  if(status==='confirmed')return 'received';
  if(status==='ready'&&mode==='delivery')return 'preparing';
  return status;
}
export function orderStatusLabel(status:string,mode?:string){
  return statuses[orderStage(status,mode)]??status;
}
export function nextOrderStatuses(status:string,mode:string):string[]{
  if(status==='awaiting_payment')return ['cancelled'];
  const steps=orderSteps(mode);
  const index=steps.indexOf(orderStage(status,mode));
  return index<0||index===steps.length-1?[]:[steps[index+1],'cancelled'];
}
export const paymentLabels:Record<string,string>={cash:'Dinheiro',pix:'Pix',credit:'Cartão de crédito',debit:'Cartão de débito'};
export const creditSurcharge=(subtotalWithDelivery:number)=>Math.round(subtotalWithDelivery*5/100);
export const formatMoney=(value:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
