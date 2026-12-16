'use client';
import {useState,type FormEvent} from 'react';
import {api} from '@/lib/client';
import {emptyPromotion,type Promotion} from '@/lib/domain';

export function PromotionEditor({promotion,onSave}:{promotion?:Promotion|null;onSave:(promotion:Promotion)=>void}){
  const [draft,setDraft]=useState(promotion??emptyPromotion);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  function edit(change:Partial<Promotion>){
    setDraft(current=>({...current,...change}));
    setNotice('');
    setError('');
  }

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try{
      const result=await api('admin/promotion',{method:'PUT',body:JSON.stringify(draft)});
      setDraft(result.promotion);
      setNotice(result.promotion.active?'Promoção publicada na página inicial.':'Banner desativado. Texto salvo como rascunho.');
      onSave(result.promotion);
    }catch(reason){
      setError((reason as Error).message);
    }finally{setBusy(false);}
  }

  return <form className="settings-layout" onSubmit={save} style={{marginBottom:20}}>
    <section className="panel form-panel full-span">
      <div className="panel-heading"><div>
        <h2>Promoção da página inicial</h2>
        <p>O banner leva ao cardápio. Ajuste o preço da oferta nos itens abaixo.</p>
      </div></div>
      <div className="form-panel-content">
        <label>Título da promoção
          <input disabled={busy} required={draft.active} value={draft.title} maxLength={70} onChange={e=>edit({title:e.target.value})}/>
        </label>
        <label>Descrição da oferta
          <textarea disabled={busy} rows={2} maxLength={160} value={draft.description} onChange={e=>edit({description:e.target.value})}/>
        </label>
        <label className="toggle-row">
          <span>Exibir banner na página inicial</span>
          <input disabled={busy} type="checkbox" checked={draft.active} onChange={e=>edit({active:e.target.checked})}/>
        </label>
        {error&&<p className="form-error" role="alert">{error}</p>}
        {notice&&<p role="status">{notice}</p>}
        <button className="btn primary" disabled={busy}>{busy?'Salvando…':'Salvar promoção'}</button>
      </div>
    </section>
  </form>;
}
