# Segurança empresarial — autenticação

> Execução incremental da fase 2; cada controle deve ter evidência em banco isolado antes de ser aplicado localmente.

**Objetivo:** reduzir ataques ao login e fortalecer a recuperação e as sessões sem interromper contas existentes.

**Arquitetura:** manter os controles atuais de origem, IP e MFA; acrescentar limites persistentes e atômicos por identificador de login, sem guardar o e-mail ou a senha no registro do limite. A segregação real da identidade administrativa exige fronteira independente e migração própria; o limite de login não corrige esse risco.

**Stack:** TypeScript, Nest, Better Auth, PostgreSQL, React e testes Node.

**Especificação:** `docs/specs/planora-security.md`; diagnóstico: `docs/security/auditoria-inicial-2026-11-03.md`.

## Foco de revisão

- Variar IP e maiúsculas do e-mail não deve contornar o limite por conta.
- Contas existentes e inexistentes devem receber respostas equivalentes para credenciais inválidas e bloqueio.
- Requisições simultâneas devem disputar o limite de modo atômico, sem armazenar senha ou endereço puro.
- Falha no armazenamento do limite deve impedir o login; bloqueios temporários não podem ser permanentes.
- O mecanismo precisa limitar acúmulo de registros antigos e deixar explícito o risco de indisponibilidade causada por tentativas direcionadas.

## Etapas

1. [x] Escrever teste de integração em PostgreSQL isolado para tentativas distribuídas por IP, variação de caixa, concorrência e mensagens equivalentes; confirmar a falha antes da mudança.
2. [x] Criar tabela e função com janela temporária, incremento atômico e limpeza limitada de registros vencidos; conceder ao runtime apenas a função específica.
3. [x] Aplicar o limite antes da autenticação por senha, com identificador derivado por HMAC e falha fechada; preservar o limite por IP da biblioteca.
4. [x] Apresentar mensagem genérica para bloqueio temporário, executar testes unitários, integração, tipos, lint e build; registrar riscos e limites.
5. [ ] Projetar e testar migração para uma fronteira independente de identidade administrativa, sem trocar ou invalidar contas existentes. Esta etapa é obrigatória antes de produção.
6. [ ] Implementar e testar recuperação de MFA, sessão absoluta e por inatividade, revogação e rotação, respeitando o pedido e os dados existentes.

O limite contabiliza tentativas de login, inclusive bem-sucedidas, por janela finita. Um atacante pode provocar indisponibilidade temporária de um identificador conhecido; a política deve ser reavaliada para a operação real e não substitui monitoramento ou proteção de rede.
