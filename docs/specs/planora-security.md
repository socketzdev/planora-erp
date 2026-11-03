# PLANORA SECURITY — IMPLEMENTAÇÃO COMPLETA DE SEGURANÇA EMPRESARIAL

## MISSÃO PRINCIPAL

Atue como um arquiteto de segurança de software, engenheiro sênior de cibersegurança, especialista em SaaS multitenant, DevSecOps, segurança de APIs, autenticação, autorização, criptografia, infraestrutura e proteção de sistemas ERP empresariais.

Sua missão é transformar o Planora em uma plataforma SaaS ERP com segurança de nível empresarial, seguindo princípios de Zero Trust, Defense in Depth, Least Privilege e Secure by Design.

**OBJETIVO: proteger integralmente o Planora contra acessos não autorizados, vazamentos de dados, escalonamento de privilégios, falhas de autenticação, fraudes financeiras, ataques às APIs, comprometimento de contas e falhas de isolamento entre empresas.**

Não recrie o projeto. Preserve a arquitetura existente e implemente melhorias incrementais.

Todas as funcionalidades de segurança devem funcionar no backend. Nenhuma proteção pode depender exclusivamente da interface.

Utilize como referências:

- OWASP ASVS.
- OWASP Top 10.
- OWASP API Security Top 10.
- NIST Cybersecurity Framework.
- NIST SP 800-63.
- CIS Controls.
- LGPD.
- Boas práticas atuais de segurança de aplicações e infraestrutura.

Não alegue conformidade ou certificação sem evidências e auditoria apropriadas.

---

# 1. AUDITORIA INICIAL OBRIGATÓRIA

Antes de modificar o código:

1. Identifique a stack completa.
2. Inspecione a arquitetura.
3. Identifique mecanismos de autenticação.
4. Analise sessões e tokens.
5. Identifique modelos de usuários e empresas.
6. Analise o isolamento multitenant.
7. Inspecione as permissões existentes.
8. Identifique APIs críticas.
9. Inspecione o gerenciamento de credenciais.
10. Analise integrações financeiras.
11. Identifique dependências vulneráveis.
12. Analise configurações de infraestrutura.
13. Identifique pontos de entrada externos.
14. Analise logs e auditoria.
15. Verifique políticas de backup.
16. Identifique configurações inseguras.

Produza um relatório inicial com:

- Vulnerabilidades confirmadas.
- Riscos potenciais.
- Severidade.
- Impacto.
- Evidências.
- Arquivos afetados.
- Correções recomendadas.
- Prioridade.

Não execute testes destrutivos ou invasivos em produção.

---

# 2. SEGURANÇA DE AUTENTICAÇÃO

Implementar um sistema robusto de autenticação.

## 2.1 Login seguro

Requisitos:

- Validação no servidor.
- Mensagens de erro que não revelem a existência de contas.
- Proteção contra brute force.
- Rate limiting por conta, IP e sinais de risco.
- Detecção de tentativas suspeitas.
- Bloqueio temporário progressivo quando apropriado.
- Registro de eventos relevantes.
- Proteção contra enumeração de usuários.
- HTTPS obrigatório em produção.
- Proteção contra fixation de sessão.

## 2.2 Senhas

Implementar:

- Hash seguro com Argon2id ou alternativa robusta e atual.
- Salt individual.
- Política de tamanho e resistência.
- Verificação de senhas comprometidas quando disponível.
- Proteção contra reutilização indevida.
- Alteração segura de senha.
- Recuperação por token único.
- Expiração de tokens de recuperação.
- Invalidação de tokens utilizados.
- Revogação de sessões após redefinições sensíveis.

Nunca armazenar senhas em texto puro.

Nunca registrar senhas ou tokens em logs.

## 2.3 Autenticação multifator

Implementar:

- TOTP com aplicativos autenticadores.
- Códigos de recuperação de uso único.
- Cadastro seguro de dispositivo.
- Remoção protegida de fatores.
- Reautenticação para alterações críticas.
- Passkeys/WebAuthn quando compatível.
- Políticas obrigatórias de MFA para administradores.

Não considerar e-mail como equivalente a um fator resistente a phishing.

## 2.4 Sessões

Criar gerenciamento completo de sessões:

- Visualização de sessões ativas.
- Revogação individual.
- Encerramento de todas as sessões.
- Expiração por inatividade.
- Limite absoluto de duração.
- Rotação de identificadores.
- Cookies Secure, HttpOnly e SameSite adequados.
- Revogação após mudanças de credenciais.
- Proteção contra reutilização de tokens.

---

# 3. SUPERADMIN — PROTEÇÃO MÁXIMA

O SuperAdmin controla toda a plataforma e deve receber proteções adicionais.

Implementar:

