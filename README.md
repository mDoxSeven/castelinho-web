# Castelinho Web

## Relatórios detalhados — versão 0.4.0

O painel de Relatórios inclui pizzas por tamanho, bebidas e produtos por categoria, sabores por tamanho com contagem proporcional de meio a meio, vendas por pagamento e canal, histórico diário e ranking de bairros. Há exportação de pedidos, CSV detalhado e uma página para imprimir ou salvar em PDF. Os valores consideram pedidos pagos e não cancelados, no período de criação do pedido em horário de Brasília.

Os relatórios usam as vendas do próprio site. A sincronização com o PDV instalado ainda não está implementada; custos de estoque, despesas e equipe do PDV não são importados e não devem ser interpretados como lucro do site.

Para apresentar uma compilação isolada em `.next-admin-reports`, use `APRESENTAR-RELATORIOS.cmd`. Para gerá-la no Windows, defina `CASTELINHO_DIST_DIR=.next-admin-reports` e execute `npm run build`. Esse modo usa a mesma base separada de apresentação e as mesmas contas da equipe da apresentação. O primeiro acesso deve ser preparado explicitamente pelo responsável, conforme as instruções abaixo.

Site da Pizzaria Castelinho com pedidos, conta de clientes e painel administrativo. Projeto independente em Next.js, Node.js e SQLite, executado no seu computador ou em um servidor Node.

## Começar no Windows

Requer Node.js 24 ou superior e npm. Nesta pasta:

```powershell
npm install
npm run setup
npm run admin:setup
npm run dev
```

Abra **http://localhost:3000**. O comando do primeiro administrador pede nome, e-mail e senha no terminal; a senha não é exibida. Ele cria uma identidade exclusiva da equipe quando ainda não existe administrador ativo. Os demais acessos são criados em Funcionários, pelo painel. Não há usuário ou senha de administrador padrão.

`npm run setup` prepara o arquivo privado `.env.local`, gera a chave de sessão somente quando ela está ausente e aplica as migrações. O banco começa sem clientes, pedidos ou vendas de demonstração. O cardápio original da pizzaria está incluído.

## O que está implementado

- Cardápio com 67 sabores, 59 bebidas e sucos, tamanhos e acréscimos configuráveis.
- Cadastro e login com e-mail e senha, sessão protegida por cookie HttpOnly e saída da conta.
- Nome, telefone, e-mail de acesso e até oito endereços, com principal, complemento, referência, cidade, estado e CEP opcional.
- Endereços e pedidos privados por conta. Os pedidos mantêm os dados usados na compra, mesmo após editar o cadastro.
- Pedido com ou sem conta. Visitantes acompanham o último pedido e o chat neste navegador. A sacola é preservada durante o login.
- Histórico e acompanhamento do pedido, incluindo confirmação Pix quando a integração de pagamento estiver configurada.
- Painel `/admin` com pedidos, cozinha, clientes, cadastros, vendas, bairros, exportação e configurações.
- Área da equipe em `/equipe/entrar`, com contas, sessões e senhas separadas dos clientes. Administrador com gestão completa, Atendimento com pedidos e Cozinha com fila de preparo.
- Cadastro, função, desativação e redefinição de senha dos funcionários pelo administrador. A cozinha não recebe dados de entrega ou valores financeiros.

## Clientes e equipe

Clientes podem pedir como visitantes ou entrar em `/conta` para usar endereços salvos e consultar o histórico. Funcionários entram em **/equipe/entrar**; o painel fica em `/admin` e mostra somente as ferramentas permitidas à função. O rodapé do site contém a entrada Área da equipe. Não há cadastro público de funcionários nem login Google para a equipe.

O primeiro responsável cria seu acesso local com `npm run admin:setup`. Esse comando não promove contas de clientes nem transforma funcionários existentes em administradores. A partir daí, use **Funcionários** para criar acessos, escolher funções, redefinir senhas e desativar pessoas. É possível alterar a própria senha em Minha senha. Mudanças de função, desativação e redefinições encerram as sessões afetadas. A sessão da equipe dura até oito horas.

Cadastros de clientes e eventuais permissões antigas permanecem preservados no banco, mas não concedem acesso à nova área. O responsável precisa preparar seu acesso independente. Nenhuma senha ou conta antiga é copiada pela migração.

Para preparar o primeiro responsável **na base separada da apresentação**, inicie a apresentação e execute manualmente `npm run admin:setup -- --presentation` em outro terminal local. Esse comando pede as credenciais escolhidas pelo responsável. Iniciar o site ou o túnel nunca cria contas ou senhas automaticamente. O acesso assim preparado pertence somente à apresentação; a instalação normal continua independente.

