## Homologação isolada de correções (19/11/2026, schema v9)

Commit de código validado: `4ed2a22aa436c87858b3747113ec9682be1f0be1`. A cópia isolada em Vercel Sandbox Node.js v24.22.3 teve **139/139 arquivos de código/configuração/testes selecionados comparados por SHA do GitHub**. Resultados reais: **91/91 testes Node**, **9/9 em produção simulada**, **7/7 stress determinístico**, **4/4 backup/recuperação**, **45/45 E2E Chromium**, **4/4 compatibilidade Chromium/Firefox/WebKit/mobile**, `npm run lint` aprovado, `npm run build` aprovado e `npm audit --audit-level=moderate` aprovado (sem alertas).

Reparos incluídos na PR #127: estado concorrente do provisionamento preservado, fila persistente criptografada e idempotente de OTP WhatsApp, resistência à enumeração por latência do provedor, reenvio com backoff, desvinculação com provedor desativado, MFA do Superadmin obrigatório no contexto de produção, limite de hash custoso, dependências de desenvolvimento corrigidas, ESLint como gate no CircleCI, remoção de dependabot GitHub Actions e desafio de vínculo isolado por sessão com migração v9. A `main` permanece intacta.

**Não confundir testes isolados com publicação/homologação real**: o CircleCI remoto do SHA final não foi confirmado; faltam credenciais Meta, envio e recebimento real de templates, infraestrutura HTTPS/offsite, observabilidade e ensaio de incidentes. Nada do Food operacional foi implementado. Produção comercial permanece NO-GO.


## Correção v9: isolamento entre sessões de vínculo (19/11/2026)

A idempotência de OTP para **vincular** números agora é limitada à mesma sessão que confirmou senha e MFA. Duas sessões legítimas distintas não compartilham um código que só a primeira poderia validar. Armazenamos apenas o HMAC da sessão, nunca o token bruto, na coluna aditiva `whatsapp_challenges.link_session_hash`. Solicitações repetidas na mesma sessão continuam idempotentes; quando uma nova sessão inicia um vínculo, o desafio antigo é revogado e um novo código é criado. Duas regressões HTTP cobrem o comportamento.


## Correções de segurança, confiabilidade e privacidade (19/11/2026, schema v8)

- Envios de OTP são feitos por worker após a resposta HTTP, com **fila SQLite persistente**. O HTTP público não espera a latência da Meta; números desconhecidos não disparam envio e recebem a mesma resposta pública.
- Códigos da fila ficam temporariamente **criptografados por AES-256-GCM**, com chave derivada do segredo local. Após aceitação pela Meta, a fila descarta o texto cifrado e conserva somente o hash de verificação do desafio.
- Solicitações repetidas para a mesma conta/telefone/finalidade durante os cinco minutos **reutilizam o desafio** e não reordenam códigos. Falhas transitórias de envio são retomadas até três vezes com backoff; leases permitem recuperação após reinício. A aceitação da API **não comprova entrega**.
- Em produção, **Superadmin exige MFA TOTP** para operações privilegiadas. A conta sem MFA só consegue realizar o cadastro do autenticador e operações comuns, não acessar o painel administrativo nem usar OTP WhatsApp como atalho.
- Desvinculação de telefone funciona mesmo sem configuração Meta; precisa da senha e MFA quando ativo.
- O servidor deve ficar ligado para despachar a fila, e a equipe precisa monitorar falhas de envio. Sem credenciais Meta reais, o recurso fica desligado. CircleCI remoto e homologação externa permanecem pendentes.

# Login por WhatsApp no Planora (PR #127, v7)

**Situação:** a implementação está na branch e possui testes locais. Ainda não há credenciais nem número comercial Meta configurados e **a entrega real de códigos não foi homologada**. Sem credenciais oficiais, o login por WhatsApp fica desabilitado.

## Fluxo implementado

1. Entrar na conta existente com e-mail e senha e abrir Segurança > Login por WhatsApp.
2. Solicitar vínculo de um número internacional (por exemplo +5516999999999), confirmando senha e MFA existente.
3. Receber um código de 6 dígitos por template AUTHENTICATION da WhatsApp Business Platform e confirmá-lo na página. Só depois o número passa a pertencer à conta.
4. No próximo acesso, escolher WhatsApp na página de login, receber um novo código e confirmar. Contas com TOTP exigem **ambos** os fatores. Um OTP é válido por 5 minutos e só pode ser usado uma vez.
5. Para mudar ou desvincular o número, confirmar senha e MFA. As sessões anteriores são revogadas.

**Não** é autoinscrição pública por telefone e não substitui o e-mail/senha para recuperação. Nenhum módulo operacional do Planora Food foi criado.

## Configuração oficial da Meta

