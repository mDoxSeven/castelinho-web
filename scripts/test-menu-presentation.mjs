import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { createElement } from 'react';
import { DatabaseSync } from 'node:sqlite';
import { renderToStaticMarkup } from 'react-dom/server';

await mkdir('outputs/tests', { recursive: true });
await build({ stdin: { contents: "export * from './lib/menu-presentation';export {priceCart,cartItemSchema} from './lib/domain';export {groupCartProducts} from './lib/cart-items';export {BeverageCard} from './app/beverage-card';", resolveDir: process.cwd(), loader: 'ts' }, jsx: 'automatic', bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: 'outputs/tests/menu-presentation.mjs' });
const { beverageGroup, beverageGroups, beverageEntries, chooseJuiceVariant, priceCart, cartItemSchema, groupCartProducts, BeverageCard, getFlavorImage, normalizeMenuText } = await import(pathToFileURL(resolve('outputs/tests/menu-presentation.mjs')).href);
const menu = JSON.parse(await readFile('lib/menu.json', 'utf8'));
const images = JSON.parse(await readFile('lib/flavor-images.json', 'utf8'));

test('atualização das latas mantém o preço e a disponibilidade da loja sem duplicar produtos',async()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const migration=await readFile('drizzle/0009_soda_cans.sql','utf8')+'\n'+await readFile('drizzle/0010_products_array.sql','utf8');
    db.exec('CREATE TABLE configuration(key TEXT PRIMARY KEY,value TEXT)');
    const original={id:'bebida-0',name:'Refrigerantes em lata',category:'Bebidas',price:800,active:false};
    const bottle={id:'bebida-1',name:'Coca-Cola 1 litro',category:'Bebidas',price:1300,active:true};
    const saved={drinkPromo:false,products:[original,bottle]};
    db.prepare("INSERT INTO configuration VALUES ('catalog',?)").run(JSON.stringify(saved));
    db.exec(migration);
    db.exec(migration);
    const after=JSON.parse(db.prepare('SELECT value FROM configuration').get().value);
    assert.equal(after.drinkPromo,false);
    assert.equal(after.products.length,6);
    assert.deepEqual(after.products.at(-1),bottle);
    assert.deepEqual(after.products.slice(0,5),menu.products.slice(0,5).map(p=>({...p,price:800,active:false})));
    original.name='Chá gelado';
    db.prepare("UPDATE configuration SET value=? WHERE key='catalog'").run(JSON.stringify(saved));
    db.exec(migration);
    assert.deepEqual(JSON.parse(db.prepare('SELECT value FROM configuration').get().value),saved);
  }finally{db.close();}
});

test('as cinco latas têm fotos próprias e não substituem garrafas da promoção', async () => {
  const cans=menu.products.filter(p=>p.active&&/lata/i.test(p.name));
  assert.deepEqual(cans.map(p=>p.name),['Guaraná Antarctica lata 350 ml','Coca-Cola lata 350 ml','Coca-Cola Zero lata 350 ml','Fanta Laranja lata 350 ml','Fanta Uva lata 350 ml']);
  assert.equal(cans[1].price,cans[2].price);
  const srcs=new Set();
  for(const product of cans){
    const entry=beverageEntries([product])[0];
    const markup=renderToStaticMarkup(createElement(BeverageCard,{entry,onAdd(){}}));
    const src=markup.match(/<img [^>]*src="([^"]+)"/)?.[1];
    assert.ok(src,product.name);
    srcs.add(src);
    await access('public'+src);
    assert.equal(priceCart([{kind:'product',productId:product.id,quantity:1}],menu).subtotal,product.price);
  }
  assert.equal(srcs.size,5);
  for(const [drink,id] of [['guarana','bebida-2'],['coca','bebida-1']]){
    const order=priceCart([{kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:1}],menu,drink);
    assert.equal(order.items.at(-1).productId,id);
  }
});

test('all active beverages belong to one visible subcategory, with no lost or repeated products', () => {
  const active = menu.products.filter(product => product.active);
  const grouped = beverageGroups(menu.products).flatMap(group => active.filter(product => beverageGroup(product) === group));
  assert.equal(grouped.length, active.length);
  assert.deepEqual(new Set(grouped.map(product => product.id)), new Set(active.map(product => product.id)));
  assert.deepEqual(beverageGroups(menu.products), ['Refrigerantes', 'Vinhos', 'Sucos da fruta', 'Sucos de polpa']);
  for (const id of ['bebida-3', 'bebida-4', 'bebida-5', 'bebida-6', 'bebida-7', 'bebida-8']) {
    assert.throws(() => priceCart([{ kind: 'product', productId: id, quantity: 1 }], menu), /indisponível/i);
  }
  assert.equal(beverageGroup(active.find(product => product.name.includes('H2O'))), 'Refrigerantes');
});

test('new beverage categories remain visible and inactive products do not add a filter', () => {
  assert.equal(beverageGroup({ name: 'Chá gelado', category: 'Chás' }), 'Chás');
  assert.deepEqual(beverageGroups([{ name: 'Água mineral', category: 'Bebidas', active: false }]), []);
});

test('every illustrated recipe has its own existing asset and matches the menu', async () => {
  assert.ok(images.length >= 4);
  assert.equal(new Set(images.map(image => image.src)).size, images.length);
  for (const image of images) {
    const flavor = menu.flavors.find(flavor => flavor.id === image.id);
    assert.ok(flavor);
    assert.equal(getFlavorImage(flavor).src, image.src);
    await access('public' + image.src);
  }
});

