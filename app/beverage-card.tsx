'use client';
import { useState } from 'react';
import { LuMinus, LuPlus, LuShoppingBag } from 'react-icons/lu';
import { formatMoney, type Catalog } from '@/lib/domain';
import { chooseJuiceVariant, normalizeMenuText, type BeverageEntry, type JuiceVariant } from '@/lib/menu-presentation';
import { DrinkIcon } from './food-icon';
import { Modal } from './modal';

const productPhotos: Record<string, { name: RegExp; file: string; packshot?: boolean; alt?: string }> = {
  'bebida-0': { name: /^guarana antarctica lata 350\s*ml$/, file: 'guarana-antarctica-lata-splash.webp', alt: 'Lata de Guaraná Antarctica de 350 ml' },
  'lata-coca-cola': { name: /^coca[- ]cola lata 350\s*ml$/, file: 'coca-cola-lata-splash.webp', alt: 'Lata de Coca-Cola de 350 ml' },
  'lata-coca-cola-zero': { name: /^coca[- ]cola zero lata 350\s*ml$/, file: 'coca-cola-zero-lata-splash.webp', alt: 'Lata de Coca-Cola Zero de 350 ml' },
  'lata-fanta-laranja': { name: /^fanta laranja lata 350\s*ml$/, file: 'fanta-laranja-lata-splash.webp', alt: 'Lata de Fanta Laranja de 350 ml' },
  'lata-fanta-uva': { name: /^fanta uva lata 350\s*ml$/, file: 'fanta-uva-lata-splash.webp', alt: 'Lata de Fanta Uva de 350 ml' },
  'bebida-1': { name: /^coca[- ]cola 1\s*(?:l|litro)$/, file: 'coca-cola-1l-pet.webp' },
  'bebida-2': {
    name: /^guarana(?: antarctica)? 1\s*(?:l|litro)$/,
    file: 'guarana-antarctica-1l-pet.jpg',
    packshot: true,
    alt: 'Imagem ilustrativa da embalagem Guaraná Antarctica de 1 litro',
  },
  'bebida-9': {
    name: /^h2oh?!?(?: limao)? 500\s*ml$/,
    file: 'h2oh-limao-500ml.webp',
    packshot: true,
    alt: 'Embalagem de H2OH! Limão de 500 ml',
  },
  'bebida-10': {
    name: /^vinho pergola 1\s*(?:l|litro)$/,
    file: 'vinho-pergola-1l.webp',
    packshot: true,
    alt: 'Imagem ilustrativa da garrafa Pérgola Tinto Suave de 1 litro',
  },
};

const juicePhotos: Record<string, string> = {
  'Sucos da fruta:laranja': 'suco-laranja.webp',
  'Sucos da fruta:morango': 'suco-morango.webp',
  'Sucos de polpa:abacaxi com hortela': 'suco-abacaxi-com-hortela.webp',
  'Sucos de polpa:acerola': 'suco-acerola.webp',
  'Sucos de polpa:ameixa': 'suco-ameixa.webp',
  'Sucos de polpa:cacau': 'suco-cacau.webp',
  'Sucos de polpa:caja': 'suco-caja.webp',
  'Sucos de polpa:cupuacu': 'suco-cupuacu.webp',
  'Sucos de polpa:goiaba': 'suco-goiaba.webp',
  'Sucos de polpa:graviola': 'suco-graviola.webp',
  'Sucos de polpa:mangaba': 'suco-mangaba.webp',
  'Sucos de polpa:maracuja': 'suco-maracuja.webp',
  'Sucos de polpa:umbu': 'suco-umbu.webp',
};

export function BeverageCard({ entry, onAdd }: { entry: BeverageEntry; onAdd: (productId: string) => void }) {
  if (entry.kind === 'juice') return <JuiceCard entry={entry} onAdd={onAdd} />;
  const { product } = entry;
  const photo = Object.hasOwn(productPhotos, product.id) ? productPhotos[product.id] : undefined;
  return <article className="drink-card drink-selectable">
    {photo?.name.test(normalizeMenuText(product.name))
      ? <img className={photo.packshot ? 'drink-product-photo drink-product-packshot' : 'drink-product-photo'} src={'/bebidas/' + photo.file} alt={photo.alt ?? ''} width={240} height={400} loading="lazy" decoding="async"/>
      : <div className="drink-icon"><DrinkIcon name={product.name} category={product.category} size={46}/></div>}
    <div className="drink-card-body"><h4>{product.name}</h4><span>{entry.category}</span><strong>{formatMoney(product.price)}</strong></div>
    <button type="button" className="drink-select" aria-label={'Adicionar ' + product.name + ' à sacola'} onClick={() => onAdd(product.id)}><LuShoppingBag size={18}/><span>Adicionar</span></button>
  </article>;
}

