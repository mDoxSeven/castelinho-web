import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await mkdir('outputs/tests', { recursive: true });
await build({ stdin: { contents: "export * from './lib/menu-presentation';export {priceCart} from './lib/domain';export {BeverageCard} from './app/beverage-card';", resolveDir: process.cwd(), loader: 'ts' }, jsx: 'automatic', bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: 'outputs/tests/menu-presentation.mjs' });
const { beverageGroup, beverageGroups, beverageEntries, chooseJuiceVariant, priceCart, BeverageCard, getFlavorImage, normalizeMenuText } = await import(pathToFileURL(resolve('outputs/tests/menu-presentation.mjs')).href);
const menu = JSON.parse(await readFile('lib/menu.json', 'utf8'));
const images = JSON.parse(await readFile('lib/flavor-images.json', 'utf8'));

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
  assert.equal(entries.length, 18);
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
