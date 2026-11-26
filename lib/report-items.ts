export type ItemSales={
  pizzaQuantity:number;productQuantity:number;pizzaRevenue:number;productRevenue:number;
  pizzasBySize:{sizeName:string;quantity:number;revenue:number}[];
  products:{name:string;category:string;quantity:number;revenue:number}[];
  flavorsBySize:{name:string;sizeName:string;quantityEquivalent:number}[];
};
export type ItemSaleRow={kind?:string|null;sizeName?:string|null;name:string;details:string;category?:string|null;flavors?:string|null;quantity:number;revenue:number};

/** Uses the names frozen at purchase; old orders retain their original description. */
export function aggregateItemSales(rows:ItemSaleRow[],sizeNames:string[]=[]):ItemSales{
  const sizes=new Map<string,{sizeName:string;quantity:number;revenue:number}>();
  for(const name of sizeNames)sizes.set(name,{sizeName:name,quantity:0,revenue:0});
  const products=new Map<string,ItemSales['products'][number]>(),flavors=new Map<string,ItemSales['flavorsBySize'][number]>();
  let pizzaQuantity=0,productQuantity=0,pizzaRevenue=0,productRevenue=0;
  for(const row of rows){
    const quantity=Number(row.quantity),revenue=Number(row.revenue);
    const pizza=row.kind==='pizza'||!row.kind&&row.name.startsWith('Pizza ');
    if(!pizza){
      productQuantity+=quantity;productRevenue+=revenue;
      const category=row.category||row.details||'Produtos',key=JSON.stringify([row.name,category]);
      const item=products.get(key)??{name:row.name,category,quantity:0,revenue:0};
      item.quantity+=quantity;item.revenue+=revenue;products.set(key,item);continue;
    }
    pizzaQuantity+=quantity;pizzaRevenue+=revenue;
    const sizeName=row.sizeName||row.name.slice('Pizza '.length)||'Não informado';
    const size=sizes.get(sizeName)??{sizeName,quantity:0,revenue:0};
    size.quantity+=quantity;size.revenue+=revenue;sizes.set(sizeName,size);
    let portions:{name:string;fraction:number}[]=[];
    if(row.flavors){try{const parsed=JSON.parse(row.flavors);if(Array.isArray(parsed)&&parsed.every(f=>typeof f.name==='string'&&Number.isFinite(f.fraction)&&f.fraction>0))portions=parsed;}catch{}}
    if(!portions.length){
      const names=row.details.split(/\s*·\s*Borda\s/i)[0].split(' / ').map(s=>s.trim()).filter(Boolean);
      portions=(names.length?names:['Não informado']).map(name=>({name,fraction:1/(names.length||1)}));
    }
    for(const portion of portions){
      const key=JSON.stringify([sizeName,portion.name]);
      const flavor=flavors.get(key)??{name:portion.name,sizeName,quantityEquivalent:0};
      flavor.quantityEquivalent+=quantity*portion.fraction;flavors.set(key,flavor);
    }
  }
  return {pizzaQuantity,productQuantity,pizzaRevenue,productRevenue,pizzasBySize:[...sizes.values()],
    products:[...products.values()].sort((a,b)=>b.quantity-a.quantity||a.name.localeCompare(b.name,'pt-BR')),
    flavorsBySize:[...flavors.values()].sort((a,b)=>b.quantityEquivalent-a.quantityEquivalent||a.name.localeCompare(b.name,'pt-BR'))};
}
