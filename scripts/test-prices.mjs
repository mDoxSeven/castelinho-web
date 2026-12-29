import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';

await mkdir('outputs/tests',{recursive:true});
const outfile=resolve('outputs/tests/prices.mjs');
await build({entryPoints:['lib/domain.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outfile});
const {catalogSchema,priceCart,pizzaFlavorPrice,pizzaBorderPrice,pizzaPricingHint}=await import(pathToFileURL(outfile).href);
const catalog={
  sizes:[{id:'p',name:'Pequena',price:5000,active:true,maxFlavors:4,slices:8}],
  flavors:[0,4000,1001,1].map((premiumExtra,i)=>({id:'f'+i,name:'Sabor '+i,active:true,premiumExtra,category:'Salgadas',description:''})),
  borders:[{id:'queijo',name:'Queijo',active:true,price:800}],
  products:[],
};
const quote=(flavorIds,options={},extra={})=>priceCart([{
  kind:'pizza',sizeId:'p',flavorIds,borderId:null,quantity:1,...extra,
}],catalogSchema.parse({...catalog,...options})).items[0];

test('o catálogo aceita e preserva as regras de preço do PDV e rejeita valores desconhecidos',()=>{
  const selected={pizzaPricing:'proporcional',borderPricing:'por_sabor'};
  assert.deepEqual(catalogSchema.parse({...catalog,...selected}),{...catalog,...selected});
  assert.equal(catalogSchema.safeParse({...catalog,pizzaPricing:'errada'}).success,false);
  assert.equal(catalogSchema.safeParse({...catalog,borderPricing:123}).success,false);
});
test('cardápios sem regra definida usam preço proporcional e uma borda por pizza',()=>{
  const parsed=catalogSchema.parse(catalog);
  assert.equal(parsed.pizzaPricing,'proporcional');
  assert.equal(parsed.borderPricing,'por_pizza');
  const legacy=priceCart([{kind:'pizza',sizeId:'p',flavorIds:['f0','f1'],borderId:'queijo',quantity:1}],catalog);
  assert.equal(legacy.subtotal,7800);
  assert.match(pizzaPricingHint(catalog),/parte/);
});
test('pizza inteira mantém seu preço e maior valor cobra uma vez o sabor mais caro',()=>{
  for(const pizzaPricing of ['maior_valor','media_aritmetica','proporcional']){
    assert.equal(quote(['f1'],{pizzaPricing}).unitPrice,9000);
  }
  assert.equal(quote(['f0','f1','f2'],{pizzaPricing:'maior_valor'}).unitPrice,9000);
  assert.equal(quote(['f1','f2','f0'],{pizzaPricing:'maior_valor'}).unitPrice,9000);
  assert.equal(pizzaFlavorPrice(catalog.sizes[0],catalog.flavors[1]),9000);
});
test('média e proporcional cobram as frações de cada sabor e arredondam apenas no fim',()=>{
  for(const pizzaPricing of ['media_aritmetica','proporcional']){
    const half=quote(['f0','f1'],{pizzaPricing});
    assert.equal(half.unitPrice,7000);
    assert.deepEqual(half.flavors.map(f=>f.fraction),[0.5,0.5]);
    assert.equal(quote(['f0','f1','f2'],{pizzaPricing}).unitPrice,6667);
    assert.equal(quote(['f2','f3'],{pizzaPricing}).unitPrice,5501);
    assert.equal(quote(['f0','f3'],{pizzaPricing}).unitPrice,5001);
    assert.equal(quote(['f0','f1','f2','f3'],{pizzaPricing}).unitPrice,6251);
  }
});
test('borda é cobrada por pizza ou por sabor antes de multiplicar a quantidade',()=>{
  for(const [borderPricing,fee] of [['por_pizza',800],['por_sabor',1600]]){
    const policy={pizzaPricing:'proporcional',borderPricing};
    const item=quote(['f1','f0'],policy,{borderId:'queijo',quantity:2});
    assert.equal(item.unitPrice,7000+fee);
    assert.equal(item.total,2*(7000+fee));
    assert.equal(pizzaBorderPrice({...catalog,...policy},catalog.borders[0],2),fee);
  }
  assert.equal(quote(['f1','f0'],{pizzaPricing:'maior_valor'},{borderId:'queijo'}).unitPrice,9800);
  assert.match(pizzaPricingHint({...catalog,pizzaPricing:'maior_valor'}),/mais caro/);
  assert.doesNotMatch(pizzaPricingHint({...catalog,pizzaPricing:'proporcional'}),/mais caro/);
});

test('tabela especial de inteira e mista por tamanho, inclusive com três sabores',()=>{
  for(const [id,whole,mixed] of [['pequena',1500,1000],['media',2000,1500],['grande',3000,2000]]){
    const sizes=[{...catalog.sizes[0],id,maxFlavors:id==='grande'?3:2}];
    const price=(...ids)=>quote(ids,{sizes},{sizeId:id}).unitPrice;
    assert.equal(price('f1'),5000+whole);
    assert.equal(price('f0','f1'),5000+mixed);
    assert.equal(price('f1','f2'),5000+mixed*2);
    if(id==='grande')assert.equal(price('f0','f1','f2'),9000);
  }
});
