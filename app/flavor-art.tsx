'use client';
import { useState } from 'react';
import type { Catalog } from '@/lib/domain';
import { getFlavorImage } from '@/lib/menu-presentation';
import { FoodIcon } from './food-icon';

export function FlavorArt({ flavor, compact = false }: { flavor: Catalog['flavors'][number]; compact?: boolean }) {
  const image = getFlavorImage(flavor);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const ready = image && failedSource !== image.src;
  return <div className={'flavor-visual' + (compact ? ' compact' : '') + (ready ? ' illustrated' : ' placeholder')}>
    {ready ? <>
      <img src={image.src} alt={image.alt + ' — imagem ilustrativa'} width={640} height={640} loading="lazy" decoding="async" onError={() => setFailedSource(image.src)} />
      {!compact && <span className="flavor-image-credit">Imagem ilustrativa</span>}
    </> : <FoodIcon name={flavor.category === 'Doces' ? 'cake' : 'pizza'} size={compact ? 34 : 64} />}
  </div>;
}
