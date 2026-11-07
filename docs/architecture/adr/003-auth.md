# ADR 003 — estratégia de identidade

Status: proposta técnica para prova de conceito na Fase 02; sem implementação, versão fixada ou homologação. O ERP precisa de autenticação mantida, convites, revogação de sessões, proteção contra tentativas automatizadas e MFA, com autorização por tenant, empresa e filial definida no servidor.

## Alternativas

- [Better Auth](https://better-auth.com/docs/introduction): biblioteca TypeScript, com [adaptador Drizzle](https://better-auth.com/docs/adapters/drizzle), sessões, organizações e MFA documentados. Integra-se à stack proposta, mas ainda exigirá operação própria de banco, proteção de endpoints, e-mails, segredos e atualização de segurança.
- [ZITADEL](https://zitadel.com/docs/guides/manage/console/organizations-overview): serviço de identidade separado com organizações e políticas. Pode reduzir parte da implementação própria, mas introduz serviço independente e custos/contrato ou operação de hospedagem própria a avaliar.

## Direção

Experimentar Better Auth primeiro, sem assumir que satisfaz os requisitos por estar instalado. Selecionar uma versão estável específica somente após verificar documentação da versão, licença, dependências e compatibilidade real com Node, Nest, Drizzle e PostgreSQL fixados; não instalar com `latest`. A escolha final depende da prova de conceito e dos custos operacionais. Não implementar criptografia ou protocolos próprios.

O teste deve cobrir: convite expira e só é aceito pelo destinatário verificado; login e recuperação com proteção contra enumeração; limites de tentativa coordenados entre instâncias; MFA para acesso conforme objetivo ASVS nível 2; logout/revogação/desativação rejeitam imediatamente a sessão anterior; cookies seguros e proteção contra CSRF; segregação entre console interno e cliente. Verificar expiração por inatividade e absoluta. Garantir que segredos não entrem em logs, mensagens ou respostas.

A [documentação de sessões](https://better-auth.com/docs/concepts/session-management) adverte que cache de cookies pode atrasar a revogação; a prova deve testar a configuração selecionada e não depender apenas do comportamento alegado. Os valores de duração e limites dependerão de análise de risco e testes operacionais.

Organização no provedor de identidade **não é** isolamento do ERP: cada requisição e job precisa de contexto autorizado, política de empresa/filial e RLS no banco. O modelo de conta, convite, associação e acesso às tabelas do provedor precisa ser revisado antes de ativar RLS; não conceder bypass amplo por conveniência. Ausência de serviço de e-mail real limita homologação de convite e recuperação.

## Prova isolada — 01/11/2026

Em diretório temporário fora do produto, Better Auth 1.7.14 (MIT, conforme registro npm), Node 24.18.0, `pg` 8.23.1 e PostgreSQL 18.6 com banco exclusivo `planora_auth_poc`: `node verify.mjs` retornou sucesso para cadastro sintético, consulta de sessão, logout, rejeição do cookie anterior e novo login, usando o handler HTTP como objetos Request/Response e armazenamento PostgreSQL real. Os dados são artificiais e não pertencem ao produto. A prova empregou adaptador PostgreSQL direto; não comprovou integração Nest, adaptador Drizzle, política RLS, MFA, convites, recuperação, controles distribuídos ou uso em produção.

A ferramenta `@better-auth/cli` 1.4.21 empregada no experimento está marcada como descontinuada pelo registro npm e sua versão difere da biblioteca 1.7.14. Embora a migração de teste tenha retornado sucesso, essa combinação não está aprovada para o produto: verificar documentação da versão e um caminho de geração/migração mantido e reproduzível antes de adotá-la. A biblioteca não foi instalada no monorepo nem a POC constitui decisão definitiva de fornecedor.

## Implementação inicial — 02/11/2026

Better Auth 1.7.14 foi integrado à API para login, convite, recuperação e TOTP. O console verifica papel ativo e uma prova adicional vinculada à sessão, com validade curta, antes de servir o catálogo. Os testes locais usam PostgreSQL e identidades sintéticas. A decisão ainda não constitui homologação de produção: falta sessão interna independente, recuperação de MFA, concessão auditável, RBAC granular, isolamento entre tenants e segregação adicional das credenciais de identidade/sessão. O README descreve a configuração de proxy e os limites conhecidos.
