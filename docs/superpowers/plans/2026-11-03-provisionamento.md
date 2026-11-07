# Provisionamento de empresas — fase 3

Objetivo: preparar ambientes de clientes em etapas persistentes e retomáveis, sem ativar uma empresa antes de existir responsável autorizado, plano e verificações reais.

1. [Feito parcialmente] Criar fila transacional e estados persistentes para cada empresa pendente. A criação de empresa e a inclusão na fila confirmam juntas; cadastros anteriores são preservados. A migração deve ser verificada também no banco existente.
2. [Implementado] Separar a credencial do trabalhador das credenciais de runtime, controle e migração. Suas funções SQL recusam privilégios adicionais e negam acesso direto às tabelas.
3. [Implementado] Aquisição concorrente com lease, recuperação de trabalhos abandonados, tentativas limitadas, backoff e registro de falhas sem dados pessoais. Testes locais cobrem concorrência, leases expirados e processo real.
4. [Implementado] Executar apenas etapas cujos dados e serviços existam de fato. Responsável e plano permanecem pendentes; o tenant não é ativado.
5. [Parcial] Expor progresso real na página protegida e permitir recuperação autorizada de uma tarefa que falhou. Os estados, a origem, a permissão e o vínculo ao operador foram verificados na API; a interface foi inspecionada com dados sintéticos no estado de bloqueio. O estado de falha ainda exige inspeção visual específica.
6. [Implementado — aceite e escopos; convite vinculado pendente de SMTP] Vínculo de administrador existente com confirmação pelo próprio indicado e escopos do tenant (migração 0048, ADR 005): operador com `platform.companies.owner` + MFA + prova assinada indica por e-mail; a pessoa confirma em `/vincular`; criam-se associação, escopos de empresa e unidades, a etapa `owner` da fila é concluída e há trilha. Recusa, revogação, expiração e idempotência cobertas por testes. Quem ainda não tem conta não pode ser indicado (`USER_NOT_FOUND`); o convite vinculado à empresa aguarda SMTP real. O tenant continua pendente.
7. Associar plano e limites quando o catálogo comercial da fase 4 estiver disponível. A última transição só ativa após verificar integridade, vínculo, plano e limites. Testar que nenhuma falha parcial libera acesso.
8. Executar migrações e testes completos em banco novo e existente, revisar a segurança e registrar as limitações restantes antes de divulgar a etapa.

O processamento é interno e assíncrono. O operador deve ver dados reais e mensagens de impedimento, não percentuais ou ativações simuladas. A credencial atual de identidade e a auditoria ainda exigem segregação antes de produção; ver `docs/progress/RISKS.md`.
