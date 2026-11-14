# Recuperação administrativa de MFA com dois custodiantes

> Código proposto no PR #70, dependente de #69 e #65. **Não habilitado em produção.** A recuperação é emergencial, **offline**, sem endpoint HTTP de reset e sem acesso a essas credenciais pela API, frontend ou worker.

## Modelo de custódia

Dois **seres humanos distintos** devem confirmar a identidade do titular por um processo institucional fora do Planora (ex.: videoconferência com autenticação corporativa, validação pelo RH e incidente de suporte aprovado). Cada custodiante possui somente uma das credenciais PostgreSQL `planora_recovery_a` ou `planora_recovery_b` e **não** conhece a do outro.

O procedimento exige: ticket de segurança imutável, `caseId` UUID aleatório, `targetUserId` Better Auth confirmado pelo DBA, SHA-256 do pacote de evidências salvo **fora do banco** e data de expiração UTC ISO. A janela aceita pelo banco não supera 20 minutos. Não inclua nome, e-mail, CPF, telefone ou segredo TOTP em argumentos nem no log externo.

A migração `0090_dual_control_mfa_recovery.sql` cria as tabelas de ocorrência e funções privilegiadas com `session_user` restrito: o primeiro papel abre o caso, a segunda identidade diferente confirma. No segundo aceite, **na mesma transação**, sessões são revogadas, o fator TOTP e os códigos de backup são excluídos, `twoFactorEnabled` vira falso e a geração MFA gira pelos triggers. Uma solicitação cancelada jamais pode ser concluída.

A tabela interna registra passos, mas **não substitui** auditoria externa. O processo de recuperação não altera a senha: o administrador precisa autenticar-se novamente e configurar um novo TOTP; se a senha estiver comprometida, executar também o fluxo independente de recuperação de conta e suspensão de credenciais.

## Provisionar segredos fora do aplicativo

1. DBA cria duas roles sem `SUPERUSER`, `CREATEROLE`, `BYPASSRLS`, sem membros herdados, com senhas aleatórias independentes e sem permissões de tabela. Em desenvolvimento, `scripts/init-local.sql` demonstra **senhas fictícias exclusivamente locais**.
2. DBA revê o `GRANT EXECUTE` específico da migração; nenhuma role da API deve poder executá-la. Guardar as duas senhas sob custódias separadas, em dispositivo ou HSM segregado.
3. Hospedar o coletor de auditoria em **outra máquina e outra conta operacional**, com TLS válido, diretório restrito e cópia contínua para storage com retenção imutável (WORM/Object Lock). O servidor Node sozinho impede sobrescrita pelo protocolo, mas **não impede** que o administrador do sistema apague arquivos. A imutabilidade e sua política de retenção dependem da infraestrutura.
4. Nunca copiar URLs PostgreSQL ou segredos HMAC para Git, CI de produção, servidor HTTP, comandos compartilhados ou capturas de tela.

## Coletor de auditoria externo

Em host dedicado, configurar `PLANORA_AUDIT_PORT`, `PLANORA_AUDIT_HOST`, `PLANORA_AUDIT_DIR` (caminho absoluto), `PLANORA_AUDIT_TLS_CERT` e `PLANORA_AUDIT_TLS_KEY` (caminhos absolutos) e `PLANORA_AUDIT_SECRET` (mínimo 32 bytes). Iniciar:

```bash
node scripts/planora-audit-sink.mjs
```

Expor somente `https://HOST/v1/security-audit` ao dispositivo de recuperação. Limitar firewall, permitir apenas clientes autorizados e monitorar indisponibilidade, autenticação, relógio NTP, quota de disco, replicação WORM e retenção. O payload contém ID de evento/caso, papel de custódia, SHA-256 do ID do titular, hash da evidência, ação e estado, assinado por HMAC SHA-256. Não gravar segredos ou cookies de sessão.

## Execução: dois dispositivos e duas pessoas

Em cada dispositivo, no diretório `apps/api`, com `MFA_RECOVERY_DATABASE_URL` **somente** da própria role, `MFA_RECOVERY_AUDIT_URL` apontando ao coletor HTTPS e `MFA_RECOVERY_AUDIT_SECRET` configurado:

```bash
pnpm mfa:recover approve CASE_UUID USER_ID EVIDENCE_SHA256 2026-11-14T17:20:00.000Z
```

O prazo é apenas exemplo: **substitua-o por um prazo futuro válido dentro de 20 minutos**, e use **exatamente** o mesmo case ID, usuário, hash e prazo em ambas as execuções. A primeira retorna `pending_second_approver`; a segunda retorna `completed` e revoga a autenticação anterior.

O CLI envia evento assinado **antes** da operação no PostgreSQL; se o coletor não responder com hash correto, **nada é alterado**. Depois envia o resultado. Se a operação PostgreSQL concluir, mas o segundo envio externo falhar, **repetir somente o mesmo case ID**: ele retorna `already_completed` sem nova exclusão. Não abrir novo caso para contornar o erro.

Para cancelar uma solicitação pendente, utilizar a mesma configuração e os mesmos quatro parâmetros:

```bash
pnpm mfa:recover cancel CASE_UUID USER_ID EVIDENCE_SHA256 2026-11-14T17:20:00.000Z
```

Em produção, somente após aprovação institucional, definir `MFA_RECOVERY_PRODUCTION_ACK=independent-two-person-identity-verified` no terminal offline; esta variável **não** prova identidade humana por si.

## Evidências obrigatórias antes de fechar #67

- Dois operadores diferentes, papéis e segredos segregados. Um único operador não pode concluir um caso.
- Tentativas com senha incorreta, ticket falso, hash alterado, prazo expirado, operador afastado, outra conta e caso cancelado são negadas.
- Após segunda aprovação, sessões de todos os dispositivos revogadas, TOTP antigo e códigos de backup inválidos; novo fator exigido.
- Coletor externo recebe eventos antes e depois da ação; indisponibilidade bloqueia a operação; divergência/assinatura fraudada é rejeitada.
- Testar desligamento do coletor após commit PostgreSQL e reconciliação com o mesmo ID.
- Evidência de armazenamento verdadeiramente imutável, retenção legal, alerta de falha, identidade humana, revisão independente SQL e responsáveis nomeados.

Os testes automatizados do CI são **ensaios sintéticos** e não provam essas verificações institucionais nem a infraestrutura externa.
