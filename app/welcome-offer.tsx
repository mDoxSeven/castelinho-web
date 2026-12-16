'use client';
import {useEffect,useState} from 'react';
import {Modal} from './modal';
import './welcome-offer.css';

export function WelcomeOffer({enabled}:{enabled:boolean}){
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(!enabled||new URLSearchParams(window.location.search).has('checkout'))return;
    try{if(sessionStorage.getItem('castelinho-welcome-offer-v1'))return;}catch{}
    setOpen(true);
  },[enabled]);
  function close(){
    setOpen(false);
    try{sessionStorage.setItem('castelinho-welcome-offer-v1','seen');}catch{}
  }
  if(!enabled||!open)return null;
  return <div className="welcome-offer"><Modal title="Um presente da Castelinho" onClose={close}>
    <div className="welcome-offer-art">
      <img className="welcome-offer-logo" src="/logo.png" alt="Castelinho Pizzaria"/>
      <span className="welcome-offer-kicker">PEDIU AQUI, GANHOU!</span>
      <div className="welcome-offer-copy">
        <h2>Peça pizza<br/>pelo site e <em>ganhe o refri!</em></h2>
        <p>Um <strong>Guaraná Antarctica de 1 litro</strong> por pedido com pizza.</p>
      </div>
      <div className="welcome-offer-product">
        <span className="welcome-offer-halo" aria-hidden="true"/>
        <img src="/bebidas/guarana-antarctica-1l-pet.jpg" alt="Garrafa de Guaraná Antarctica de 1 litro" width="1200" height="1200"/>
        <span className="welcome-offer-seal">1 LITRO<strong>GRÁTIS</strong><span>pra acompanhar</span></span>
      </div>
      <div className="welcome-offer-bottom">
        <button className="btn primary" onClick={()=>{close();document.getElementById('cardapio')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}}>Quero pedir minha pizza →</button>
        <small>Ative seu brinde na sacola.</small>
      </div>
    </div>
  </Modal></div>;
}