- MFA obrigatório.
- Preferência por passkeys ou chaves FIDO2.
- Reautenticação para ações sensíveis.
- Separação entre contas administrativas e contas operacionais.
- Permissões granulares.
- Auditoria de todas as ações críticas.
- Alertas de alterações de privilégios.
- Confirmação reforçada para operações destrutivas.
- Proteção contra elevação indevida de permissões.
- Revogação emergencial de sessões.
- Contas de recuperação protegidas e auditadas.

### Ações que exigem confirmação reforçada

- Excluir empresa.
- Alterar proprietário.
- Modificar permissões administrativas.
- Alterar dados de cobrança.
- Modificar configurações de segurança.
- Revogar MFA.
- Exportar dados sensíveis em massa.
- Alterar integrações financeiras.
- Acessar mecanismos de recuperação.

Não criar backdoors ou credenciais administrativas fixas.

---

# 4. ISOLAMENTO MULTITENANT

O Planora é um SaaS multiempresa.

**Uma empresa jamais deve conseguir acessar informações pertencentes a outra empresa sem autorização explícita.**

Implementar:

- Identificação segura do tenant.
- Associação validada entre usuário e empresa.
- Verificação do tenant em todas as operações.
- Restrição de consultas no banco.
- Proteção de arquivos e anexos.
- Separação de caches por tenant.
- Separação de filas e tarefas por contexto.
- Isolamento de notificações.
- Isolamento de relatórios.
- Proteção de exports.
- Validação de acesso a recursos por identificador.
- Proteção contra IDOR e BOLA.

O backend deve determinar o tenant autorizado, nunca confiar cegamente em um tenant_id enviado pelo cliente.

Criar testes automatizados tentando acessar recursos de outra empresa, utilizando identidades e ambientes de teste autorizados.

---

# 5. AUTORIZAÇÃO RBAC E ABAC

Implementar controle de acesso baseado em funções e atributos quando necessário.

### Papéis sugeridos

**Plataforma**
- SuperAdmin
- Administrador da plataforma
- Operador de suporte
- Analista financeiro
- Auditor de segurança

**Empresa cliente**
- Proprietário
- Administrador
- Gerente
- Financeiro
- Operador
- Atendente
- Usuário com acesso somente de leitura

Cada papel deve possuir permissões explícitas.

Exemplos:

- companies.create
- companies.read
- companies.update
- companies.suspend
- billing.read
- billing.manage
- users.invite
- users.update
- roles.manage
- security.audit.read
- security.sessions.revoke
- reports.export

Aplicar deny-by-default.

Verificar permissões em cada operação protegida.

Não permitir que permissões de um tenant sejam utilizadas em outro.

Não confundir funcionalidades contratadas com permissões de usuário.

---

# 6. SEGURANÇA DE APIs

Todas as APIs devem possuir controles de segurança apropriados.

Implementar:

- Autenticação consistente.
- Autorização por recurso.
- Validação de payload.
- Schemas de entrada.
- Limites de tamanho.
- Rate limiting.
- Paginação limitada.
- Proteção contra mass assignment.
- Proteção contra injeções.
- Sanitização contextual de saída.
- Tratamento seguro de erros.
- CORS restritivo.
- Proteção contra CSRF conforme o mecanismo de autenticação.
- Controle de versões.
- Limites para operações custosas.
- Auditoria de endpoints sensíveis.

Não expor stack traces ou informações internas em respostas de produção.

---

# 7. SEGURANÇA DE BANCO DE DADOS

Implementar:

- Contas de banco com privilégio mínimo.
- Credenciais separadas por ambiente.
- Consultas parametrizadas.
- Criptografia em trânsito.
- Criptografia em repouso quando suportada.
- Rotação de credenciais.
- Migrações controladas.
- Backups criptografados.
- Restrições de integridade.
- Auditoria de operações administrativas.
- Controle de acesso aos backups.
- Testes de restauração.

Dados financeiros e pessoais devem receber proteção proporcional à sensibilidade.

Nunca disponibilizar conexão administrativa de banco diretamente ao frontend.

---

# 8. PROTEÇÃO DE PAGAMENTOS — ASAAS

Implementar segurança reforçada na integração financeira.

### Requisitos

- Chaves armazenadas em ambiente seguro.
- Separação entre sandbox e produção.
- Comunicação TLS.
- Validação de autenticação dos webhooks conforme o provedor.
- Idempotência de eventos.
- Proteção contra replay.
- Reconciliação financeira.
- Controle de alterações em cobranças.
- Auditoria de reembolsos.
- Validação de valores no backend.
- Verificação de propriedade das cobranças.
- Proteção contra alteração indevida de planos e preços.

Nunca confiar no valor enviado pelo frontend como preço definitivo.

