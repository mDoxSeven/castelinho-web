# Ativar o login com Google

O código já inclui o provedor Google, mas a pizzaria precisa criar um aplicativo próprio. Não há credenciais compartilhadas ou de demonstração.

1. Abra o [Google Cloud Console](https://console.cloud.google.com/apis/credentials) na conta responsável pela pizzaria e escolha ou crie um projeto.
2. Configure a identificação do aplicativo, o contato de suporte e o público na área de autenticação do Google. Use somente os dados básicos necessários ao login: identificação, nome e e-mail.
3. Crie uma credencial OAuth do tipo **Aplicativo da Web**.
4. Para uso local na porta padrão, cadastre a origem `http://localhost:3000` e o endereço de retorno:

   ```text
   http://localhost:3000/api/customer-auth/callback/google
   ```

5. Quando houver um domínio definitivo, adicione sua origem HTTPS e o retorno `https://SEU-DOMINIO/api/customer-auth/callback/google`. Configure a mesma origem em `APP_URL`.
6. Coloque o ID e a chave secreta nas variáveis privadas `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`, no arquivo `.env.local` ou no ambiente da hospedagem. Não envie esses valores ao repositório.
7. Reinicie o servidor. O botão Google fica disponível quando as duas variáveis estão preenchidas. Teste o ciclo completo de entrada e saída com um usuário autorizado no aplicativo do Google antes de liberar aos clientes.

Use o mesmo hostname ao configurar e testar: `localhost` e `127.0.0.1` são origens diferentes para OAuth. Se alterar a porta, ajuste também o console e `APP_URL`.

O painel administrativo mostra o endereço de retorno em Integrações. O cadastro não vincula automaticamente uma conta de senha existente somente pela coincidência de e-mail. O Google é usado somente pelos clientes. Os funcionários entram pela Área da equipe com contas próprias; o primeiro administrador é preparado localmente com `npm run admin:setup`.

Referências oficiais: [Configurar cliente Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), [OAuth para aplicações Web](https://developers.google.com/identity/protocols/oauth2/web-server), [Provedor Better Auth](https://better-auth.com/docs/authentication/google).
