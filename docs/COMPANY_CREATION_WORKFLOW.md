## Correção da transição para revisão (21/11/2026)

As etapas usam o mesmo fluxo de envio do formulário. Até a etapa 4, o botão Continuar apenas valida os dados da etapa e avança. A requisição de cadastro ocorre na etapa 5, mediante confirmação. O teste de navegação valida a tela de revisão antes de observar a requisição real.

# Novo fluxo de criação de empresa no Superadmin

**Revisão:** 20/11/2026. **Base:** PR #146 mesclada. **Atualização de layout:** `style/company-wizard-illustrated-steps-20261120`. Fonte da implementação: `src/components/superadmin/create-company-dialog.tsx`, `server/admin.mjs`, `server/app.mjs`, `server/billing-plans.mjs` e `src/lib/auth-client.ts`.

## Auditoria corretiva do wizard e da criação (20/11/2026)

Revisão da PR #147 após a seleção de imagens externas. Além das cinco etapas, foram corrigidos defeitos comprovados:

- **Compilação:** `Check` usado no modal de sucesso sem import, agora importado.
- **Imagens externas:** `ProductArtwork` trata falhas/indisponibilidade do CDN com fallback acessível sem impedir o cadastro; na miniatura mobile também. `referrerPolicy="no-referrer"` e AVIF hospedado externamente permanecem.
- **Validações:** nome normalizado na interface da mesma forma que no servidor, campos inválidos recebem foco; telefone precisa conter **8–15 dígitos reais** e usar apenas caracteres admitidos. `server/admin.mjs` agora aplica a regra tanto no cadastro quanto na edição; símbolos isolados como `++++++++` são recusados.
- **Estados:** o plano selecionado é limpo ao concluir uma criação, evitando reaproveitamento por engano. Respostas inválidas de plano/nome/telefone/proprietário oferecem mensagens úteis e retornam ao passo correto.
- **Segurança e recuperação:** `DialogContent` ganhou opção `showCloseButton` (default true); durante `Criando sua empresa` o X desaparece, e Escape/clique externo não fecham a solicitação. Conflito de idempotência **não oferece retry cego**: orienta conferir empresas antes de iniciar outro cadastro.
- **Timeout finito do cliente:** criação tem limite de 45 segundos via `AbortSignal.timeout`; se o servidor não responder, o modal libera retry usando a **mesma chave idempotente**, pois a empresa pode ter sido criada antes da perda da resposta.
- **Replay:** com uma chave existente, `createCompany` passa a retornar a avaliação inicial persistida, **somente se** a requisição anterior solicitava plano e a licença atual ainda está em avaliação efetiva, considerando o vencimento e o estado da empresa; sem reemitir convite ou criar outra assinatura.
- **Testes:** E2E corrigido após troca de SVG por DrawKit; URLs externas testadas de forma determinística em Playwright, com cenário adicional de CDN offline, erro de plano, proteção do modal e conflito idempotente. Testes HTTP incluem validação de telefone e replay com licença.