function JuiceCard({ entry, onAdd }: { entry: Extract<BeverageEntry, { kind: 'juice' }>; onAdd: (productId: string) => void }) {
  const [selectedId, setSelectedId] = useState(entry.variants[0].product.id);
  const selected = entry.variants.find(variant => variant.product.id === selectedId) || entry.variants[0];
  const volumes = [...new Set(entry.variants.map(variant => variant.volumeMl))];
  const preparations = [...new Set(entry.variants.map(variant => variant.preparation))];
  const photo = juicePhotos[entry.category + ':' + normalizeMenuText(entry.name)];
  const preparationLabel = (value: JuiceVariant['preparation']) => value === 'leite' ? 'Com leite' : value === 'agua' ? 'Com água' : 'Da fruta';
  function choose(change: Parameters<typeof chooseJuiceVariant>[2]) { setSelectedId(chooseJuiceVariant(entry.variants, selected.product.id, change).product.id); }
  return <article className="drink-card juice-card" aria-label={'Suco de ' + entry.name}>
    <div className="juice-card-heading">
      {photo
        ? <img className="juice-product-photo" src={'/bebidas/' + photo} alt="" width={320} height={400} loading="lazy" decoding="async"/>
        : <div className="drink-icon"><DrinkIcon name={entry.name} category={selected.product.category} size={38}/></div>}
      <div><h4>{entry.name}</h4><span>{entry.category}</span></div>
    </div>
    <div className="juice-options">
      <label><span>Tamanho</span><select aria-label={'Tamanho do suco de ' + entry.name} value={selected.volumeMl} onChange={event => choose({ volumeMl: Number(event.target.value) })}>{volumes.map(volume => <option key={volume} value={volume}>{volume} ml</option>)}</select></label>
      {preparations.some(value => value !== null) && <label><span>Preparo</span><select aria-label={'Preparo do suco de ' + entry.name} value={selected.preparation ?? 'natural'} onChange={event => choose({ preparation: event.target.value === 'natural' ? null : event.target.value as 'agua' | 'leite' })}>{preparations.map(preparation => <option key={preparation ?? 'natural'} value={preparation ?? 'natural'}>{preparationLabel(preparation)}</option>)}</select></label>}
    </div>
    <div className="juice-card-bottom"><div aria-live="polite"><small>{selected.volumeMl} ml{selected.preparation ? ' · ' + preparationLabel(selected.preparation).toLowerCase() : ''}</small><strong>{formatMoney(selected.product.price)}</strong></div><button className="btn juice-add" aria-label={'Adicionar ' + selected.product.name} onClick={() => onAdd(selected.product.id)}><LuPlus size={18} />Adicionar</button></div>
  </article>;
}

export function BeverageQuantity({ product, maxQuantity, onAdd, onClose }: {
  product: Catalog['products'][number];
  maxQuantity: number;
  onAdd: (quantity: number) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState('1');
  const quantity = Number(input);
  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= maxQuantity;

  return <Modal title={product.name} onClose={onClose}>
    {maxQuantity < 1 ? <p className="notice">Sua sacola atingiu o limite de unidades.</p> : <form className="beverage-quantity" onSubmit={event => {
      event.preventDefault();
      if (valid) onAdd(quantity);
    }}>
      <div className="beverage-quantity-options">
        <div><label htmlFor="beverage-count">Quantidade</label><small>{formatMoney(product.price)} por unidade</small></div>
        <div className="quantity-control">
          <button type="button" aria-label="Diminuir quantidade" disabled={!valid || quantity <= 1} onClick={() => setInput(String(quantity - 1))}><LuMinus size={18}/></button>
          <input id="beverage-count" type="number" inputMode="numeric" required min={1} max={maxQuantity} value={input} onChange={event => setInput(event.target.value)}/>
          <button type="button" aria-label="Aumentar quantidade" disabled={!valid || quantity >= maxQuantity} onClick={() => setInput(String(quantity + 1))}><LuPlus size={18}/></button>
        </div>
      </div>
      <div className="builder-bottom">
        <div><small>Subtotal</small><strong aria-live="polite">{valid ? formatMoney(product.price * quantity) : '—'}</strong></div>
        <button type="submit" className="btn primary" disabled={!valid}>Adicionar à sacola</button>
      </div>
    </form>}
  </Modal>;
}
