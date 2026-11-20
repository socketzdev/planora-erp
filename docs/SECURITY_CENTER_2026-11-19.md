# Planora • Central de Segurança do Superadmin
**Data:** 19/11/2026  
**Branch:** `feat/superadmin-security-rebuild-20261119`  
**Base:** PR #133, `fix/planora-ultra-audit-20261119`  
**Estado:** implementação em PR independente; **não integrada à main nem homologada em produção**.  
**Fora de escopo:** Planora Food operacional, faturamento, módulo financeiro, provedores não configurados.

## Objetivos e decisões de UX

Recriar do zero a superfície `/superadmin/security` com estrutura visual limpa, branco puro e verde-claro como acento, fluidez responsiva real e funcionalidades apoiadas exclusivamente por APIs verificadas. Fontes consultadas: Vercel Web Interface Guidelines, shadcn/ui settings/security patterns, OWASP MFA Cheat Sheet e Security Verification guidance.

- Um hero claro com status legível, sem background verde na tela.
- Os quatro fatores do panorama são **dados reais**: MFA, quantidade de códigos de recuperação, sessões ativas e integração WhatsApp; sem pontuação fictícia nem porcentagens arbitrárias.
- Divisão visual entre proteção (TOTP, WhatsApp, senha) e fiscalização (sessões e linha do tempo de eventos).
- Navegação por âncoras, sem full page reload, com foco nativo e atualização manual de dados.
- Títulos semânticos, labels associadas às inputs, erros `role=alert`, avisos `role=status`, modais Radix com foco e descrição.
- Só mostrar os códigos de recuperação durante a sessão em memória após criação/rotação; nunca usar LocalStorage.
- Preservar os códigos emitidos por **MFA obrigatório** até confirmação explícita de armazenamento. A versão anterior chamava `onMfaEnabled` imediatamente após confirmar e podia desmontar a única tela que continha os códigos.

## 1. Autenticação e recuperação

### TOTP em etapas

1. Confirmar senha atual por endpoint autenticado `/api/auth/mfa/start`.
2. Exibir QR Code gerado em SVG **local**, via biblioteca já existente `@/lib/qrcode.js`, sem imagem de terceiros.
3. Confirmar OTP de 6 dígitos através de `/api/auth/mfa/confirm`.
4. Exibir os 10 códigos de recuperação **em memória**, com ação de cópia e botão explícito `Já guardei os códigos`.
5. Se a conta for de Superadmin com MFA obrigatório, só nesse momento executar o callback de atualização do usuário/controle de acesso.

Quando TOTP já está ativo, permitir rotação de códigos com senha+segundo fator, exibir novos códigos antes de eliminar a vista, e permitir desabilitar somente quando não for obrigatório. O backend mantém sua própria política de desativação em produção. Nenhum botão anula proteção do servidor.

### WhatsApp Meta Cloud API

O mesmo card mostra `disponível` ou `indisponível` conforme provedor e `vinculado` conforme o próprio usuário. Vínculo/troca exige senha, MFA quando habilitado e código recebido por WhatsApp real. Ao confirmar vínculo ou desvincular, uma atualização do overview é disparada. Sem credenciais Meta não simular entrega nem oferecer fluxo de inscrição ilusório. A desvinculação continua disponível para números já vinculados mesmo com o provedor desabilitado.

### Senha

Formulário com senha atual, nova senha de 12–128 caracteres, confirmação explícita da nova senha e fator quando ativo. Bloqueio no cliente para divergência e reutilização óbvia, enquanto o backend valida invariantes e faz invalidação transacional das sessões e convites sob regras do proprietário. O usuário volta para login após sucesso.

## 2. Segurança de sessão e auditoria

### Nova API: `GET /api/auth/security/overview`

Autorização: `requireUser(db,req,config)` com cookie de sessão válido, usando `user.id` **diretamente**, nunca um ID fornecido pelo browser. A rota não tem filtros ou query params para alterar escopo.

**Falha adicional confirmada por RED → GREEN:** ao existir mais de 20 sessões válidas, a consulta anterior retornava apenas as 20 mais recentes e podia esconder a própria sessão atual do usuário que visualizava a página. Um teste reproduziu **0 sessões marcadas como atuais** com 25 sessões artificiais mais novas. A consulta agora prioriza `token_hash` igual ao cookie atual no `ORDER BY CASE`, mantendo o limite 20, sem exibir tokens ou hashes. Teste reexecutado: **2/2 PASS**.

A resposta reúne:

