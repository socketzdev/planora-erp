# ADR 007: celular + WhatsApp iniciado pelo usuário, sem e-mail transacional

Data: 2026-11-14
Estado: **direção de produto escolhida; login por celular para números previamente verificados implementado de forma aditiva em 0097; vínculo, passkeys e WhatsApp continuam pendentes**.
Escopo inicial: Planora Superadmin, Food e usuários convidados. Nenhum login atual deve ser desligado ou migrado silenciosamente.

## Decisão de produto

- Substituir o **e-mail visível como identificador de conta** por telefone celular em E.164 (ex.: `+5516999999999`).
- Não exigir serviço SMTP, envio de links por e-mail, gateway de SMS, Twilio ou envio pago de códigos WhatsApp na experiência-alvo.
- Usar a **WhatsApp Business Platform Cloud API oficial da Meta** para receber uma mensagem que o próprio usuário decide enviar. Essa opção não envia códigos proativamente e não exige mensagens de saída.
- Preferir autenticação de rotina com **telefone + senha** (Better Auth possui plugin `phoneNumber` para login com senha). O WhatsApp é usado para **comprovar o número** no cadastro/alteração, ou opcionalmente confirmar um desafio sem senha, não necessariamente em cada acesso.
- **MFA TOTP obrigatório para operadores de plataforma continua ativo.** Recuperação de administrador precisa de dois custodiantes e auditoria independente, não basta ter o WhatsApp.

### Comportamento-alvo

1. Usuário fornece celular. API normaliza E.164, inicia desafio aleatório de 192 bits e o guarda **somente como hash HMAC** em uma linha persistida, com `created_at`, `expires_at` (até 5 minutos), `attempt_id`, operação, usuário/convite pretendido, sessão do navegador e `consumed_at` opcional.
2. O navegador oferece **Abrir WhatsApp** via `wa.me/<numero_do_planora>?text=PLANORA%20VERIFICAR%20<desafio>`. A mensagem é apenas pré-preenchida; **o usuário precisa enviá-la**.
3. O webhook oficial recebe mensagem de usuário. Antes de processar, valida `X-Hub-Signature-256` sobre o **corpo bruto**, usando o Meta App Secret. Se a assinatura, o `phone_number_id` da conta oficial, o número do remetente ou o texto estiverem errados, não aprova o desafio.
4. Um serviço de verificação consulta a tentativa por hash. Exige associação exata ao telefone reivindicado, prazo, estado pendente, origem da operação e vínculo à sessão solicitante. Consome uma única vez **atomicamente** no PostgreSQL, gravando deduplicação do `wamid`.
5. A confirmação é consultada somente pelo **navegador que iniciou** o desafio, em rota com proteção de sessão/CSRF, rate limiting e resposta neutra para evitar descoberta de contas. O webhook **jamais recebe permissão para conceder admin, ativar empresa ou trocar senha diretamente**.
6. Para cadastrar/vincular conta, exigir vínculo/autorização prévia apropriada. Migração das contas atuais deve manter IDs, `account`, `session`, papéis, MFA e relacionamentos; telefone não pode reivindicar uma conta existente sem sessão autorizada e conferência humana.
7. Telefone é um identificador que pode ser reciclado pela operadora. Mudança, roubo do celular ou recuperação de conta exigem regras independentes, especialmente em usuários Superadmin. Limitar novas tentativas, armazenar apenas dados necessários e definir prazo de retenção conforme LGPD.

### Delimitação do custo, em 14 de novembro de 2026

- Mensagens que **o usuário envia à empresa**: sem cobrança da Meta. Fonte oficial: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/
- Mensagens de **autenticação enviadas pela empresa**: categoria de template **cobrada por entrega**. Portanto, não usar OTP outbound quando o requisito for tarifa Meta de R$ 0.
- Desde **1/10/2026**, a Meta dá 1.000 **mensagens de serviço outbound** gratuitas por número empresarial/mês, cobrando a partir da 1.001ª; não existe envio ilimitado gratuito. Este desenho não precisa mandar resposta alguma ao usuário.
- **Não prometer custo TOTAL de R$ 0**: número da empresa, internet, disponibilidade, serviço de recepção de webhook e meios para disponibilizar HTTPS público têm custos ou limitações de free tiers; termos comerciais e regras podem mudar. Integradores intermediários também podem cobrar por mensagem.
- Sem Meta Business Account/Cloud API, número empresarial habilitado e **webhook HTTPS alcançável publicamente**, `wa.me` apenas abre o chat; não comprova o celular automaticamente. Em localhost, considerar gateway/túnel seguro para receber **somente webhook**, não expor API administrativa ou PostgreSQL. Não depender de um tunnel gratuito para produção comercial.

