'use client';
import {formatMoney as money} from '@/lib/domain';
import type {ItemSales} from '@/lib/report-items';
import './report-details.css';

export function ItemReport({data}:{data:ItemSales}){
  return <div className="item-report">
    <div className="report-totals"><div><span>Pizzas vendidas</span><strong>{data.pizzaQuantity}</strong><small>{money(data.pizzaRevenue)} em itens</small></div><div><span>Bebidas e produtos</span><strong>{data.productQuantity}</strong><small>{money(data.productRevenue)} em itens</small></div></div>
    <section className="panel"><div className="panel-heading"><div><h2>Pizzas por tamanho</h2><p>Uma pizza meio a meio conta como uma unidade.</p></div></div><div className="table-wrap"><table><thead><tr><th>Tamanho</th><th>Quantidade</th><th>Vendas em itens</th></tr></thead><tbody>{data.pizzasBySize.map(row=><tr key={row.sizeName}><td>{row.sizeName}</td><td>{row.quantity}</td><td>{money(row.revenue)}</td></tr>)}</tbody></table></div></section>
    <div className="dashboard-grid"><section className="panel"><div className="panel-heading"><h2>Bebidas e produtos vendidos</h2></div>{data.products.length?<div className="table-wrap"><table><thead><tr><th>Produto / categoria</th><th>Unidades</th><th>Vendas</th></tr></thead><tbody>{data.products.map(row=><tr key={JSON.stringify([row.name,row.category])}><td>{row.name}<small>{row.category}</small></td><td>{row.quantity}</td><td>{money(row.revenue)}</td></tr>)}</tbody></table></div>:<p className="report-empty">Nenhum produto vendido no período.</p>}</section>
    <section className="panel"><div className="panel-heading"><div><h2>Sabores por tamanho</h2><p>Quantidade equivalente: meia pizza soma 0,5 para o sabor.</p></div></div>{data.flavorsBySize.length?<div className="table-wrap"><table><thead><tr><th>Sabor</th><th>Tamanho</th><th>Quantidade equivalente</th></tr></thead><tbody>{data.flavorsBySize.map(row=><tr key={JSON.stringify([row.name,row.sizeName])}><td>{row.name}</td><td>{row.sizeName}</td><td>{row.quantityEquivalent.toLocaleString('pt-BR',{maximumFractionDigits:2})}</td></tr>)}</tbody></table></div>:<p className="report-empty">Nenhuma pizza vendida no período.</p>}</section></div>
    <p className="report-footnote">Quantidades e valores de pedidos pagos e não cancelados. Os itens não incluem a taxa de entrega. O relatório usa as vendas do site; vendas do PDV instalado dependem de integração.</p>
  </div>;
}

export function detailedCsvRows(report:any,from:string,to:string):unknown[][]{
  const data=report.itemSales as ItemSales;
  return [['Castelinho — relatório detalhado',from,to],['Origem','Pedidos do site, pagos e não cancelados'],
    ['Resumo','Valor'],['Vendas recebidas (R$)',(report.summary.revenue/100).toFixed(2)],['Pedidos pagos',report.summary.paidOrders],['Taxas de entrega (R$)',(report.summary.deliveryRevenue/100).toFixed(2)],
    [],['Tipo','Item','Tamanho / categoria','Quantidade','Vendas em itens (R$)'],
    ...data.pizzasBySize.map(row=>['Pizza','Pizza',row.sizeName,row.quantity,(row.revenue/100).toFixed(2)]),
    ...data.products.map(row=>['Produto',row.name,row.category,row.quantity,(row.revenue/100).toFixed(2)]),
    ...data.flavorsBySize.map(row=>['Sabor equivalente',row.name,row.sizeName,Number(row.quantityEquivalent.toFixed(6)),'']),
    [],['Bairro','Pedidos pagos','Vendas (R$)'],...report.neighborhoods.map((row:any)=>[row.name,row.count,(row.revenue/100).toFixed(2)]),
    [],['Pagamento','Pedidos pagos','Vendas (R$)'],...report.payments.map((row:any)=>[row.name==='pix'?'Pix':'Dinheiro',row.count,(row.revenue/100).toFixed(2)]),
    [],['Canal','Pedidos pagos','Vendas (R$)'],...report.channels.map((row:any)=>[row.mode==='delivery'?'Entrega':'Retirada',row.count,(row.revenue/100).toFixed(2)]),
    [],['Data do pedido (Brasília)','Pedidos pagos','Vendas (R$)'],...report.days.map((row:any)=>[row.day,row.count,(row.revenue/100).toFixed(2)])];
}
