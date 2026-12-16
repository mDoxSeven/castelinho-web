'use client';
import { useState } from 'react';
import type { Catalog } from '@/lib/domain';
import { getFlavorImage } from '@/lib/menu-presentation';
import { FoodIcon } from './food-icon';

export function FlavorArt({ flavor, compact = false }: { flavor: Catalog['flavors'][number]; compact?: boolean }) {
  const image = getFlavorImage(flavor);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const ready = image && failedSource !== image.src;
  const wide = ready && 'framing' in image && image.framing === 'landscape';
  return <div className={'flavor-visual' + (compact ? ' compact' : '') + (ready ? ' illustrated' : ' placeholder') + (wide ? ' landscape' : '')}>
    {ready ? <>
      <img src={image.src} alt={image.alt + ' - imagem ilustrativa'} width={wide ? 768 : 640} height={wide ? 512 : 640} loading="lazy" decoding="async" onError={() => setFailedSource(image.src)} />
      {!compact && <span className="flavor-image-credit">Imagem ilustrativa</span>}
    </> : <FoodIcon name={flavor.category === 'Doces' ? 'cake' : 'pizza'} size={compact ? 34 : 64} />}
  </div>;
}