### Opções avaliadas

| Estratégia | Custo Meta | Limites |
| --- | --- | --- |
| WhatsApp Cloud API, verificação **inbound-only** | zero mensagens cobradas enquanto nenhuma mensagem é enviada pelo negócio | usuário envia mensagem, configurações oficiais + webhook externo obrigatório |
| Cloud API, OTP de template enviado pelo negócio | pago por mensagem entregue | solução padrão oficial, preço por país |
| Cloud API, resposta livre na janela de 24 h | 1.000 mensagens de serviço gratuitas/mês/número, depois cobradas | desde 1/10/2026; não garante R$ 0 permanente |
| WhatsApp Business App com atendimento manual | aplicativo gratuito | **não** gera webhook oficial automático por si; validação humana não escala |
| Bots não oficiais usando WhatsApp Web/QR (Baileys, whatsapp-web.js e similares) | sem tarifa API, mas sem suporte oficial | fragilidade, riscos de bloqueio, indisponibilidade e comprometimento de sessão; **rejeitado para login** |

Fontes: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ ;
https://developers.facebook.com/docs/graph-api/webhooks/getting-started/ ;
https://better-auth.com/docs/plugins/phone-number ;
https://business.whatsapp.com/policy/preview?lang=pt_BR

## Implementação entregue neste ADR

O módulo puro `apps/api/src/auth/whatsapp-inbound.ts` fornece:
- normalização conservadora de números recebidos da Meta;
- geração de desafio aleatório de 192 bits;
- composição de link de WhatsApp **sem envio**;
- HMAC do desafio (para futura persistência);
- verificação de assinatura do webhook com `timingSafeEqual`;
- extração de candidatos apenas de mensagens de texto para o número empresarial esperado.

Os testes em `apps/api/test/whatsapp-inbound.test.mjs` exercitam assinaturas forjadas, payloads alterados, remetentes, tamanho, duplicidade, IDs e desafios. **Nenhuma rota HTTP, alteração de identidade, migração SQL, envio de WhatsApp, conta Meta ou ligação com login foi ativada.** Os candidatos produzidos **não** são credenciais nem aprovação de login.

## Próximas etapas, sem interromper as contas existentes

1. Adicionar tabela de tentativas e `phoneNumber`/verificação a Better Auth com migração SQL aditiva e grants restritos para a identidade. Não usar telefone como e-mail fictício enviado ao usuário; se a biblioteca exigir e-mail interno, defini-lo como um identificador técnico opaco, sem entrega e sem conflitar com contas existentes.
2. Criar endpoints de início/status/cancelamento com sessão do navegador vinculada, expiração, limites por IP, usuário e celular; webhook GET de inscrição, POST com corpo bruto/assinatura e persistência atômica. Conferir deduplicação e não armazenar mensagens arbitrárias.
3. Integrar o plugin Better Auth phone-number após verificar contratos da versão travada (`1.7.14`); **não** habilitar um `sendOTP` falso nem `requireVerification` se o webhook ainda não estiver pronto. Testar sign-in por telefone + senha, cadastro restrito por convite e recuperação autorizada.
4. Atualizar frontends e APIs: login, convite, atribuição de responsável, usuários garçons, diretório, formulários de cadastro, relatórios, recovery, logs e testes. Preservar dados históricos e validar rollback do schema.
5. Configurar Cloud API em conta empresarial, webhook público HTTPS, app secret em gerenciador de segredos, `phone_number_id` fixo, política de consentimento/privacidade e ensaios em celular real.
6. Só então desativar e-mail do usuário, SMTP e recursos de redefinição antigos; não quebrar acesso de admins ou clientes existentes até migração verificada.

### Critérios de aceite

- Sem mensagem outbound no fluxo gratuito e sem cobrança de API Meta medida nos eventos.
- Um cliente A não consegue comprovar o telefone B, nem aprovar desafio de outra sessão/navegador.
- Webhook sem assinatura válida, replay, atraso, excesso de tamanho, eventos de status e remetente incompatível falham fechados.
- Conta preexistente não é sequestrada por titular temporário de número reciclado.
- Perda do WhatsApp não desabilita acesso administrativo já protegido por MFA, com recuperação independente.
- Fluxo funciona com conta Meta oficial e número real no ambiente de homologação, incluindo recuperação, revogação, rollback, LGPD e auditoria.

**Status de produto: decidido. Status de autenticação por WhatsApp: infraestrutura inicial, ainda NÃO funcional para login.**
