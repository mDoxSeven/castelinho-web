'use client';
import {useState,useEffect,type FormEvent} from 'react';
import {LuChefHat,LuLockKeyhole,LuEye,LuEyeOff,LuLoaderCircle,LuClipboardList,LuShieldCheck} from 'react-icons/lu';
import {staffAuthRequest} from '@/lib/staff-client';
import {api} from '@/lib/client';
export default function StaffLogin(){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[visible,setVisible]=useState(false);
  useEffect(()=>{api('staff/me').then(data=>{if(data.staff)window.location.replace('/admin');}).catch(()=>{});},[]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const data=new FormData(event.currentTarget);
    const login=String(data.get('login')).trim();
    if(!login.includes('@')&&!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(login)){
      setError('Confira seu e-mail ou nome de usuário.');
      return;
    }
    const email=login.includes('@')?login:login.toLowerCase()+'@equipe.castelinho.invalid';
    setBusy(true);
    setError('');
    try{
      await staffAuthRequest('sign-in/email',{email,password:String(data.get('password'))});
      window.location.assign('/admin');
    }catch(error){
      setError((error as Error).message);
      setBusy(false);
    }
  }
  return <div className="customer-page staff-login-page"><header className="customer-header"><a className="brand" href="/"><img src="/logo.png" alt="Castelinho Pizzaria"/></a><a className="btn secondary" href="/">Ver site da pizzaria</a></header><main className="customer-auth-shell"><section className="customer-welcome"><span className="eyebrow">ÁREA EXCLUSIVA DA EQUIPE</span><h1>A operação.<br/>A cozinha.<br/><em>Sua equipe.</em></h1><p>O espaço de trabalho de quem cuida da Castelinho todos os dias.</p><ul><li><LuClipboardList/>Atendimento e acompanhamento dos pedidos</li><li><LuChefHat/>Fila de preparo para a cozinha</li><li><LuShieldCheck/>Acesso de acordo com a função de cada pessoa</li></ul></section><section className="customer-auth-card"><div className="auth-heading"><LuLockKeyhole size={28}/><h2>Entrar como funcionário</h2><p>Use o acesso fornecido pelo responsável pela pizzaria.</p></div><form className="customer-form" onSubmit={submit}><label>E-mail ou nome de usuário<input name="login" type="text" autoCapitalize="none" spellCheck={false} autoComplete="username" required maxLength={180}/></label><label>Senha<div className="password-field"><input name="password" type={visible?'text':'password'} autoComplete="current-password" required maxLength={128}/><button type="button" aria-label={visible?'Ocultar senha':'Mostrar senha'} onClick={()=>setVisible(!visible)}>{visible?<LuEyeOff size={19}/>:<LuEye size={19}/>}</button></div></label>{error&&<p className="form-error" role="alert">{error}</p>}<button className="btn primary full" disabled={busy}>{busy?<LuLoaderCircle size={18} className="spin"/>:<LuLockKeyhole size={18}/>} {busy?'Entrando…':'Entrar na área da equipe'}</button><p className="auth-help">Sem acesso ou esqueceu a senha? Fale com o administrador do estabelecimento.</p></form><div className="staff-customer-link"><span>Quer fazer um pedido?</span><a href="/conta">Entrar como cliente</a></div></section></main></div>;
}
