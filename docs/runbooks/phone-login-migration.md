# Acesso por celular e senha, migração gradual

## Estado

O Planora permite usar **celular E.164 + senha** na tela de login para **contas com número verificado previamente e vinculadas com segurança**. O caminho existente de e-mail e senha continua ativo para contas antigas e recuperação compatível. Este passo **não** envia mensagens WhatsApp, SMS ou e-mail, portanto não cobra por cada login. Não é uma migração integral de identidade.

### Arquitetura

- API `POST /api/auth/sign-in/phone` aceita `{phoneNumber,password,rememberMe?}`. A API busca no banco de **identidade** um telefone marcado como verificado; então delega o teste da senha, a sessão e o segundo fator ao manipulador oficial já configurado do Better Auth. Nunca devolve o e-mail associado ao número.
- O mesmo controle de tentativas por conta protege a entrada por telefone; o valor de chave é derivado por HMAC, nunca gravado em texto claro. A política de proteção adicional por IP da autenticação existente permanece.
- Alteração SQL é somente aditiva: `phoneNumber` único (nullable), `phoneNumberVerified=false` por padrão. Nada preenche números, altera IDs, redefine senhas, concede acessos ou invalida sessões automaticamente.
- Números só são aceitos em E.164 com DDI explícito, ex.: `+5516999999999`. A interface permite espaços, parênteses e hífens.
- **Sem verificação de posse implementada ainda**, nenhuma conta antiga passa automaticamente a acessar por telefone. Não defina `phoneNumberVerified=true` somente porque alguém digitou um número; é preciso verificar titularidade por canal confiável e autorização do vínculo.

### Pendências antes de remover e-mail

1. Implementar o vínculo por usuário/convite autenticado com confirmação da posse do número, preferivelmente via webhook oficial assinado de mensagens WhatsApp iniciadas pelo usuário; aplicar expiração, uso único, deduplicação e limite de tentativas.
2. Migrar convites, criação de empresa, primeiro administrador e recuperação de senha para celular sem e-mail externo. Senha esquecida não pode ser recuperada só por posse de um chip, especialmente no Superadmin; manter o MFA e duplo controle.
3. Integrar passkeys/WebAuthn usando o plugin auditado compatível com Better Auth, com tabela, UX de registro/revogação e teste real em navegadores e HTTPS. **Passkeys ainda não foram habilitadas**.
4. Testar no localhost HTTPS e no dispositivo físico; só depois retirar a dependência SMTP dos fluxos legados.

WhatsApp permanece opcional. O módulo de parser de webhook existente não é um serviço de verificação ativo. Não use bibliotecas não oficiais do WhatsApp Web para autenticação.


## Verificação opcional por mensagem WhatsApp iniciada pelo usuário

A partir da migração \`0098_whatsapp_phone_proof\`, usuários autenticados podem **vincular o primeiro celular** em \`/configurar-celular\`. A operação exige a senha atual e, para o Superadmin, o MFA recente já exigido pelo restante da plataforma. Contas sem senha local e alteração de um celular já verificado exigem um processo independente de suporte. Nenhum número é migrado ou marcado como verificado automaticamente.

Configure segredos fortes, todos diferentes entre si e de \`BETTER_AUTH_SECRET\`:

\`\`\`env
PLANORA_WA_BUSINESS_PHONE=+5516999999999
PLANORA_WA_PHONE_NUMBER_ID=123456789012345
PLANORA_WA_APP_SECRET=<app-secret-meta>
PLANORA_WA_VERIFY_TOKEN=<token-secreto-de-inscricao>
PLANORA_WA_CHALLENGE_KEY=<chave-independente-hmac>
\`\`\`

Configure **somente** \`GET/POST /api/whatsapp/webhook\` em um host HTTPS público controlado pela empresa. O webhook deve ser roteado ao serviço, sem expor PostgreSQL nem endpoints administrativos. O GET da Meta confirma o verify token. O POST valida \`X-Hub-Signature-256\` nos bytes brutos; recebe apenas mensagens inbound de texto cujo \`phone_number_id\` é o configurado. Nenhuma mensagem de resposta é enviada. Na interface, o usuário clica em Abrir WhatsApp e **envia manualmente** o texto pré-preenchido.

O desafio é de 192 bits, armazenado só em HMAC, vence em cinco minutos, pertence a um usuário **e à sessão de navegador que o iniciou**, só permite uma tentativa ativa e é consumido uma única vez. \`wamid\` é armazenado somente como HMAC para deduplicação. Falhas e entradas são limitadas; não se gravam textos recebidos nem números extras. A conclusão não é feita pelo webhook: precisa de um POST autenticado da sessão iniciadora. Após a conclusão, apenas esse celular previamente comprovado pode ser usado em \`/api/auth/sign-in/phone\` com a senha da conta.

**Validação externa pendente:** conta Meta Business, telefone real, assinatura e webhook HTTPS acessível, ensaio contra replays/SIM swap, teste em Android/iOS e política de retenção e LGPD. Não declarar operação comercial homologada antes disso. A existência de um número de WhatsApp não basta para restaurar a senha de Superadmin; o fluxo de recuperação continua independente. Passkeys possuem integração opcional via plugin oficial, detalhada em `docs/runbooks/passkeys.md`, mas dependem de configuração e teste físico de WebAuthn antes de ativação comercial.