## Preços, preparo e impressão

Nos tamanhos originais, o acréscimo de sabor especial (inteira / por sabor especial na mista) é de R$ 15 / 10 na pequena, R$ 20 / 15 na média e R$ 30 / 20 na grande. Três sabores usam o mesmo adicional por sabor especial de duas metades. A fração do relatório continua proporcional. O preço base e a borda são independentes. As políticas de média, proporcional e maior valor continuam disponíveis para tamanhos personalizados.

Em **Pedidos**, use **Imprimir manualmente** na lista para abrir a prévia (e escolher a via e largura do papel), ou abra o pedido, escolha a via do cliente, da cozinha ou do entregador e clique em **Imprimir cupom**. A via do entregador só aparece em entregas. O QR Pix válido e pendente também aparece na via da cozinha. Três sabores permanecem identificados por 1/3 na nota; o valor segue a regra de meia pizza acima.

Na entrega, o pedido passa por **Recebido → Em preparo → Enviado → Entregue**. Na retirada, a equipe marca **Pronto** antes de entregar. O Pix entra em Recebido após a aprovação. A conclusão exige pagamento confirmado.

Em **Operação e impressão**, selecione **Neste dispositivo pelo navegador** para imprimir no computador da pizzaria quando o site estiver em outro servidor ou aberto por túnel. Escolha **80 mm**, salve e clique em **Imprimir teste**. Selecione a impressora do PDV em **Destino** na janela do Chrome. A preferência de largura fica salva nesse navegador para o endereço atual do site. Cada impressão depende da confirmação na janela do navegador.

Para imprimir automaticamente, use **No Windows do servidor** com uma impressora instalada nesse Windows. A preferência do navegador não desliga a impressão automática do servidor. Confira a fila antes de imprimir outra via.

## Chat dos pedidos

O cliente abre **Falar com a equipe** no acompanhamento do pedido ou em Minha conta > Meus pedidos. As respostas geram contadores na conta. Funcionários usam **Conversas** ou o chat nos detalhes do pedido. A cozinha acessa apenas pedidos recebidos, em preparo ou prontos para retirada. Atendimento e administração continuam atendendo as outras etapas.

O histórico é privado por pedido e usa as sessões já existentes. Cada funcionário tem seu próprio marcador de leitura, e o cliente vê quando alguém da equipe visualizou a mensagem. Mensagens antigas podem ser carregadas pelo botão de histórico. O texto aceita até 2.000 caracteres; novas tentativas de envio não duplicam uma mensagem já recebida. Há limites de envio contra abuso.

A conversa aberta atualiza a cada três segundos; a caixa de entrada da equipe, a cada cinco, e os contadores de clientes, a cada oito. Abas em segundo plano suspendem essas consultas até voltarem a ficar visíveis. A primeira versão usa texto e avisos dentro do site. Não depende de serviço externo de mensagens. Alterações combinadas no chat precisam ser confirmadas pela equipe e não mudam o pedido automaticamente.

## Arquivos e dados

O banco fica em `data/castelinho.sqlite` por padrão. Para usar outro caminho, configure `DATABASE_PATH` no ambiente. O arquivo `.env.local`, o banco, backups, dependências e saídas de testes ficam fora do Git. O repositório contém código, migrações e configurações de exemplo.

Pare o servidor antes de copiar a pasta `data` para um backup. Guarde também uma cópia privada do arquivo de ambiente. Não envie dados dos clientes ou chaves para o GitHub.

## Ativar os serviços externos

### Integrações em produção

Use o domínio HTTPS da pizzaria em `APP_URL`, mantenha o arquivo SQLite em volume persistente com backups e guarde uma chave aleatória estável de pelo menos 32 caracteres em `BETTER_AUTH_SECRET`. As credenciais salvas em **Admin → Integrações** são cifradas com uma chave derivada de `INTEGRATIONS_KEY` ou, na ausência dela, de `BETTER_AUTH_SECRET`. Guarde essa chave separadamente do banco. Trocar a chave exige recadastrar as credenciais. Se qualquer variável de um provedor estiver preenchida na hospedagem, configure o par inteiro lá ou limpe as duas e reinicie para usar o painel. A apresentação bloqueia as integrações.

**Google** — Siga [o guia de login](docs/LOGIN-GOOGLE.md). O login social é exclusivo dos clientes e mantém contas existentes separadas.