Habilitar o produto WhatsApp Business Platform Cloud API, com número empresarial REMETENTE e token autorizado a enviar mensagens. Criar e obter aprovação de um template **AUTHENTICATION** com OTP e botão Copy Code, no idioma escolhido. Um simples link wa.me não comprova posse do telefone.

Variáveis opcionais no ambiente privado do servidor:
- WHATSAPP_ACCESS_TOKEN: token sigiloso, nunca no Git ou navegador
- WHATSAPP_PHONE_NUMBER_ID: ID numérico do número remetente empresarial
- WHATSAPP_AUTH_TEMPLATE: nome do template OTP aprovado
- WHATSAPP_TEMPLATE_LANGUAGE: padrão pt_BR
- WHATSAPP_API_VERSION: padrão v27.0

A presença parcial/inválida das credenciais interrompe a inicialização; ausência completa desabilita o serviço. O backend envia POST HTTPS ao endpoint graph.facebook.com/<versão>/<phone-number-id>/messages, tipo template, com OTP como variável de corpo e do botão Copy Code (sub_type url). A aceitação do envio pela Meta **não prova entrega no celular**.

Mensagens AUTHENTICATION podem ser tarifadas pela Meta; confirmar preço, limite e consentimento antes da ativação. Não prometer gratuidade ilimitada.

Fontes:
- https://developers.facebook.com/documentation/business-messaging/whatsapp/overview
- https://www.postman.com/meta/whatsapp-business-platform/request/6vkv46u/create-authentication-template-w-otp-copy-code-button
- https://developers.facebook.com/docs/whatsapp/pricing

## Banco, segurança e endpoints

Migração SQLite v7 aditiva: coluna UNIQUE opcional users.whatsapp_phone; tabela whatsapp_challenges com hash HMAC-SHA256 de código associado a usuário/telefone/finalidade e expiração de 5 minutos; whatsapp_limits registra rate limits por IP e telefone com HMAC. Não salva código em texto puro, corpo HTTP retornado, URL, console ou cookie. O próprio telefone é guardado apenas para vincular conta e entregar os códigos, sujeito a regras LGPD.

A solicitação a número desconhecido retorna mensagem genérica para não enumerar contas. Limites persistentes de solicitações/erros, máximo de 5 erros por desafio, origem exata em mutações, login e consumo do OTP na mesma transação, cookie somente após COMMIT. MFA existente não é ignorado.

Rotas:
- GET /api/auth/whatsapp/availability
- GET /api/auth/whatsapp/status (exige sessão)
- POST /api/auth/whatsapp/link/start (exige sessão, senha e segundo fator quando ativo)
- POST /api/auth/whatsapp/link/verify (exige sessão e código)
- POST /api/auth/whatsapp/unlink (exige sessão, senha e segundo fator)
- POST /api/auth/whatsapp/login/start (solicitação pública e genérica)
- POST /api/auth/whatsapp/login/verify (OTP, mais MFA quando ativo)

Todos os POST exigem Origin exata e JSON.

## Testes e bloqueios de produção

A suíte testa vínculo, token único, reuso negado, MFA, conta desconhecida/inativa, Origin, senha, limites e desvínculo, sem enviar mensagens externas. CircleCI é o único CI automático aceito; CI remoto precisa passar na SHA exata.

Antes de clientes reais faltam credenciais e template Meta válidos, demonstração no próprio WhatsApp, controle de custo, política de consentimento, prevenção de número reciclado/comprometido, monitoramento e revisão independente, TLS/backup offsite e aprovação de CI. A main não foi modificada nesta etapa.

## Isolamento de sessão na vinculação

O OTP de **vinculação** fica associado criptograficamente ao token de sessão que comprovou senha e MFA ao solicitar o código. Ele não pode ser confirmado de outra sessão, nem após logout seguido de novo login. O token não é armazenado em texto no banco e é usado apenas como entrada de HMAC. O OTP de **login**, que é anônimo, continua independente de sessão. Dois testes HTTP adicionais cobrem essa fronteira.

## QA pós-reforço WhatsApp (19/11/2026; código `b03fdedd`)

Em Vercel Sandbox Ubuntu com Node v24.22.3 e **136/136 hashes de código, testes e assets conferidos com a PR**, todos os testes passaram: **83/83 Node**, **9/9 produção simulada**, **4/4 recovery**, **7/7 stress determinístico**, **44/44 Playwright Chromium**, **4/4 compatibilidade entre browsers**, build TypeScript/Vite PASS e `npm audit --omit=dev --audit-level=high` com **0 alertas**. Inclui **10/10 testes específicos de login/vínculo WhatsApp**, sendo dois novos para isolamento da sessão de autorização.

Esses resultados são **do sandbox** e usam um remetente de teste injetado; não atestam mensagem entregue por WhatsApp, integração Meta com credenciais reais, CircleCI remoto verde, deploy nem produção. `main` inalterada, PR #127 aberta.

