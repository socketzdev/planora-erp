# Auditoria inicial de segurança — 03/11/2026

Escopo: repositório local Planora, migrações, configuração, testes, documentação e manifesto de dependências. Esta análise é estática e usa apenas bancos locais de teste. Não é pentest, certificação nem avaliação de conformidade. A especificação solicitada está em `docs/specs/planora-security.md`. A fila de provisionamento das migrações 0037–0038 está em desenvolvimento e ainda não constitui funcionalidade liberada.

## Contexto e controles encontrados

- Monorepo pnpm; React/Vite, API NestJS/TypeScript, Better Auth 1.7.14, PostgreSQL/Drizzle e SMTP opcional. A API escuta em loopback; a política de origem exige HTTPS fora do ambiente local e proxy confiável em produção (`apps/api/src/auth/auth.ts`, `apps/api/src/main.ts`). Isso não comprova configuração de rede ou TLS da infraestrutura real.
- A identidade usa sessões no banco, cookies HttpOnly/SameSite e expiração configurada de sete dias; senha usa o mecanismo da biblioteca. Cadastro público está desabilitado; convite e redefinição têm validade, e testes existentes cobrem reuso e revogação de sessão após reset. MFA TOTP por sessão e RBAC protegem o Superadmin; há limites de tentativas de MFA por conta e limites da biblioteca por IP. A aplicação não possui gerenciamento completo de sessões nem recuperação operacional de MFA comprovada.
- `tenant-context.ts` configura usuário e tenant por transação, com RLS forçada nas leituras existentes. Testes A/B cobrem as tabelas atualmente acessíveis; arquivos, cache, filas, relatórios e escritas operacionais ainda não têm cobertura completa.
- Criação e edição administrativas exigem origem, sessão, MFA, permissão, validação e prova vinculada à operação. As consultas detalhadas exigem permissão específica. Auditoria é transacional no mesmo banco e registra nomes de campos alterados, sem valores.
- CI usa PostgreSQL de teste, build, lint, tipos e testes; o commit `b2485437f2c4bfb45944a7e3cd6af3c3ace0da07` passou no GitHub Actions. Não há evidência de scans de segredos, imagens ou bloqueio de deploy de produção no workflow publicado.
- Não foram identificados gateway Asaas, webhooks, uploads, armazenamento de arquivos, backups restaurados ou infraestrutura de produção homologada. Ausência de código não é teste de segurança desses recursos.

## Achados e prioridades

| Prioridade | Evidência e condição | Impacto | Ação |
|---|---|---|---|
| P0 — fronteira de identidade | `apps/api/migrations/0002_auth.sql` e `0006_platform_mfa.sql` concedem ao runtime escrita em usuário, conta, sessão e fator. | Comprometimento da credencial runtime ou SQL arbitrário pode permitir tomada de identidade administrativa; a assinatura SQL não resolve esse cenário. A configuração é confirmada; não foi executado ataque em dados reais. | Separar identidade e sessões administrativas em fronteira/credencial protegida; planejar migração e testes de ataque sem perda de contas. Bloquear produção até comprovar. |
| P0 — contexto de tenant | `apps/api/src/auth/tenant-context.ts` usa variáveis que o runtime consegue definir; RLS restringe consultas normais, mas não credencial comprometida. | SQL arbitrário pode forjar contexto e atravessar tenants. | Vincular contexto à sessão validada por fronteira independente; testar A/B, pools, concessões e revogação sob concorrência. |
| P1 — recuperação de MFA | Não há fluxo de recuperação operacional comprovado; configurar fator existente exige senha e o segredo não pode ser substituído. | Perda do autenticador pode bloquear administradores. | Implementar recuperação segura de uso único e revogação, com reautenticação e auditoria, sem enfraquecer acesso existente. |
| P1 — auditoria independente | Logs administrativos e de empresas são tabelas da mesma instância e o proprietário pode alterá-los; chamadas de leitura SQL podem reverter seus próprios registros. | A trilha não é independente nem imutável. | Separar armazenamento/coleta, integridade, retenção e identidade do operador; testar falhas e acesso restrito. |
| P1 — autenticação e sessão | Há limite de IP pela biblioteca e limite de MFA por conta; não há evidência de limite distribuído por conta para tentativas de senha, sessão administrativa segregada, gerenciamento de sessões ou expiração absoluta e por inatividade verificadas. | Ataques distribuídos, uso prolongado de sessão e recuperação indevida podem não estar suficientemente cobertos. | Testar primeiro e implementar limites proporcionais, revogação, reautenticação e política temporal sem revelar contas. |
| P1 — backups e operação | `docs/runbooks/README.md` informa que backup, restauração, deploy e rotação não foram validados. | Perda ou indisponibilidade sem recuperação demonstrada. | Definir responsáveis, retenção, criptografia, RPO/RTO e exercitar restauração isolada antes de produção. |
| P2 — dependências de desenvolvimento | `pnpm audit --json` retornou 24 avisos: 6 altos, 17 moderados e 1 baixo. O caminho de 6 altos inclui `smtp-server@3.16.1` e sua dependência de teste `nodemailer@7.0.10`; há aviso moderado em `minimatch`. | Exposição depende de uso e ambiente; os avisos de teste não provam exploração em produção. | Atualizar versões compatíveis ou substituir ferramenta de teste, fixar lockfile, executar os testes e repetir auditoria. |
| P2 — dependência opcional em produção | `pnpm audit --prod --json` apontou `esbuild@0.18.20` via `better-auth > drizzle-kit > @esbuild-kit/esm-loader` ([GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99)); o aviso trata do servidor de desenvolvimento do esbuild. | Não foi demonstrado que esse servidor é exposto na execução do ERP. | Remover a dependência opcional não usada ou corrigir a árvore com compatibilidade comprovada; repetir auditoria e testes. |
| P2 — dados em logs | Parâmetros SQL incluem atributos cadastrais; configuração do PostgreSQL pode registrar valores. | CPF/CNPJ ou contatos podem aparecer em logs de infraestrutura. | Definir e testar política de logs/redação e acesso em ambiente real. |
| P2 — leitura administrativa direta | As funções SQL do diretório verificam sessão/fator configurado, mas seus argumentos não carregam a prova criptográfica do desafio MFA. | Credencial de controle comprometida com identificadores válidos pode consultar o diretório sem percorrer o desafio HTTP; escrita detalhada tem proteção adicional. | Vincular prova e autorização de leitura à fronteira independente, testar credencial isolada e revogação. |

