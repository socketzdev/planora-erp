# Backlog

> **Nova decisão de 14/11/2026:** adotar telefone celular como identificador visível de conta, sem e-mail transacional, com comprovação pelo WhatsApp **iniciada pelo usuário** e webhook oficial da Meta, sem mensagens enviadas pela empresa. Veja [ADR 007](../architecture/adr/007-phone-whatsapp-inbound.md). **Ainda não implementado para login:** o caminho de e-mail atual permanece habilitado até a migração segura de contas, convites, recuperação e MFA. Não anunciar verificação WhatsApp funcional nem gratuito ilimitado.

| Prioridade | Item | Estado |
|---|---|---|
| P0 | Fundação web/API, PostgreSQL, migrações e testes | implementado e verificado localmente |
| P0 | Login, convite, recuperação de senha e sessão revogável | implementados; SMTP e Google reais dependem de configuração e homologação |
| P0 | Acesso do console com MFA por sessão | implementado para papel de plataforma; recuperação de MFA ainda ausente |
| P0 | Conta inicial de administrador em desenvolvimento local | comando interativo implementado; sem concessão para produção |
| P0 | Permissões de leitura da visão geral, catálogo e papéis internos | implementadas com papéis internos, painel de consulta e invalidação MFA |
| P0 | Sessão interna independente, gerenciamento de papéis e concessão com operador identificado | pendente |
| P0 | Tenants, empresas, filiais, RLS e testes de isolamento A/B | modelos e leituras iniciais implementados; provisionamento parcial (fila + etapa de responsável), interface, escrita e isolamento de outros serviços pendentes |
| P0 | Empresas do Superadmin | cadastro, listagem, detalhes e edição protegidos; vínculo do responsável implementado e verificado; ciclo de vida completo, planos e ativação pendentes |
| P0 | Auditoria administrativa independente e segregação de credenciais de identidade | registro técnico parcial implementado; proteção independente e ator humano pendentes |
| P1 | Catálogo inicial de ecossistemas, segmentos e módulos planejados | leitura protegida implementada; edição e disponibilização operacional pendentes |
| P1 | Planora Food: atendimento de mesas | abrir, itens, solicitar conta, totais, pagamento manual, transferência e divisão por pessoas ou por itens implementados; cobrança manual atômica com múltiplas formas e fila de impressão durável; pagamentos parciais em etapas e integração pública de reservas ainda pendentes; agenda interna de reservas com conflitos e auditoria em validação; caixa por turno com dinheiro, sangria, suprimento e fechamento em branch de verificação |
| P1 | Planora Food: taxa de serviço (C21.1) | configuração por unidade, tela Configurações e remoção auditada por conta: implementadas e verificadas |
| P1 | Planora Food: indicadores e módulos restantes | visão geral, Pedidos, Financeiro, Relatórios, Clientes, Estoque e PDV manual implementados; Entregas implementadas com fila, estados, dados por unidade e recebimento manual; operação real e integrações externas ainda não homologadas |
| P1 | Planora Food: catálogo por unidade | consulta, cadastro e edição verificados; fichas técnicas e baixa transacional em mesa/PDV/delivery implementadas e cobertas por testes automatizados; cancelamentos exigem política de ajuste manual, inventário e custos pendentes |
| P1 | Planos, contratos e provisionamento | ofertas, trials e contratos manuais implementados; ativação e provisionamento completo pendentes |
| Fora de escopo | Asaas, gateways e cobrança/recorrência automáticas | decisão: não implementar por enquanto |
| P1 | Suporte, monitoramento e relatórios reais | pendente |
| P1 | Matriz ASVS e modelo de ameaças | inicial, requer revisão |
| P0 | Impressão térmica | fila durável e conferência humana implementadas; agente ESC/POS LAN 58/80 mm em branch, falta homologação com modelo físico, quedas de energia e driver |
| P1 | Emissão fiscal | fluxo externo e obrigações legais precisam ser definidos antes do piloto comercial |

## Planora AI

| Prioridade | Item | Estado |
|---|---|---|
| P0 | Copiloto Gemini por unidade, autenticação, consulta read-only e cota por usuário/empresa | Implementado na branch AI; precisa CI e homologação com chave de sandbox |
| P0 | Privacidade e LGPD dos dados enviados ao provedor | Decisão/consentimento no UI; avaliação jurídica e minimização adicional pendentes |
| P1 | Habilidades com aprovação humana e auditoria de escrita | Pendente; não fornecer acesso a comandos, SQL ou ações automáticas antes dos controles |
| P1 | Monitoramento distribuído, custo, qualidade da IA e métricas de tokens | Pendente |

## Superadmin: pré-requisitos de ativação

A verificação de preparação da empresa com MFA, auditoria e bloqueios explícitos foi implementada na migração 0071. **Não ativa o tenant**. Ver [runbook de preflight](../specs/superadmin-activation-readiness.md) e [issue #32](https://github.com/socketzdev/planora-erp/issues/32) para o fluxo de aprovação transacional ainda pendente.
