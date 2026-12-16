import type {Promotion} from '@/lib/domain';
import './promotion-banner.css';

export function PromotionBanner({promotion}:{promotion:Promotion}){
  return <aside className="promotion-banner" aria-labelledby="promotion-title">
    <div className="promotion-banner-image" aria-hidden="true"/>
    <div className="promotion-banner-content">
      <div>
        <h2 id="promotion-title">{promotion.title}</h2>
        {promotion.description&&<p>{promotion.description}</p>}
      </div>
      <a href="#cardapio" className="promotion-banner-link">Ver cardápio</a>
    </div>
  </aside>;
}
