'use client';
import {useEffect,useState} from 'react';
import {api,today} from '@/lib/client';
import {formatMoney as money} from '@/lib/domain';
import {ItemReport} from '../report-details';
import './report.css';

export default function PrintableReport(){
  const [report,setReport]=useState<any>(null),[error,setError]=useState(''),[period,setPeriod]=useState({from:'',to:''});
  useEffect(()=>{const query=new URLSearchParams(window.location.search),from=query.get('from')||today(),to=query.get('to')||today();setPeriod({from,to});let active=true;api('admin/reports?'+new URLSearchParams({from,to})).then(data=>{if(active)setReport(data);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
  return <main className="report-document"><div className="report-document-actions"><a href="/admin" className="btn secondary">Voltar ao painel</a><button className="btn primary" disabled={!report} onClick={()=>window.print()}>Imprimir / salvar em PDF</button></div><header className="report-document-header"><img src="/logo.png" width="100" height="100" alt="Castelinho Pizzaria"/><div><h1>Relatório de vendas</h1><p>{period.from.split('-').reverse().join('/')} a {period.to.split('-').reverse().join('/')} · Horário de Brasília</p><p>Pedidos do site</p></div></header>
    {error&&<div role="alert" className="notice error">{error} <a href="/equipe/entrar">Entrar como administrador</a></div>}
    {!report&&!error&&<p>Carregando relatório…</p>}
    {report&&<><div className="report-totals"><div><span>Vendas recebidas</span><strong>{money(report.summary.revenue)}</strong></div><div><span>Pedidos pagos</span><strong>{report.summary.paidOrders}</strong></div><div><span>Taxas de entrega recebidas</span><strong>{money(report.summary.deliveryRevenue)}</strong></div><div><span>Cancelamentos</span><strong>{report.summary.cancelled||0}</strong></div></div><ItemReport data={report.itemSales}/>
    {report.summary.refunds>0&&<p className="notice error">Pedidos cancelados com pagamento recebido: {money(report.summary.refunds)}. A devolução exige acompanhamento.</p>}
    <section className="panel"><div className="panel-heading"><h2>Pagamentos e canais de venda</h2></div><table><thead><tr><th>Descrição</th><th>Pedidos pagos</th><th>Vendas</th></tr></thead><tbody>{report.payments.map((row:any)=><tr key={'pay-'+row.name}><td>{row.name==='pix'?'Pix':'Dinheiro'}</td><td>{row.count}</td><td>{money(row.revenue)}</td></tr>)}{report.channels.map((row:any)=><tr key={'channel-'+row.mode}><td>{row.mode==='delivery'?'Entrega':'Retirada'}</td><td>{row.count}</td><td>{money(row.revenue)}</td></tr>)}</tbody></table></section>
    <section className="panel"><div className="panel-heading"><h2>Entregas por bairro</h2></div><table><thead><tr><th>Bairro</th><th>Pedidos pagos</th><th>Vendas</th></tr></thead><tbody>{report.neighborhoods.map((row:any)=><tr key={row.name}><td>{row.name}</td><td>{row.count}</td><td>{money(row.revenue)}</td></tr>)}</tbody></table></section>
    <section className="panel"><div className="panel-heading"><h2>Vendas por dia</h2></div><table><thead><tr><th>Dia</th><th>Pedidos pagos</th><th>Vendas</th></tr></thead><tbody>{report.days.map((row:any)=><tr key={row.day}><td>{row.day.split('-').reverse().join('/')}</td><td>{row.count}</td><td>{money(row.revenue)}</td></tr>)}</tbody></table></section><p className="report-footnote">Período pela data de criação do pedido. Vendas recebidas incluem entrega; excluem cancelados, estornos e contestações. Custos, taxas da operadora e despesas não são deduzidos.</p></>}
  </main>;
}
