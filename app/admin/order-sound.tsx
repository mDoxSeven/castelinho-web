import {useEffect,useRef,useState} from 'react';
import {LuAudioLines,LuPlay,LuVolume2,LuVolumeX} from 'react-icons/lu';

type Tone=[number,number,number,number?];
type Alert={id:string;name:string;wave:OscillatorType;notes:Tone[]};
const alerts:Alert[]=[
  {id:'original',name:'Clássico',wave:'square',notes:[
    [0,620,1180],[.13,1180,700],[.26,660,1350],[.39,1400,880],[.54,980,1560],
    [.84,620,1180],[.97,1180,700],[1.10,660,1350],[1.23,1400,880],[1.38,980,1560]
  ]},
  {id:'counter',name:'Sino de balcão',wave:'sine',notes:[[0,1260,1250,.9],[.52,1260,1250,1.1]]},
  {id:'door',name:'Campainha',wave:'triangle',notes:[[0,880,880,.45],[.36,660,660,.85]]},
  {id:'oven',name:'Forno',wave:'square',notes:[[0,1040,1040],[.19,1040,1040],[.38,1040,1040]]},
  {id:'soft',name:'Gota suave',wave:'sine',notes:[[0,380,920,.23],[.24,520,1240,.32]]},
  {id:'pulse',name:'Pulso rápido',wave:'triangle',notes:[[0,1450,620],[.12,1450,620],[.42,1450,620],[.54,1450,620]]}
];

export function useOrderSound(staffId:string|number){
  const key='castelinho-order-sound:'+staffId;
  const audio=useRef<AudioContext|null>(null),output=useRef<GainNode|null>(null);
  const active=useRef(false),selected=useRef(alerts[0]),level=useRef(100);
  const [enabled,setEnabled]=useState(false),[expanded,setExpanded]=useState(false);
  const [choice,setChoice]=useState(alerts[0]),[volume,setVolume]=useState(100);
  const [warning,setWarning]=useState(''),[saved,setSaved]=useState(true);
  useEffect(()=>{
    let prefs:{id:string;volume:number}|null=null;
    try{prefs=JSON.parse(localStorage.getItem(key)||'null');}catch{}
    selected.current=alerts.find(a=>a.id===prefs?.id)??alerts[0];
    level.current=prefs && Number.isInteger(prefs.volume)&&prefs.volume>=1&&prefs.volume<=100?prefs.volume:100;
    setChoice(selected.current);
    setVolume(level.current);
    setEnabled(false);
    return ()=>{
      active.current=false;
      output.current?.disconnect();
      output.current=null;
      void audio.current?.close();
      audio.current=null;
    };
  },[key]);

  function change(alert:Alert,value:number){
    selected.current=alert;
    level.current=value;
    setChoice(alert);
    setVolume(value);
    if(output.current)output.current.gain.value=.44*value/100;
    try{localStorage.setItem(key,JSON.stringify({id:alert.id,volume:value}));setSaved(true);}
    catch{setSaved(false);}
  }
  function play(ctx:AudioContext){
    output.current?.disconnect();
    const bus=ctx.createGain();
    output.current=bus;
    bus.gain.value=.44*level.current/100;
    bus.connect(ctx.destination);
    const start=ctx.currentTime+.02;
    for(const [offset,from,to,decay] of selected.current.notes){
      const t=start+offset,osc=ctx.createOscillator(),env=ctx.createGain();
      osc.type=selected.current.wave;
      osc.frequency.setValueAtTime(from,t);
      osc.frequency.exponentialRampToValueAtTime(to,t+.084);
      env.gain.setValueAtTime(0,t);
      env.gain.linearRampToValueAtTime(1,t+.006);
      if(decay)env.gain.exponentialRampToValueAtTime(.001,t+decay);
      else{
        env.gain.setValueAtTime(1,t+.075);
        env.gain.linearRampToValueAtTime(0,t+.108);
      }
      osc.connect(env).connect(bus);
      osc.onended=()=>{osc.disconnect();env.disconnect();};
      osc.start(t);
      osc.stop(t+(decay??.11));
    }
  }
  function failed(){
    active.current=false;
    setEnabled(false);
    setWarning('Áudio indisponível. Confira as permissões do navegador e clique em Ativar som.');
  }
  function notify(){
    if(!active.current)return;
    try{
      const ctx=audio.current;
      if(ctx?.state==='running')play(ctx);
      else failed();
    }catch{failed();}
  }
  async function preview(enable:boolean){
    try{
      const ctx=audio.current??=new AudioContext();
      await ctx.resume();
      if(ctx!==audio.current)return;
      if(ctx.state!=='running')return failed();
      play(ctx);
      if(enable){active.current=true;setEnabled(true);}
      setWarning('');
    }catch{failed();}
  }
  function toggle(){
    if(!active.current)return void preview(true);
    active.current=false;
    setEnabled(false);
    output.current?.disconnect();
    output.current=null;
  }
  const buttons=<>
    <button type="button" className="text-button" onClick={toggle} aria-pressed={enabled}>{enabled?<LuVolume2/>:<LuVolumeX/>}{enabled?'Som ativado':'Ativar som'}</button>
    <button type="button" className="text-button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}><LuAudioLines/>Sons de pedidos</button>
  </>;
  const panel=<>
    {expanded&&<section className="order-sounds" aria-label="Sons de pedidos">
      <label>Som de novo pedido
        <select value={choice.id} onChange={e=>change(alerts.find(a=>a.id===e.target.value)!,volume)}>
          {alerts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      <label>Volume · {volume}%
        <input type="range" min="1" max="100" value={volume} onChange={e=>change(choice,Number(e.target.value))}/>
      </label>
      <button type="button" className="btn secondary" onClick={()=>void preview(false)}><LuPlay size={16}/>Ouvir prévia</button>
      <small>{saved?'Som e volume salvos neste navegador.':'Preferências válidas somente nesta sessão.'} {enabled?'Alerta ativo para novos pedidos.':'Clique em Ativar som para receber os alertas.'}</small>
    </section>}
    {warning&&<p className="form-error" role="alert">{warning}</p>}
  </>;
  return {notify,buttons,panel};
}