**Nota de licença:** a [licença geral DrawKit](https://www.drawkit.com/license) permite uso comercial de ilustrações obtidas pela plataforma, mas as URLs utilizadas são **imagens de prévia de coleções hospedadas no site**, não os arquivos individuais de um pacote adquirido/baixado. Antes da publicação comercial, confirmar com a DrawKit se a reutilização direta dessas thumbnails/hotlinks está autorizada e estável. A leitura da licença geral, isoladamente, não garante esses direitos específicos. O sistema depende de internet/CDN.

**Validação:** inspeções estáticas e testes de contrato do código foram executados; **npm build, testes Node reais, Playwright/browser e CircleCI ainda não comprovados**. Esta PR permanece draft até o gate remoto exigido no AGENTS. O módulo Food operacional continua fora do escopo.

---

## O que mudou

O antigo diálogo de largura ~475px foi substituído por um **Dialog shadcn/Radix quase de página inteira**, agora com **até 1180px** de largura, altura máxima de 840px/94dvh e conteúdo dividido em **duas colunas no desktop**. À esquerda, um painel visual fixo com **ilustração grande do produto**. À direita, um assistente com cinco etapas, barra de progresso real de preenchimento, cabeçalho e rodapé fixos, campo focado após avançar e área central rolável. Em mobile, o painel de ilustração fica oculto para priorizar os campos e aparece uma miniatura no passo de seleção; os botões do rodapé se reorganizam sem overflow.

As etapas do formulário são:
1. **Produto:** `RadioGroup` shadcn para **Planora Food**, única opção de cadastro disponível; **Planora Serviços, Comércio e Imóveis** permanecem desabilitados como *Em breve*, mas cada um tem um botão **Prévia** que troca a ilustração sem mudar o produto realmente selecionado.
2. **Empresa:** nome obrigatório (3–100 caracteres) e telefone opcional, com validação ao avançar.
3. **Responsável:** e-mail e WhatsApp opcionais, mas ambos obrigatórios se houver convite. O convite de uso único continua sendo entregue apenas para cópia manual.
4. **Plano:** `Select` shadcn preenchido pelo catálogo real `GET /api/admin/billing/plans`, com valores de referência e avaliação técnica de 14 dias apenas para platform owner.
5. **Revisão:** resumo final com confirmação dos dados antes de criar, sem sugerir que PDV, mesas ou pedidos estejam operacionais.

Após feedback do proprietário, as ilustrações SVG caseiras foram **removidas** do PR: o wizard agora carrega **quatro imagens ilustrativas EXTERNAS do catálogo DrawKit**, diretamente do CDN público `cdn.prod.website-files.com`. Para **Planora Food**, foi selecionada a arte da coleção específica [Food & Restaurant Illustrations](https://www.drawkit.com/illustrations/restaurants-dining-illustrations), centrada em restaurante, comida, mesas e atendimento; Serviços utiliza [Small Business Owners & Artists](https://www.drawkit.com/illustrations/small-business-artists-illustrations), Comércio utiliza [Online Shopping Illustrations](https://www.drawkit.com/illustrations/online-shopping-illustrations) e Imóveis utiliza a coleção paisagística [Landscape & Scenery](https://www.drawkit.com/illustrations/landscape-scenery-illustrations) apenas como prévia conceitual. Estas são **imagens de prévia das coleções** (não ilustrações inéditas produzidas pelo Planora). Licença oficial [DrawKit License](https://www.drawkit.com/license): uso comercial permitido e atribuição não obrigatória, com limitações à redistribuição separada e treinamento de IA. As quatro URLs remotas foram verificadas com HTTP 200 e conteúdo `image/avif` no CDN. **Dependência externa explícita**: a imagem pode não aparecer offline ou se o provedor remover a URL; o cadastro permanece funcional. O progresso de etapas é estado local do formulário, não porcentagem inventada de provisionamento.

### Fluxo ao clicar em Criar empresa

O modal grande fecha **imediatamente**, uma janela menor controlada abre com **Criando sua empresa** e spinner enquanto a requisição real estiver pendente. **Sem percentuais fictícios ou temporizadores de sucesso**. Só após resposta HTTP bem-sucedida surge **Concluído!**, com check animado (respeitando redução de movimento), resumo da empresa/avaliação e botão Concluir. Se um convite foi gerado, o link exclusivo aparece **uma única vez** com copiar; em replay não é reemitido, e a UI orienta como revogar/recriar. Falhas exibem erro real, opção de repetir com a **mesma chave de idempotência** e opção de voltar ao formulário.

## Contrato real de produto e licença

- O cadastro ainda cria somente `platform='food'`, um workspace vazio e isolado com `setup_status='ready'`. **Não cria funcionalidades operacionais de Planora Food.** A nova exceção de branding permite apresentar Planora Food **apenas na seleção explícita do novo modal**, conforme o pedido do proprietário.
- `GET /api/admin/billing/plans`: catálogo de planos `Core`, `Pro`, `Prime` (ou versões e nomes atualizados), com autenticação Superadmin, read-only.
- `POST /api/admin/companies`: admite opcionalmente `planCode` validado no catálogo ativo, além dos campos já existentes. O payload com plano **exige `idempotencyKey` UUID**. O fingerprint inclui plano para proibir que um mesmo request key aponte para contratos diferentes.
- Somente um **platform owner** ativo pode atribuir o plano inicial; `server/billing-authorization.mjs` revalida papel/sessão e MFA de produção **dentro da transação**. Administrador pode criar empresa, mas sem ativar plano; viewer continua sem permissão de criar.
- A atribuição do plano inicia automaticamente **14 dias de avaliação técnica**, `billing_subscriptions.status='trialing'`, `source='trial'`, com referência à **versão imutável** do catálogo e `billing_events('subscription.trial_started')`. **Não há checkout, fatura, cobrança, cartão nem renovação automática.** A licença segue a mesma regra de expiração do Financeiro.
- Cadastro, `company_settings`, workspace vazio, convite opcional, licença e evento de assinatura são escritos **na mesma transação SQLite**. Falha em qualquer etapa desfaz tudo, sem empresa criada parcialmente. Chamadas antigas sem `planCode` continuam válidas, sem licença automática.
- `initialTrial` é exposto apenas quando iniciado no novo cadastro, com `planCode,endsAt,status`. Replays idempotentes respondem a empresa existente e nunca recuperam o token de convite de uso único.

## Compatibilidade e QA

- `tests/company-creation-workflow.test.mjs`: catálogo real, auth, role, Origin, planos arquivados/inexistentes, idempotência, convite, rollback atômico, retrocompatibilidade.
- `tests/e2e/company-create-wizard.spec.ts`: dimensões do modal, ilustração dinâmica, cartões/radios indisponíveis, cinco etapas, validações, seleção de plano, transição real in-flight -> sucesso, convite de uso único e viewport 320/375/390px.
- `tests/company-wizard-layout.test.mjs`: regressão estática de layout, etapas, URLs externas de imagens, regras de acesso e estados.
- `tests/e2e/superadmin.spec.ts`, `tests/companies-ui.test.mjs` e `tests/superadmin-ui.test.mjs` adaptados à nova interação, com a única exceção intencional de branding.
- Gates obrigatórios: `npm ci`, `npm test`, `npm run build`, `npm run lint`, `npm audit --omit=dev --audit-level=high`, `npm run test:e2e` e **CircleCI verde no SHA exato**, além de QA mobile. **Não afirmar execução sem prova.**

## Skills / padrões

Foram consultados diretamente os documentos oficiais de shadcn/ui `skills/shadcn/SKILL.md` e `rules/composition.md`, além da skill `vercel-labs/agent-skills/react-best-practices`. Reutilizados `Dialog`, `Card`, `Field`, `Select`, `Badge`, `Skeleton`, `Progress`, `Separator`, `Button`; acrescentado `RadioGroup` local seguindo a fonte Radix do próprio projeto, sem pacote externo novo.