Os valores de severidade dos avisos de dependências são os divulgados pelo registro; a exposição concreta depende da configuração e do uso. Não foram coletados nem registrados segredos. A recuperação idempotente de empresas ainda é limitada ao navegador e aos 100 comprovantes locais mais recentes por operador.

## Ordem prática

1. Corrigir dependências vulneráveis verificando compatibilidade e CI.
2. Mapear e testar fronteiras de identidade administrativa, autenticação, fator e sessões antes de alterá-las.
3. Implementar segregação e recuperação segura, depois autorização e isolamento; preservar conta e dados existentes.
4. Endurecer APIs, auditoria, observabilidade e infraestrutura; segurança financeira depende da implementação real do financeiro.
5. Executar testes em ambientes próprios e manter lacunas explícitas; restaurar backup antes de considerar recuperação comprovada.

Referências de escopo: [OWASP ASVS 5.0.0](https://asvs.owasp.org/), [OWASP API Security Top 10 — 2023](https://api-security.owasp.org/), [NIST SP 800-63, revisão 4](https://pages.nist.gov/800-63-4/) e [texto da LGPD](https://www.gov.br/mj/pt-br/assuntos/sua-protecao/sedigi/Lei13709.pdf). Essas referências orientam os controles; não demonstram conformidade do produto.

## Correção inicial de dependências — 03/11/2026

O servidor SMTP usado nos testes foi atualizado para `smtp-server` 3.21.3. O lockfile também fixa versões corrigidas de `esbuild` na dependência de desenvolvimento do carregador e de `minimatch`. Após a atualização, `pnpm audit` e `pnpm audit --prod` não apresentaram avisos conhecidos no registro consultado. O CI verifica avisos altos e críticos. Esse resultado é uma fotografia do banco de avisos, não prova ausência de vulnerabilidades; a dependência transitiva `@esbuild-kit` continua descontinuada e deve ser removida quando a cadeia que a utiliza oferecer alternativa compatível. Os achados P0 e os demais itens acima continuam abertos.

## Proteção inicial do login — 03/11/2026

O endpoint de senha passou a aplicar dez tentativas por identificador normalizado em uma janela de quinze minutos, além da proteção por IP da biblioteca. O identificador é representado no banco por HMAC e a contagem é atômica. As respostas para credenciais inválidas e bloqueio foram testadas para contas existentes e inexistentes, com IPs distintos, concorrência e um e-mail legado de 255 caracteres. A falha do acesso à função de limite encerra a tentativa com serviço indisponível. A revisão identificou uma disputa na limpeza dos registros vencidos; após a mudança da ordem de bloqueio, 500 rodadas isoladas não a reproduziram. Isso não prova ausência de outras falhas de concorrência.

Esse controle conta todas as tentativas, não apenas as falhas, e uma pessoa mal-intencionada que conheça um endereço pode impedir temporariamente seu uso. Registros antigos são removidos de forma oportunista, em lotes, durante outros logins; uma enxurrada de endereços distintos ainda exige proteção de borda e operação apropriada. Não há, por essa mudança, segregação independente da identidade, recuperação de MFA, monitoramento de incidentes ou política completa de sessões.
