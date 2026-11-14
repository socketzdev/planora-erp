# Homologação de segurança Planora | execução incremental (14/11/2026)

> **NÃO HOMOLOGADO PARA PRODUÇÃO.** Este registro separa testes automatizados reproduzíveis de ensaios reais que dependem de staging isolado, infraestrutura e responsáveis. Nenhum teste físico, de carga ou em produção foi executado por esta alteração.

## Escopo da execução

Base: commit `901d226`, correspondente à branch do PR #71, que depende sequencialmente de #70, #69 e #65. Todos ainda estão em *draft* e não incorporados à `main`.

- Correção do fluxo de recuperação de senha: falha SMTP passa a propagar erro genérico ao Better Auth, sem revelar link, token ou credenciais em logs.
- Testes unitários com provedor SMTP simulado: sucesso e falha sanitizada.
- Ferramenta **somente GET**, sem cookies ou credenciais, `scripts/security-staging-smoke.mjs`, que testa disponibilidade, headers e negativa de leitura não autenticada em auth, Food, financeiro, Superadmin e eventos.
- Teste HTTP integrado dessa ferramenta contra a API real em banco PostgreSQL **local e sintético** no CI; também verifica rejeição de `Origin` hostil antes de operações POST sensíveis.
- A ferramenta se recusa a testar domínio sem marcador de staging, ou sem host esperado explicitamente informado. Não verifica a segurança de contas autenticadas ou de configurações de rede.

## Executar em staging autorizado

Pré-requisitos: obter o SHA implantado; confirmar que staging está separado de produção e contém somente dados fictícios; configurar TLS válido e banco isolado. A ferramenta não recebe cookies nem credenciais de usuário e só executa GET.

```bash
PLANORA_STAGING_URL=https://staging.example.test/ \
PLANORA_STAGING_EXPECTED_HOST=staging.example.test \
PLANORA_STAGING_ACK=isolated-staging-synthetic-only \
node scripts/security-staging-smoke.mjs > /caminho/privado/aceite-staging.json
```

**Não use um domínio de produção** ou ambiente conectado a dados reais. Guarde o relatório como evidência, junto com commit, operador, data UTC, hostname, banco, versão e revisão humana; o relatório não contém credenciais. O alvo exige um marcador `stage`, `staging`, `homolog` ou `preview` no hostname, além da confirmação explícita do operador.

Saída: `kind`, `origin`, `startedAt`, `checks[]` (rota, HTTP esperado/observado, headers corretos e aprovação) e `passed`. Código de saída diferente de zero bloqueia o aceite. A presença de HTTP 401 nos endpoints protegidos é evidência de recusa anônima, **não** prova de isolamento A/B entre usuários autenticados.

## Portões de liberação

| ID | Prova | Estado em 14/11/2026 |
|---|---|---|
| S-01 | CI com build, lint, tipos, unidade e PostgreSQL isolado no SHA desta branch | Pendente de execução de CI da branch |
| S-02 | SMTP reset com falha explicitamente propagada | Implementado; aguarda CI |
| S-03 | API HTTP sem cookies + Origin hostil (dados sintéticos) | Implementado; aguarda CI |
| S-04 | Probe GET no staging REAL, com relatório preservado | **Não executado** |
| S-05 | Fluxos com duas empresas/usuários/filiais sob credenciais reais de staging | **Não executado** |
| S-06 | Comprometimento simulado de `planora_runtime` e limites das GUCs/RLS | **Bloqueador arquitetural; não resolvido** |
| S-07 | Revisão independente de privilégios e funções `SECURITY DEFINER`, migrações 0083–0090 | **Não executada** |
| S-08 | Dupla custódia MFA e coletor externo imutável/WORM | **Não executado** |
| S-09 | Teste de 10/32/48/100 SSE distribuídos com métricas e revogação | **Não executado** |
| S-10 | Android/iOS e impressoras ESC/POS 58/80 mm reais | **Não executado** |
| S-11 | Backup externo cifrado, restore isolado e exercícios de incidente | **Não executado** |
| S-12 | Mapa completo ASVS 5.0 L2, LGPD/Gemini, rotação de chaves e responsável por aceite | **Não executado** |

## Critério

Somente responsável técnico e revisor independente, após resultados reproduzíveis e evidências reais para todos os portões aplicáveis, podem registrar o aceite de produção. CI verde, documentação, e a aprovação da ferramenta GET não equivalem a pentest ou homologação operacional. Não fazer merge automático nem alterar produção por esta auditoria.
