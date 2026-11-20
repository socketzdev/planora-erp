# Auditoria corretiva | Modal Criar Empresa / PR #147

**Data:** 20/11/2026  
**Escopo:** wizard shadcn/Radix de 5 etapas, imagens externas, backend da criação/edição, integração de planos, token do primeiro proprietário, idempotência, estados de rede e contratos de teste.  
**Status:** correções em branch de revisão, **não mescladas à main**. Nenhuma execução de build/npm test/Playwright ou CI CircleCI comprovada no HEAD.

## Diagnóstico e ações executadas

| Impacto | Problema confirmado no código | Correção aplicada |
|---|---|---|
| Crítico de build | O modal de sucesso renderizava `<Check />` sem importar `Check`, erro de símbolo não declarado | Import correto em `src/components/superadmin/create-company-dialog.tsx` |
| Alto de confiabilidade | API de criação sem timeout; loading modal impede fechamento e podia ficar aberto indefinidamente | `src/lib/auth-client.ts` aplica `AbortSignal.timeout(45_000)` apenas a `createCompany`; erro `TIMEOUT` reconhece resultado incerto e retry conserva chave idempotente |
| Alto de consistência | Replay de cadastro com assinatura omitindo `initialTrial`, gerando confirmação incompleta | `server/admin.mjs` lê a assinatura trial já persistida se a solicitação original incluía plano, sem duplicar contrato/convite |
| Alto de dados | Telefone em branco opcional era válido, mas `++++++++` / `()------` também passavam | Regra compartilhada, 8–15 dígitos reais e caracteres permitidos, no cadastro, edição e frontend |
| Médio de disponibilidade | URLs AVIF dependiam 100% de CDN, sem falha visual tratada | `ProductArtwork` com fallback acessível, imagens externas preservadas e testes de rede indisponível |
| Médio de UX | Botão X visível durante `Criando sua empresa` apesar de não permitir fechar | `DialogContent.showCloseButton` opcional (default true); X oculto durante in-flight; Escape e clique fora bloqueados enquanto opera |
| Médio de UX | Reabrir cadastro após sucesso reutilizava o plano anterior | Reset do plano e dos campos ao concluir |
| Médio de UX | Erros `INVALID_PLAN`, `INVALID_PHONE`, `INVALID_COMPANY_NAME` e `INVALID_COMPANY_OWNER` eram pouco acionáveis | Mensagens específicas e retorno à etapa de correção; foco no campo inválido |
| Médio de segurança operacional | Conflito `IDEMPOTENCY_CONFLICT` mostrava retry sempre fadado a conflitar e podia induzir outro cadastro sem checagem | Substituído por ação para fechar e verificar a lista de empresas antes de recomeçar |
| Médio de testes | E2E ainda esperava SVG local após troca por DrawKit; testes de imagem externa dependiam da disponibilidade de terceiros | Corrigido URL no assert; imagens simuladas deterministicamente em E2E e testes separados de CDN offline |
| Baixo | Normalização do nome discrepante visualmente do backend | Trim e colapso de espaços antes do envio, alinhados ao backend |
| Baixo de acessibilidade | Erro ao avançar mantinha foco no botão em vez do campo defeituoso | Foco no primeiro campo inválido da etapa |

## Proteções preservadas

- Único produto com criação habilitada: **Planora Food**; Serviços, Comércio e Imóveis apenas prévias de ilustrações externas.
- Os planos vêm do catálogo real, e atribuição depende de platform owner, MFA quando exigido e validação transacional no backend.
- Cadastro cria workspace técnico **vazio**. Nenhuma mesa, pedido, PDV ou operação Food funcional é anunciada.
- Convite do responsável é único e **não é reexposto** em replay.
- O mesmo `idempotencyKey` é usado em retries de perda de resposta, timeout ou falhas de rede. O backend continua a bloquear criação duplicada sob a mesma chave.
- Operações de banco e eventos de assinatura permanecem transacionais; alterações de CSS/ilustração não deram acesso adicional a outras contas.

## Imagens, licença e riscos

O frontend usa diretamente as imagens AVIF do CDN DrawKit `cdn.prod.website-files.com`, com `referrerPolicy=no-referrer`, e fonte específica Food & Restaurant Illustrations para o produto Food. O histórico de verificação de URLs registra HTTP 200 e `image/avif` para as quatro imagens; a resiliência quando offline agora é tratada pela interface.

**Pendência jurídica/comercial:** a [licença geral DrawKit](https://www.drawkit.com/license) autoriza uso comercial das ilustrações licenciadas, mas os URLs implantados correspondem a **imagens de prévia das coleções no website**, não necessariamente aos arquivos individuais baixados e licenciados. Antes de publicar um produto comercial, confirmar se a reutilização/hotlink dessas thumbnails é autorizada e se há garantia de disponibilidade. Uma resposta HTTP 200 não significa autorização contratual.

## Evidências verificadas nesta revisão

- **16/16 verificações estáticas e de contrato executadas sem falhas**, incluindo: presença de componentes/roles, imagens externas, tratamento do CDN, preservação de testes anteriores, parsing sintático dos dois arquivos JS/Node auditados, checagem de importações JSX, comportamento em casos-limite do validador de telefone, timeout e fluxos de erro.
- `tests/company-wizard-layout.test.mjs`: cobertura ampliada para imagem externa, fallback, validação, timeout e modal de processamento.
- `tests/company-creation-workflow.test.mjs`: replay idempotente com licença, token não repetido, rejeição de telefones inválidos no cadastro/edição.
- `tests/e2e/company-create-wizard.spec.ts`: imagens externas com fixture determinística; CDN offline, cinco etapas, mobile 320/375/390, rede lenta, `INVALID_PLAN`, proteção contra Escape no loading, `IDEMPOTENCY_CONFLICT`.
- `tests/e2e/superadmin.spec.ts`, `tests/e2e/responsive-and-resilience.spec.ts` e contratos legados preservados.
- **Limitação incontornável nesta sessão:** não há clone local executável do repositório privado e o sandbox remoto teve quota indisponível. Não foram executados `npm ci`, `tsc -b`, `vite build`, `npm test`, `npm run lint`, `npm run test:e2e`, `npm audit` nem verificado CircleCI verde no SHA exato. As verificações estáticas não substituem esses gates.

## Gates de homologação obrigatórios antes de merge

1. Em checkout da branch: `npm ci`, `npm run build`, `npm run lint`, `npm test`, `npm audit --omit=dev --audit-level=high`.
2. Executar `npm run test:e2e`, avaliando as imagens mockadas e o cenário de CDN offline sem chamadas externas reais nos testes determinísticos.
3. QA visual manual nos viewports **320, 375, 390, 768, 1024, 1440 px**, com verificação de scroll, foco, teclado, reduced motion, layout de ilustração e rodapé.
4. Testar owner x admin x viewer, planos Core/Pro/Prime e plano arquivado, MFA obrigatório em produção, convite único, erro/timeout da API, retry após commit e conflitante.
5. Verificar a licença específica e a estabilidade do hotlink DrawKit.
6. Confirmar **CircleCI `planora-ci` verde no HEAD exato da PR**; só então promover PR draft para revisão e considerar merge de acordo com `AGENTS.md`.

## Arquivos principais

- `src/components/superadmin/create-company-dialog.tsx`
- `src/components/ui/dialog.tsx`
- `src/lib/auth-client.ts`
- `server/admin.mjs`
- `tests/company-wizard-layout.test.mjs`
- `tests/company-creation-workflow.test.mjs`
- `tests/e2e/company-create-wizard.spec.ts`
- `docs/COMPANY_CREATION_WORKFLOW.md`