- `email` do próprio usuário autenticado, `mfaEnabled` a partir do segredo cifrado, `remainingRecoveryCodes` a partir de `recovery_codes`;
- `whatsapp.enabled` conforme integração realmente configurada e `whatsapp.phone` conforme conta;
- `sessionCount` de sessões não expiradas (limites de idle e expiração absoluta);
- Até **20 sessões ativas**, cada uma com `current`, `createdAt`, `lastSeenAt`, `expiresAt`, **sem token bruto, hashes, device fingerprint ou IP**;
- Até **12 eventos auditados** de autenticação allowlisted, somente `auth_audit.user_id=user.id`, com nome e data. Sem valores de senha, OTP, recovery code ou dados de outras contas.

Todos os endpoints da API já recebem `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, CSP e HSTS em produção.

### Encerramento global de sessões

O inventário mostra as sessões ativas e identifica o navegador atual. O botão `Encerrar todas as sessões` abre modal de confirmação com senha atual e MFA opcional, chama o **endpoint pré-existente** `POST /api/auth/logout-all` com Origin exata, confirmações sensíveis e invalidação de todas as sessões, inclusive a atual. O frontend chama `onAccessRevoked()` apenas após resposta bem-sucedida. A funcionalidade **não** promete revogar apenas uma sessão, pois não foi criada API para isso; não promete identificar dispositivos ou localização que o servidor não armazena.

## 3. Acessibilidade, responsividade e estados

- Larguras pequenas (390px) testadas com a sidebar administrativa ativa, sem overflow horizontal da página.
- Ações de senha têm botão de revelar/ocultar com acessibilidade sem ambiguidade sobre o label da input.
- Painéis usam `h2` reais e navegação por âncoras.
- Carregamento exibe skeleton e mensagem; falha de API bloqueia ações dependentes do status (fail closed), exibe motivo e botão de retry.
- Formulários exigem senha e códigos válidos localmente antes de enviar, mas a autoridade de validação segue sendo o backend.
- O componente `WhatsappSecurity` mantém estados próprios de carregamento/validação/erro e atualiza a visão integrada quando ocorrem alterações.

## 4. Testes

### RED → GREEN: API

`tests/security-overview.test.mjs` foi executado antes do novo endpoint e falhou **404 vs 401 esperado** para chamadas sem sessão, demonstrando a falta do recurso. Após implementar GET autenticado, passaram testes com dois usuários, sessões válidas/expiradas, exclusão de tokens do JSON, isolamento dos eventos e contagem de códigos. O segundo caso testa `logout-all` já existente contra senha incorreta, Origin indevida e sucesso revogando todas as sessões.

### UI e Superadmin

`tests/e2e/superadmin-security-redesign.spec.ts` cobre: a central e estado real, QR local, cancelamento sem exposição residual de segredo na UI, responsividade 390 px e modal de sessão, fluxo de MFA real com código TOTP e backup codes, rotação e revogação real de login. Duas contas artificiais adicionais foram isoladas **apenas na fixture E2E** para os testes destrutivos não quebrarem o usuário compartilhado do restante do Superadmin.

As suítes existentes de empresas, RBAC, listas, atividades, backups, estresse, OTP, convites e visual responsivo continuam incluídas no plano de regressão. Os resultados finais e seus exit codes são registrados na PR deste trabalho, sem inferir CircleCI remoto.

## 5. Recursos investigados mas não fingidos

- **Dispositivos/IP/localização**: backend atual não coleta metadados. Lista mostra horários e navegador atual com base no token, sem nome de dispositivo inventado.
- **Notificações push de acesso suspeito**: não existe envio nem registro de canal de push, portanto não foi criado botão ilusório.
- **Histórico de sessões revogadas**: o banco guarda log agregado, não atribui fingerprint nem reason por token, portanto mostrar 'histórico de dispositivos' seria falso.
- **WhatsApp real**: não há credenciais Meta válidas nesta revisão. Teste de integração do provedor real ainda pendente.
- **CircleCI**: sem status verde comprovado no SHA exato, PR continua aberta e o merge é proibido.
- **Pentest e infraestrutura real**: testes de sandbox não substituem verificação de HTTPS real, anti-abuso em edge, backups offsite ou auditoria humana independente.

## 6. Referências

- Vercel, Web Interface Guidelines: https://vercel.com/design/guidelines
- shadcn settings patterns: https://www.shadcn.io/blocks/settings-security
- OWASP Multifactor Authentication Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html
- OWASP Authentication Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- Superpowers test-driven development: https://github.com/obra/superpowers
