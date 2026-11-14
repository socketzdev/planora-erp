# Guia da documentação — Planora

Este índice separa **o que o código já implementa**, **o trabalho pendente** e **documentos de referência ou históricos**. Não interprete especificações ou capturas de tela como funcionalidades homologadas.

## Estado atual e decisões

- [Estado atual por funcionalidade](progress/CURRENT.md): matriz de funcionalidades implementadas, validadas e não homologadas. **Comece por aqui.**
- [README principal](../README.md): instalação local, variáveis e operação de desenvolvimento.
- [Estado](progress/STATE.md): histórico de entregas e resultados observados. Leia as entradas mais recentes primeiro; entradas antigas descrevem o estado daquele momento.
- [Backlog](progress/BACKLOG.md): próximas tarefas.
- [Riscos](progress/RISKS.md): riscos conhecidos, pendências de segurança e de produção.
- [Auditoria sistemática de 14/11/2026](audits/2026-11-14-comprehensive-review.md): correções por risco, evidências CI e bloqueadores de produção.
- [Arquitetura](architecture/overview.md) e [ADRs](architecture/adr/): organização real e decisões registradas.
- [Decisão: celular e WhatsApp sem mensagens pagas](architecture/adr/007-phone-whatsapp-inbound.md): viabilidade, segurança e etapas de migração; ainda não substitui o login atual.
- [Design system](design/design-system.md): direção visual.
- [Adaptação Apple Design Skill (14/11/2026)](design/apple-hig-2026.md): design HIG original em branco e verde, aplicações nas telas e limites de validação visual.
- [Auditoria Apple do frontend inteiro (14/11/2026)](audits/2026-11-14-apple-frontend-review.md): revisão de 47 componentes e 36 CSS, correções, testes e pendências de QA visual.
- [Runbooks](runbooks/README.md): limites operacionais atuais.
- [Produção local (localhost HTTPS)](runbooks/localhost-production.md): instalação, banco dedicado, bootstrap, execução e evidências automatizadas.
- [Superadmin automatizado: acompanhamento e recuperação](runbooks/superadmin-automation.md): intervalos de atualização, worker, aprovação humana, idempotência e testes no localhost.

## Planejamento e referências (não são implementação comprovada)

- [Especificação mestre](../PLANORA_MASTER_SPEC.md): visão de produto e requisitos desejados.
- [Especificações de domínio e segurança](specs/): requisitos detalhados ainda parcialmente executados.
- [Planos de implementação](plans/) e [planos de agentes](superpowers/plans/): referências de fases anteriores. Podem estar desatualizados.
- [Evidências de testes](progress/TEST_EVIDENCE.md): execuções registradas na data de cada entrega, não substituem testes na versão corrente.

## Arquivo histórico

- [Verificações visuais antigas](archive/qa/): registros de QA visual preservados por rastreabilidade; caminhos de imagens temporárias citados neles podem não estar mais disponíveis.

## Para agentes e contribuidores

Leia [AGENTS.md](../AGENTS.md) e confira o código antes de alterar fluxos. Preserve **migrações aplicadas**, testes e requisitos de segurança. Faça mudanças de limpeza em branch isolada e execute build, lint, typecheck, testes unitários e de integração quando disponíveis. Nenhum teste foi executado apenas por criar este índice.