Nunca marcar uma assinatura como paga sem confirmação confiável.

Não armazenar dados completos de cartões bancários no Planora.

Utilizar mecanismos de tokenização e checkout do provedor quando disponíveis.

---

# 9. PROTEÇÃO CONTRA ATAQUES COMUNS

Implementar controles contra:

- SQL Injection.
- Cross-Site Scripting.
- Cross-Site Request Forgery.
- Server-Side Request Forgery.
- Broken Access Control.
- Insecure Direct Object References.
- Credential Stuffing.
- Brute Force.
- Session Hijacking.
- Mass Assignment.
- Path Traversal.
- Uploads maliciosos.
- Exposição de informações sensíveis.
- Configurações inseguras.
- Dependências vulneráveis.
- Escalonamento de privilégios.

Utilizar bibliotecas e mecanismos reconhecidos em vez de desenvolver soluções criptográficas próprias.

---

# 10. SEGURANÇA DE UPLOADS

Implementar:

- Limite de tamanho.
- Tipos permitidos.
- Validação de conteúdo.
- Nomes de arquivos gerados pelo servidor.
- Armazenamento fora de diretórios executáveis.
- Verificação de malware quando disponível.
- Controle de acesso por tenant.
- URLs temporárias para arquivos privados.
- Bloqueio de execução de arquivos enviados.
- Auditoria de downloads sensíveis.

---

# 11. CENTRAL DE SEGURANÇA DO SUPERADMIN

Criar uma página chamada **Segurança**.

Organizar em abas:

### Visão Geral

- Eventos recentes.
- Alertas ativos.
- Contas administrativas.
- Situação do MFA.
- Sessões suspeitas.
- Falhas de autenticação.
- Integrações com problemas.
- Status das verificações de segurança.

### Acessos

- Usuários administrativos.
- Papéis e permissões.
- Sessões ativas.
- Revogação de sessões.
- Políticas de autenticação.

### Auditoria

- Histórico de ações.
- Alterações de privilégios.
- Acessos administrativos.
- Operações financeiras sensíveis.
- Exportações de dados.
- Alterações de configuração.

### Alertas

- Tentativas excessivas de login.
- Novos dispositivos administrativos.
- Alterações críticas.
- Falhas de MFA.
- Eventos anômalos.
- Tentativas de acesso não autorizado.

### Políticas

- Configurações de sessão.
- Regras de MFA.
- Políticas de senha.
- Limites de autenticação.
- Regras de exportação.
- Políticas de retenção.

### Incidentes

- Incidentes abertos.
- Severidade.
- Responsável.
- Linha do tempo.
- Evidências.
- Ações de contenção.
- Status de resolução.

Não criar métricas fictícias. Dados ausentes devem aparecer como indisponíveis ou ainda não configurados.

---

# 12. AUDITORIA E LOGS

Criar registros estruturados para eventos importantes.

Campos sugeridos:

- ID do evento.
- Data e hora UTC.
- Tipo de ação.
- Identificador do usuário.
- Tenant.
- Recurso afetado.
- Resultado.
- Origem.
- Identificador de correlação.
- Metadados permitidos.

Não registrar senhas, tokens, segredos ou dados sensíveis desnecessários.

Proteger logs contra alterações não autorizadas.

Implementar retenção configurável e acesso restrito.

---

# 13. DETECÇÃO DE COMPORTAMENTOS SUSPEITOS

Implementar regras de detecção proporcionais ao risco:

- Muitas falhas de autenticação.
- Tentativas repetidas de acesso negado.
- Alterações incomuns de privilégios.
- Uso suspeito de tokens.
- Ações administrativas em grande volume.
- Exportações massivas.
- Falhas recorrentes de webhook.
- Alterações financeiras inesperadas.

Criar alertas com severidade e contexto.

Evitar bloqueios automáticos irreversíveis baseados apenas em heurísticas.

---

# 14. BACKUP E RECUPERAÇÃO

Implementar uma estratégia documentada de recuperação.

- Backups automáticos.
- Criptografia.
- Retenção configurável.
- Armazenamento isolado.
- Controle de acesso.
- Verificação de integridade.
- Testes periódicos de restauração.
- Procedimentos de recuperação.
- Definição de RPO e RTO.
- Proteção contra exclusão acidental.
- Recuperação de falhas de provisionamento.

Não considerar um backup válido sem testar sua restauração.

---

# 15. DEVSECOPS

Integrar segurança ao desenvolvimento.

Implementar:

- Análise estática de código.
- Análise de dependências.
- Detecção de segredos.
- Verificação de configurações.
- Scans de imagens de containers quando aplicável.
- Revisão de migrações.
- Testes de segurança automatizados.
- Dependências fixadas e atualizadas.
- CI/CD com verificações obrigatórias.
- Separação de ambientes.
- Deploy controlado.
- Plano de rollback.

