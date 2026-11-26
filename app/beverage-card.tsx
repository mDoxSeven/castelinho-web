'use client';
import { useState } from 'react';
import { LuPlus } from 'react-icons/lu';
import { formatMoney } from '@/lib/domain';
import { chooseJuiceVariant, type BeverageEntry, type JuiceVariant } from '@/lib/menu-presentation';
import { DrinkIcon } from './food-icon';

export function BeverageCard({ entry, onAdd }: { entry: BeverageEntry; onAdd: (productId: string) => void }) {
  if (entry.kind === 'juice') return <JuiceCard entry={entry} onAdd={onAdd} />;
  const { product } = entry;
  return <article className="drink-card"><div className="drink-icon"><DrinkIcon name={product.name} category={product.category} size={46} /></div><div className="drink-card-body"><h4>{product.name}</h4><span>{entry.category}</span><strong>{formatMoney(product.price)}</strong></div><button className="add-button" aria-label={'Adicionar ' + product.name} onClick={() => onAdd(product.id)}><LuPlus size={20} /></button></article>;
}

function JuiceCard({ entry, onAdd }: { entry: Extract<BeverageEntry, { kind: 'juice' }>; onAdd: (productId: string) => void }) {
  const [selectedId, setSelectedId] = useState(entry.variants[0].product.id);
  const selected = entry.variants.find(variant => variant.product.id === selectedId) || entry.variants[0];
  const volumes = [...new Set(entry.variants.map(variant => variant.volumeMl))];
  const preparations = [...new Set(entry.variants.map(variant => variant.preparation))];
  const preparationLabel = (value: JuiceVariant['preparation']) => value === 'leite' ? 'Com leite' : value === 'agua' ? 'Com água' : 'Da fruta';
  function choose(change: Parameters<typeof chooseJuiceVariant>[2]) { setSelectedId(chooseJuiceVariant(entry.variants, selected.product.id, change).product.id); }
  return <article className="drink-card juice-card" aria-label={'Suco de ' + entry.name}>
    <div className="juice-card-heading"><div className="drink-icon"><DrinkIcon name={entry.name} category={selected.product.category} size={38} /></div><div><h4>{entry.name}</h4><span>{entry.category}</span></div></div>
    <div className="juice-options">
      <label><span>Tamanho</span><select aria-label={'Tamanho do suco de ' + entry.name} value={selected.volumeMl} onChange={event => choose({ volumeMl: Number(event.target.value) })}>{volumes.map(volume => <option key={volume} value={volume}>{volume} ml</option>)}</select></label>
      {preparations.some(value => value !== null) && <label><span>Preparo</span><select aria-label={'Preparo do suco de ' + entry.name} value={selected.preparation ?? 'natural'} onChange={event => choose({ preparation: event.target.value === 'natural' ? null : event.target.value as 'agua' | 'leite' })}>{preparations.map(preparation => <option key={preparation ?? 'natural'} value={preparation ?? 'natural'}>{preparationLabel(preparation)}</option>)}</select></label>}
    </div>
    <div className="juice-card-bottom"><div aria-live="polite"><small>{selected.volumeMl} ml{selected.preparation ? ' · ' + preparationLabel(selected.preparation).toLowerCase() : ''}</small><strong>{formatMoney(selected.product.price)}</strong></div><button className="btn juice-add" aria-label={'Adicionar ' + selected.product.name} onClick={() => onAdd(selected.product.id)}><LuPlus size={18} />Adicionar</button></div>
  </article>;
}
