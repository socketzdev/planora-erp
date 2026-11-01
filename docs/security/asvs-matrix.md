# Matriz inicial de segurança — OWASP ASVS 5.0.0

Objetivo proposto: aplicar requisitos ASVS 5.0 nível 2 ao produto de produção, com validação documentada e exceções justificadas. Esta tabela é uma seleção inicial orientada aos riscos de identidade; não é a matriz completa e não comprova conformidade. Identificadores referem-se explicitamente à versão 5.0.0. A cobertura de todos os capítulos e aplicabilidade por função serão completadas antes de release. ASVS 5.0 nível 2 exige MFA para acesso à aplicação (6.3.3); não basta impor MFA apenas no console interno.

| Referência | Controle a comprovar | Evidência necessária | Estado |
|---|---|---|---|
| v5.0.0-6.1.1 / 6.3.1 | Defender login contra tentativas automatizadas sem travamento malicioso indevido | Documentação de limites, identificação de cliente e teste distribuído de tentativas | Pendente; sem login |
| v5.0.0-6.2.1 / 6.2.4 / 6.2.9 | Política de senhas e verificação de senhas comuns | Testes para comprimento e lista aplicável, armazenamento e recuperação | Pendente |
| v5.0.0-6.3.3 | MFA para acesso, conforme nível 2 | Testes de autenticação e de ausência de caminhos de bypass para cada perfil | Pendente |
| v5.0.0-7.1.1 / 7.3.1 / 7.3.2 | Definir e impor expiração por inatividade e limite absoluto | Decisão documentada e testes temporais no servidor | Pendente |
| v5.0.0-7.2.1 | Validar sessão no backend | Teste API com sessão ausente, inválida e válida | Pendente |
| v5.0.0-7.4.1 / 7.4.2 | Invalidar sessões após logout, expiração e desativação da conta | Testes com cookie anterior em múltiplas requisições e instâncias | Pendente |
| v5.0.0-7.5.1 | Reautenticar para alterar dados sensíveis de autenticação | Teste por rota e operação sensível | Pendente |

Além desta seleção, o Planora exige testes de isolamento A/B, políticas RLS com papel restrito e pool reutilizado, segurança de integração e recuperação. A presença de uma biblioteca ou testes parciais não significa certificação ASVS. As responsabilidades de produto, segurança e aceite ainda não foram atribuídas.

Fontes: [OWASP ASVS 5.0 — autenticação](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x15-V6-Authentication.md), [sessões](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x16-V7-Session-Management.md), [formato dos identificadores](https://github.com/OWASP/ASVS).
