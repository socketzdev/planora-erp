# Verificação do console da plataforma

> Implementação em etapas com teste de integração em PostgreSQL e revisão de segurança.

**Objetivo:** permitir que um administrador autorizado abra o console somente depois de confirmar um autenticador na sessão atual.

**Arquitetura:** Better Auth gerencia o segredo TOTP e o desafio de login. Um cookie de curta duração, assinado por chave própria e vinculado à sessão e ao fator atual, comprova a etapa adicional ao endpoint da plataforma. O papel de administrador continua validado no banco em toda requisição. O console permanece sem ações ou indicadores inventados.

**Stack:** Nest, Better Auth, PostgreSQL, React. Referências: `PLANORA_MASTER_SPEC.md` C06/C07 e `docs/plans/platform-dashboard.md`.

## Condições

- Acesso sem sessão, papel ativo, fator configurado ou comprovação da sessão é recusado no servidor.
- O segredo de assinatura do console é independente e obrigatório; configuração ausente falha fechada.
- Código inválido e tentativas repetidas são recusados; origem não autorizada não realiza alterações.
- Autenticação social ou sessões antigas não dispensam a comprovação do segundo fator.
- Revogação da sessão, desativação do papel e troca/remoção do fator invalidam o acesso.
- Nenhuma informação administrativa ou métrica será fabricada.

## Etapas

1. Escrever teste de integração para configuração inicial, código incorreto, prova válida, outra sessão, origem inválida, logout e revogação. Confirmar falha antes da implementação.
2. Adicionar schema e plugin de TOTP, prova de sessão de curta duração, limitação por conta e rotas que falham fechadas. Rodar o teste e ajustar a proteção.
3. Adicionar telas de configuração/confirmação e o desafio de login, mantendo a identidade visual e estados de erro e carregamento.
4. Rodar build, lint, tipos, testes e integração real; inspecionar a interface e documentar riscos e limites. Publicar branch e conferir CI quando o acesso estiver disponível.

## Pontos de revisão

- Código TOTP testado com sessão sem permissão e origem externa.
- Conta com fator ativo mas outra sessão não recebe prova da primeira.
- Desativação do papel ou alteração do fator invalida prova antes da expiração.
- Chaves ausentes, banco indisponível, JSON inválido e falhas da biblioteca nunca liberam acesso.
- Configuração inicial exige senha e a prova de login não substitui confirmação específica do console.
