# Implantação: requisitos e limitações

Esta implementação foi escolhida para **localhost e uso em servidor único**. Ela não é uma arquitetura distribuída pronta para um SaaS de alto volume.

## Rede

- Em desenvolvimento, mantenha `AUTH_HOST=127.0.0.1`, API não exposta para a rede local.
- Em produção, termine HTTPS (TLS moderno) em proxy confiável e encaminhe `/api` para a API ligada apenas a interface interna/loopback.
- Sirva a tela React e a API na **mesma origem HTTPS**, porque o cookie é `SameSite=Strict` e o frontend usa fetch de mesma origem.
- Configure `NODE_ENV=production`, `APP_ORIGIN=https://seu-dominio-exato` e variável MFA de 64 caracteres hex. Não inclua barra final no origin.
- O proxy deve preservar `Origin` em POST, forçar HTTPS, restringir tamanho de corpo, implementar controles de abuso no edge e nunca adicionar CORS com `*`.
- `AUTH_TRUSTED_PROXY_IP` é opcional: se configurado, a API aceita `X-Real-IP` **somente** quando o peer for exatamente o IP do proxy confiável e o header contiver um IP válido. Configure o proxy para **sobrescrever** esse header, nunca repassar o valor enviado pelo cliente.
- Cookies `__Host-planora_session` exigem HTTPS; a API adiciona `Secure` em modo produção.

## Processos e banco

- Execute o servidor Node como usuário de sistema exclusivo, sem acesso de escrita ao código, e diretório `data/` com permissão restrita.
- Use serviço supervisado (systemd ou similar), reinício controlado, verificação de saúde e métricas.
- SQLite/WAL + limitação de tentativas no mesmo banco funcionam para **um processo**. Para distribuição horizontal, migrar explicitamente sessões/limites para banco/serviços compartilhados e testar comportamento transacional entre instâncias.
- Backups: use snapshot consistente do SQLite, cópia criptografada da chave MFA armazenada separadamente, monitoramento de erros e teste de restauração.
- Não publique `.env`, bancos SQLite, WAL/SHM, dumps ou códigos de recuperação em Git/artifacts.

## Senhas e autenticação

- Scrypt usa memória significativa; limite de 2 derivação/verificações simultâneas por processo para evitar esgotamento imediato. Teste capacidade e respostas 429 sob carga.
- O contador de falhas por IP e conta tem validade de 15 minutos; pode bloquear usuários legítimos, portanto implemente suporte a casos de bloqueio e proteção de borda antes de expor à internet.
- MFA é opcional, mas é recomendado para contas com privilégios quando o Superadmin for criado.
- Recuperação emergencial ocorre no terminal, não via tela pública. Antes de escalar, implemente um fluxo seguro e auditado de verificação de identidade.
- Política de CSP completa para o **frontend** e revisão de risco XSS ficam a cargo da camada que serve os assets da interface.

## Gates de aceitação para produção

1. `npm run test:auth`, `npm run build` e verificações estáticas aprovados no ambiente alvo.
2. CI funcionando, supply chain/dependency audit, execução de testes com banco real e uso de TLS.
3. Testes de carga e de concorrência, especialmente brute-force/OTP, cookie e rotação de sessão.
4. Migrações versionadas, limites distribuídos ou decisão formal por instância única, snapshots restauráveis.
5. Revisão externa de autenticação e autorização quando o Superadmin existir.

O projeto atual não atingiu todos esses gates. Isso deve permanecer explícito em qualquer publicação.