Falhas críticas devem impedir a promoção automática para produção.

---

# 16. PRIVACIDADE E LGPD

Implementar mecanismos para apoiar:

- Minimização de dados.
- Finalidade e controle de tratamento.
- Controle de acesso.
- Retenção configurável.
- Exclusão autorizada.
- Exportação de dados.
- Registro de operações relevantes.
- Gestão de incidentes.
- Proteção de dados pessoais.
- Separação de responsabilidades entre plataforma e empresas clientes.

Não prometer conformidade automática com a LGPD apenas pela implementação técnica.

---

# 17. TESTES DE SEGURANÇA

Criar testes automatizados para:

1. Login inválido.
2. Proteção contra brute force.
3. Recuperação de senha.
4. Expiração de tokens.
5. Reutilização de tokens.
6. Revogação de sessões.
7. MFA inválido.
8. Remoção indevida de MFA.
9. Acesso administrativo não autorizado.
10. Escalonamento de privilégios.
11. Isolamento multitenant.
12. IDOR/BOLA.
13. Injeções em campos de entrada.
14. CSRF.
15. XSS.
16. Upload inválido.
17. Alteração indevida de preços.
18. Webhook duplicado.
19. Webhook não autenticado.
20. Acesso indevido a faturas.
21. Exportação sem autorização.
22. Exposição de segredos.
23. Acesso indevido a backups.
24. Alterações críticas sem reautenticação.
25. Tentativas de contornar limites e permissões.

Executar exclusivamente em ambientes próprios e autorizados.

---

# 18. ORDEM DE IMPLEMENTAÇÃO

**Fase 1 — Diagnóstico**

Auditar a aplicação, identificar riscos e estabelecer prioridades.

**Fase 2 — Autenticação**

Corrigir login, senhas, sessões, MFA e recuperação.

**Fase 3 — Autorização**

Implementar RBAC, isolamento multitenant e proteção de recursos.

**Fase 4 — APIs e banco**

Proteger endpoints, consultas, uploads e credenciais.

**Fase 5 — Financeiro**

Blindar pagamentos, assinaturas, webhooks e cobranças.

**Fase 6 — Central de Segurança**

Criar páginas administrativas conectadas a dados reais.

**Fase 7 — Auditoria e monitoramento**

Implementar logs, alertas e gerenciamento de incidentes.

**Fase 8 — Infraestrutura**

Aplicar hardening, backups, gerenciamento de segredos e controles de deploy.

**Fase 9 — Testes**

Executar testes de segurança, integração e regressão.

**Fase 10 — Validação final**

Documentar riscos residuais, evidências e requisitos pendentes para produção.

---

# 19. CRITÉRIOS DE ACEITAÇÃO

A implementação somente será considerada concluída quando:

- O login estiver protegido.
- MFA funcionar para administradores.
- Sessões puderem ser revogadas.
- Permissões forem verificadas no backend.
- Empresas estiverem isoladas.
- APIs críticas estiverem protegidas.
- Credenciais não estiverem expostas.
- Cobranças não puderem ser manipuladas pelo cliente.
- Webhooks forem autenticados e idempotentes.
- Logs de auditoria funcionarem.
- Alertas forem gerados por eventos reais.
- Backups puderem ser restaurados.
- Testes automatizados essenciais passarem.
- Vulnerabilidades críticas conhecidas estiverem corrigidas ou formalmente bloquearem o lançamento.
- Os riscos residuais forem documentados.

---

# 20. INSTRUÇÕES FINAIS

Não entregue apenas recomendações.

Implemente as correções e funcionalidades no código existente.

Não utilize dados simulados para representar segurança operacional.

Não crie botões de segurança sem ações reais.

Não invente resultados de testes.

Não altere credenciais de produção sem autorização.

Não desative proteções existentes para facilitar desenvolvimento.

Não execute testes invasivos em sistemas externos.

Não destrua dados reais.

Não afirme que o sistema é invulnerável.

Após cada fase, informe:

- O que foi implementado.
- Arquivos modificados.
- Vulnerabilidades corrigidas.
- Testes executados.
- Resultados obtidos.
- Riscos restantes.
- Próximas etapas.

**MISSÃO FINAL:**

Transformar o Planora em um ERP SaaS com autenticação forte, autorização granular, isolamento rigoroso entre empresas, proteção financeira, monitoramento de segurança, auditoria, recuperação de incidentes e uma Central de Segurança moderna e funcional.

Comece imediatamente pela análise do repositório existente e implemente as melhorias por prioridade de risco, preservando as funcionalidades já operacionais.

A segurança deve ser real, verificável e aplicada em todas as camadas do sistema.