**Recuperação de senha:** configure `RESEND_API_KEY` e um remetente autorizado em `CUSTOMER_EMAIL_FROM`. Sem essa configuração, o sistema não oferece envio de recuperação nem simula que enviou uma mensagem. Quem está conectado pode alterar a senha em Minha conta. A confirmação de propriedade do e-mail por mensagem não está habilitada nesta versão.

**Pix** — Em **Integrações**, copie a URL de notificações para Webhooks de pagamentos do Mercado Pago. Salve o Access Token e a assinatura secreta de produção no painel com sua senha administrativa. Como alternativa, use `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` na hospedagem. Em **Configurações**, ative o Pix e salve. Antes de divulgar a loja, teste um pedido de baixo valor e confira se a confirmação automática aparece uma única vez. O servidor confere a assinatura, consulta a operadora e compara pedido, moeda e valor. Pagamentos recebidos após cancelamento exigem acompanhamento da devolução.

**Cartões:** não estão habilitados. Nenhum número de cartão ou código de segurança é aceito no cadastro. A implementação futura deverá usar a tokenização do provedor de pagamento.

## Publicar em um servidor próprio

```powershell
npm ci
npm run build
npm start
```

Configure `APP_URL` com o endereço definitivo. Para receber conexões pela rede, configure `HOST=0.0.0.0`; o padrão é `127.0.0.1`. Use HTTPS no domínio público, com um proxy como Nginx ou a infraestrutura da hospedagem. Se estiver atrás de um proxy que substitui `X-Forwarded-For` pelo IP real, configure `TRUST_PROXY=1` e bloqueie o acesso direto ao servidor Node. Sem isso, o limite de tentativas é compartilhado por todos os acessos. O servidor precisa de um volume persistente para o SQLite. Não use armazenamento temporário de funções para o banco.

O acesso público só deve ser liberado depois de configurar o administrador, os dados da pizzaria, bairros, taxas, horários e pagamentos. Configure os serviços externos no ambiente do servidor, nunca no código. A telemetria do framework fica desativada pelos comandos do projeto.

## Apresentação por link temporário

Com o build pronto e o Cloudflare Tunnel instalado, dê dois cliques em `APRESENTAR.cmd`, ou execute `npm run present`. O iniciador abre uma base separada, sobe o site e mostra os links públicos do cardápio e do painel. Mantenha a janela aberta e o computador conectado. Use Ctrl+C para encerrar. Nenhum administrador, cliente ou pedido é criado automaticamente.

Se o Cloudflare falhar por DNS, permissão de rede ou instalação ausente, o iniciador informa a causa e mantém o site em modo local, com `APP_URL` configurado para o endereço local. Não repete a mesma tentativa de túnel nem mantém um link público antigo nos atalhos. Para abrir sem tentar o túnel, execute `npm run present:local` ou dê dois cliques em `APRESENTAR-LOCAL.cmd`.

Se a porta 3035 estiver ocupada, o iniciador escolhe uma porta livre entre 3036 e 3045, sem encerrar o outro site. Os atalhos `outputs/ABRIR-SITE.url`, `outputs/ABRIR-ADMIN.url` e `outputs/ABRIR-LOCAL.url` apontam para a apresentação atual. Um link público só é marcado como verificado depois que responde por HTTP. Uma falha posterior do servidor ou de um túnel já criado permite até três tentativas de restabelecimento. Ao executar pelo próprio Windows, mantenha a janela aberta; a apresentação não depende da continuidade de uma sessão de ferramentas. Esse modo não substitui uma hospedagem permanente.

## Verificação

```powershell
npm run typecheck
npm test
npm run build
```

Os testes exercitam autenticação real, permissões, isolamento de endereços e pedidos, preços, idempotência, recebimentos e relatórios em um SQLite temporário. Não criam clientes no banco de uso normal. As migrações em `drizzle/` são versionadas e verificadas por hash; não altere uma migração já aplicada.

O site ainda não sincroniza automaticamente pedidos, preços e estoque com o PDV instalado. Use a operação web no navegador enquanto essa integração não estiver disponível. O sistema não implementa emissão fiscal nem dispara reembolsos automaticamente.

## Recursos visuais

Logo fornecida pela pizzaria. Fotografia ilustrativa: [Unsplash](https://images.unsplash.com/photo-1513104890138-7c749659a591). Fontes locais Barlow Condensed e Outfit, com licenças em `public/fonts/`. Ícones Phosphor e Lucide pelo React Icons.
