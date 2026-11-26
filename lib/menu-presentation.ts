import type { Catalog } from './domain';
import images from './flavor-images.json';

type Flavor = Catalog['flavors'][number];
type Product = Catalog['products'][number];
export const normalizeMenuText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Match the illustrated recipe, rather than just an ID that an administrator can reuse.
export function getFlavorImage(flavor: Flavor) {
  return images.find(image => image.id === flavor.id
    && normalizeMenuText(image.name) === normalizeMenuText(flavor.name)
    && normalizeMenuText(image.description) === normalizeMenuText(flavor.description)
    && image.category === flavor.category);
}

export function beverageGroup(product: Pick<Product, 'name' | 'category'>): string {
  const category = normalizeMenuText(product.category);
  const name = normalizeMenuText(product.name);
  if (category.includes('polpa')) return 'Sucos de polpa';
  if (category.includes('fruta')) return 'Sucos da fruta';
  if (/suco/.test(category)) return product.category;
  if (/cerveja|skol|original|heineken|budweiser|imperio/.test(name)) return 'Cervejas';
  if (/vinho|pergola/.test(name)) return 'Vinhos';
  if (/refrigerante|coca|guarana|h2o|h2oh|fanta|sprite|pepsi|soda/.test(name)) return 'Refrigerantes';
  if (/agua/.test(name)) return 'Águas';
  return category === 'bebidas' ? 'Outras bebidas' : product.category;
}

const beverageOrder = ['Refrigerantes', 'Águas', 'Cervejas', 'Vinhos', 'Sucos da fruta', 'Sucos de polpa', 'Outras bebidas'];
export function beverageGroups(products: Product[]) {
  return [...new Set(products.filter(product => product.active).map(beverageGroup))].sort((a, b) => {
    const ai = beverageOrder.indexOf(a), bi = beverageOrder.indexOf(b);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b, 'pt-BR');
  });
}

export type JuiceVariant = { product: Product; volumeMl: number; preparation: 'agua' | 'leite' | null };
export type BeverageEntry =
  | { kind: 'product'; key: string; name: string; category: string; product: Product }
  | { kind: 'juice'; key: string; name: string; category: string; variants: JuiceVariant[] };

function parseJuice(product: Product) {
  if (!normalizeMenuText(beverageGroup(product)).includes('suco')) return null;
  const match = product.name.match(/^(.*?)\s*(?:[·–—-]\s*)?(?:(?:copo|jarra)\s+)?(\d+)\s*ml\s*$/iu);
  if (!match) return null;
  let name = match[1].replace(/\s*[·–—-]\s*$/u, '').trim();
  const base = name.match(/\s+com\s+(água|agua|leite)\s*$/iu);
  const preparation = base ? (normalizeMenuText(base[1]) === 'leite' ? 'leite' : 'agua') : null;
  if (base) name = name.slice(0, base.index).trim();
  const volumeMl = Number(match[2]);
  return name && volumeMl > 0 ? { name, product, volumeMl, preparation } as JuiceVariant & { name: string } : null;
}

// Keep every original product ID and price; group only the customer-facing choices.
export function beverageEntries(products: Product[]): BeverageEntry[] {
  const entries: BeverageEntry[] = [], juices = new Map<string, Extract<BeverageEntry, { kind: 'juice' }>>();
  for (const product of products.filter(product => product.active)) {
    const juice = parseJuice(product), category = beverageGroup(product);
    if (!juice) { entries.push({ kind: 'product', key: product.id, name: product.name, category, product }); continue; }
    const key = 'juice:' + normalizeMenuText(category) + ':' + normalizeMenuText(juice.name);
    let entry = juices.get(key);
    if (!entry) { entry = { kind: 'juice', key, name: juice.name, category, variants: [] }; juices.set(key, entry); entries.push(entry); }
    entry.variants.push({ product, volumeMl: juice.volumeMl, preparation: juice.preparation });
  }
  for (const entry of juices.values()) entry.variants.sort((a, b) => a.volumeMl - b.volumeMl || (a.preparation === 'leite' ? 1 : 0) - (b.preparation === 'leite' ? 1 : 0));
  return entries;
}

export function chooseJuiceVariant(variants: JuiceVariant[], currentId: string, change: { volumeMl?: number; preparation?: JuiceVariant['preparation'] }) {
  const current = variants.find(variant => variant.product.id === currentId) || variants[0];
  if (!current) throw Error('Esse sabor não tem nenhuma opção disponível.');
  const candidates = variants.filter(variant => (change.volumeMl === undefined || variant.volumeMl === change.volumeMl)
    && (!('preparation' in change) || variant.preparation === change.preparation));
  return candidates.find(variant => change.volumeMl !== undefined ? variant.preparation === current.preparation : variant.volumeMl === current.volumeMl)
    || candidates[0] || current;
}
