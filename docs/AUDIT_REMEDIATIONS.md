# Plano de correções da auditoria de 16/11/2026

> **SNAPSHOT HISTÓRICO DA PRIMEIRA AUDITORIA (16/11/2026).** A lista e os campos "corrigido" descrevem o estágio auditado, não aprovam produção nem substituem [AI_HANDOFF.md](AI_HANDOFF.md), [SECURITY.md](SECURITY.md) ou o estado real do CI. MFA de inscrição retorna um segredo **somente ao usuário autenticado**, como parte intencional da ativação, nunca ao público.

Referência de auditoria: main 67e55a2. Esta branch implementa mudanças no código. "Corrigido" significa que há código/testes; não é certificado de produção.

| ID | Situação no código | Mudança |
|---|---|---|
| F01/U01 | Corrigido | GET paginado no SQLite, busca e filtros completos, tela real Empresas. |
| F02 | Corrigido | PATCH de status com permissão, confirmação e auditoria. |
| F03 | Configuração atualizada; infraestrutura pendente | Workflow npm ci, testes, build, auditoria e Playwright. Jobs anteriores falharam sem steps. Exige verificar runners/quota e proteção da main no GitHub. |
| S01 | Corrigido | Rate limit persistido para senha em operações autenticadas; testes de 429. |
| S02 | Corrigido | Limite de falhas de ativação MFA e descarte de segredo pendente. |
| F04 | Corrigido | FORBIDDEN encerra visual do Superadmin; não mantém dados depois de refresh negado. |
| F05 | Corrigido | Modal limpa nome/telefone quando cancelado, teste de navegador incluso. |
| F06 | Corrigido | Erro de API/rede no bootstrap possui tela própria e botão tentar novamente. |
| P01 | Otimizado | Agregações SQL e listagem paginada; benchmark 1k/10k/100k disponível. |
| P02 | Parcial | Login separado do dashboard por React.lazy (JS inicial menor); chunk de gráficos ainda merece divisão adicional. |
| R01 | Corrigido | package-lock.json + npm ci + Dependabot + verificação npm audit no workflow. |
| R02 | Ferramenta entregue; operação pendente | Backup SQLite online AES-GCM, verify, restore sem overwrite e teste automatizado; offsite/schedule/restore drill requer servidor. |
| S03 | Exemplo pronto, ambiente pendente | Caddyfile HTTPS, proxy, CSP, headers, HSTS. Validar em domínio real. |
| R03 | Corrigido | admin_audit relaciona actor_id e entity_id. |
| U02 | Corrigido | Gráfico de linhas usa contagens semanais reais, distinto das colunas mensais. |
| U03 | Mantido intencionalmente | Zoom 105% requisitado, com layout responsivo; testar dispositivos variados. |
| U04 | Corrigido | Preferência de card da sidebar associada ao ID da conta, não ao navegador inteiro. |
| U05 | Corrigido | Um único :root define tokens do tema. |
| U06 | Decisão explícita | API e componentes administrativos consistentes no fuso UTC. |
| M01 | Atualizado | README, API, testes, deploy, runbook e primeiro acesso. |

## Critérios ainda não aprovados para produção

- Pipeline GitHub Actions precisa executar os jobs com resultados verificáveis; steps vazios exigem diagnóstico na conta.
- Teste end-to-end Playwright deve ser executado no GitHub runner/ambiente alvo (a suíte foi adicionada).
- Revisão externa de segurança, teste de carga/adversarial, proteção de edge e observabilidade.
- Configurar e **testar** Caddy/TLS, HSTS, CSP e cookies Secure no domínio final.
- Configurar backup diário, transferência offsite, alertas e drill real de restauração; arquivos de exemplo não instalam serviços automaticamente.
- O produto ainda não possui módulos operacionais multitenant, então permanece beta local.

Nenhuma rota expõe segredos de MFA, senhas, tokens ou chaves de backup.