test('editing ingredients, name or category hides an obsolete illustration', () => {
  const flavor = menu.flavors.find(flavor => flavor.id === 'doce-3');
  assert.ok(getFlavorImage(flavor));
  assert.equal(getFlavorImage({ ...flavor, description: 'Banana e chocolate.' }), undefined);
  assert.equal(getFlavorImage({ ...flavor, name: 'Banana com chocolate' }), undefined);
  assert.equal(getFlavorImage({ ...flavor, category: 'Salgadas' }), undefined);
  assert.ok(getFlavorImage({ ...flavor, name: ' BANANA  ', description: flavor.description.toUpperCase() }));
  assert.equal(normalizeMenuText('  SUCO DE MARACUJÁ  '), 'suco de maracuja');
});

test('48 juice variants become 13 flavor cards, retaining every original product ID', () => {
  const entries = beverageEntries(menu.products), juices = entries.filter(entry => entry.kind === 'juice');
  assert.equal(entries.length, 22);
  assert.equal(juices.length, 13);
  assert.equal(juices.filter(entry => entry.category === 'Sucos de polpa').length, 11);
  assert.equal(juices.filter(entry => entry.category === 'Sucos da fruta').length, 2);
  const ids = entries.flatMap(entry => entry.kind === 'juice' ? entry.variants.map(variant => variant.product.id) : [entry.product.id]);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(new Set(ids), new Set(menu.products.filter(product => product.active).map(product => product.id)));
  assert.ok(juices.some(entry => entry.name === 'Abacaxi com hortelã'));
});

test('volume and preparation select the exact product, price and cart description', () => {
  const entry = beverageEntries(menu.products).find(entry => entry.kind === 'juice' && entry.name === 'Maracujá');
  const glass = entry.variants[0];
  assert.equal(glass.volumeMl, 400); assert.equal(glass.preparation, 'agua');
  const pitcher = chooseJuiceVariant(entry.variants, glass.product.id, { volumeMl: 800 });
  assert.equal(pitcher.preparation, 'agua'); assert.equal(pitcher.product.price, 1400);
  const milk = chooseJuiceVariant(entry.variants, pitcher.product.id, { preparation: 'leite' });
  assert.equal(milk.volumeMl, 800); assert.equal(milk.product.price, 1500);
  const priced = priceCart([{ kind: 'product', productId: milk.product.id, quantity: 2 }], menu);
  assert.equal(priced.subtotal, 3000);
  assert.equal(priced.items[0].name, milk.product.name);
  assert.match(priced.items[0].name, /Maracujá com leite.*800 ml/);
  for (const juice of beverageEntries(menu.products).filter(entry => entry.kind === 'juice')) {
    for (const variant of juice.variants) assert.equal(priceCart([{ kind: 'product', productId: variant.product.id, quantity: 1 }], menu).subtotal, variant.product.price);
  }
});

test('inactive combinations are omitted, and selecting a size always resolves to an available product', () => {
  const products = menu.products.map(product => product.id === 'polpa-54' ? { ...product, active: false } : product);
  const entry = beverageEntries(products).find(entry => entry.kind === 'juice' && entry.name === 'Maracujá');
  assert.equal(entry.variants.length, 3);
  const milk = entry.variants.find(variant => variant.preparation === 'leite');
  const available = chooseJuiceVariant(entry.variants, milk.product.id, { volumeMl: 800 });
  assert.equal(available.volumeMl, 800); assert.equal(available.preparation, 'agua');
  assert.equal(available.product.active, true);
});

test('fruit juices do not acquire invented milk variants, and custom unnamed sizes remain visible', () => {
  const fruit = beverageEntries(menu.products).filter(entry => entry.kind === 'juice' && entry.category === 'Sucos da fruta');
  assert.ok(fruit.every(entry => entry.variants.every(variant => variant.preparation === null)));
  const custom = { id: 'custom-juice', name: 'Suco especial', category: 'Sucos de polpa', active: true, price: 900 };
  assert.equal(beverageEntries([custom])[0].kind, 'product');
});

test('a juice card renders its flavor once, with size and preparation controls and the selected price', () => {
  const entry = beverageEntries(menu.products).find(entry => entry.kind === 'juice' && entry.name === 'Maracujá');
  const markup = renderToStaticMarkup(createElement(BeverageCard, { entry, onAdd() {} }));
  assert.equal((markup.match(/<article/g) || []).length, 1);
  assert.equal((markup.match(/<select/g) || []).length, 2);
  assert.match(markup, /400 ml/); assert.match(markup, /800 ml/);
  assert.match(markup, /Com água/); assert.match(markup, /Com leite/);
  assert.match(markup, /7,00/);
  const natural = beverageEntries(menu.products).find(entry => entry.kind === 'juice' && entry.name === 'Laranja');
  assert.equal((renderToStaticMarkup(createElement(BeverageCard, { entry: natural, onAdd() {} })).match(/<select/g) || []).length, 1);
});

test('bebidas iguais se agrupam no limite da sacola, preservando pizzas e variantes', () => {
  const [drink, other] = menu.products.filter(product => product.active);
  const beverage = (productId, quantity) => ({kind:'product',productId,quantity});
  const pizza = {kind:'pizza',sizeId:'pequena',flavorIds:['salgada-44'],borderId:null,quantity:1};
  const before = [beverage(drink.id,19),pizza,beverage(other.id,1),beverage(drink.id,20),beverage(drink.id,19)];
  const after = groupCartProducts(before);
  assert.deepEqual(after,[beverage(drink.id,58),pizza,beverage(other.id,1)]);
  assert.ok(after.every(row => cartItemSchema.safeParse(row).success));
  assert.equal(priceCart(after,menu).subtotal,priceCart(before,menu).subtotal);
});
