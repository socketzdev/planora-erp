## Atualização de segurança • auditoria adversarial

Antes de aprovar em produção, aplicar os ajustes em [SECURITY_AUDIT_COSMIC_2026-11-19.md](SECURITY_AUDIT_COSMIC_2026-11-19.md): links de convites agora são *permanentemente* revogados quando seus emissores perdem acesso `owner`, quando suas credenciais/sessões/MFA são recuperados, e quando a conta destinatária é diretamente promovida ou revogada. O bloqueio ocorre na mesma transação SQLite que a alteração de estado; convites antigos não renascem após uma reatribuição de cargo. Limites de envio de OTP persistem por 60 minutos mesmo quando a limpeza do login WhatsApp (15 minutos) é acionada. A auditoria de convites preserva o destinatário após retenção temporária. **A correção está em branch separada, não na main.**

---

# Convites da equipe administrativa • schema v12

**Estado:** implementado na branch `feat/platform-admin-invitations-shadcn-20261119`, empilhada sobre a equipe administrativa da **PR #130**, ainda não integrada à `main`. O módulo Food operacional continua fora do escopo.

## Fluxo shadcn

Em **Superadmin → Organização → Equipe administrativa → Convidar administrador**, o proprietário informa e-mail, cargo (`owner`, `admin` ou `viewer`) e, para quem não tem conta, um WhatsApp verificado em formato internacional (`+5516999999999`). Confirma sua própria senha e MFA caso ativado. Recebe **link individual de 48 horas e uso único**, exibido só na resposta da criação; é necessário copiar e compartilhar por um canal confiável. **Não há serviço de envio automático de e-mail ou convite por WhatsApp**: apenas o OTP de cadastro novo pode ser enviado pela integração Meta existente.

O painel apresenta busca e paginação, filtros **pendentes / aceitos / expirados / revogados**, reemissão (gera link novo, revoga o anterior) e revogação imediata com confirmação de senha/MFA. Os registros de auditoria aparecem no histórico da equipe. Para uma conta existente: a pessoa abre o link, autentica-se na conta com o mesmo e-mail, confirma a senha atual e seu MFA, aceita e recebe nova sessão com cargo atribuído. Para uma pessoa sem conta: a criação só é permitida quando o proprietário vinculou um WhatsApp e a integração **oficial Meta Cloud API** está habilitada; a pessoa recebe código por WhatsApp, o valida, escolhe senha e aceita. **O link sozinho não concede acesso administrativo**.

Em produção, toda conta Superadmin precisa configurar MFA antes de acessar a área administrativa, inclusive uma conta recém-criada por convite. Nenhum convite dispensa esse requisito.

## API

As rotas usam cookies HttpOnly de sessão e JSON. Mutações administrativas exigem proprietário ativo (`users.role=superadmin`, `platform_role=owner`), Origin exata, senha atual, MFA se configurado, limites de tentativas, frescor da sessão e revalidação transacional.

| Método | Rota | Finalidade |
| --- | --- | --- |
| GET | `/api/admin/team/invitations?page=1&status=all&search=` | Listagem paginada, pesquisa, contagem de pendentes; acesso somente owner |
| POST | `/api/admin/team/invitations` | `{email,role,phone?,password,code?}`, cria novo convite e retorna token somente **uma vez** |
| DELETE | `/api/admin/team/invitations/:tokenHash` | `{password,code?}`, revoga convite pendente |
| POST | `/api/platform/invitations/preview` | `{token}`, consulta convite público válido sem alterar estado |
| POST | `/api/platform/invitations/otp/start` | `{token}`, solicita código via provedor Meta configurado |
| POST | `/api/platform/invitations/accept` | `{token,password,code?}`, aceita e cria sessão na própria conta |

O token de convite é gerado com 32 bytes criptográficos (`base64url`), armazenado somente como SHA-256 na tabela `platform_admin_invitations`. No navegador, o token permanece no **fragmento da URL** (`#platform-invite=`), não na query nem no path HTTP. O fragmento é enviado apenas no corpo JSON das operações de verificação/aceitação. Não é recuperável no painel após a criação. A listagem apresenta somente os **últimos quatro dígitos** do WhatsApp. OTP de seis dígitos é armazenado com HMAC usando chave do servidor, expira em cinco minutos, limita-se a cinco tentativas, cinco envios por hora por convite, com resfriamento de 60 segundos e limitação adicional por telefone. Ausência da Meta Cloud API desabilita cadastro de nova conta administrativa, **não** libera cadastro apenas pelo link.

A verificação de telefone prova posse do número indicado no convite, **não prova titularidade de e-mail nem identidade civil do destinatário**. O proprietário é responsável por verificar destinatário e número independentemente; configurar e homologar o template Meta antes de uso real. Em caso de conta existente, autenticação com e-mail e senha da própria conta, além de MFA quando aplicável, prova o vínculo com a conta cadastrada, sem substituir um fluxo de verificação de e-mail independente.

As transações de aceitação revalidam token, expiração, revogação, papel atual de quem convidou, identidade da conta e prova OTP (para novos), antes de promover. Promovidos a Superadmin têm sessões anteriores revogadas e nova sessão autenticada. Revogação de convite não revoga permissões de uma conta que já aceitou; para isso, usar **Equipe administrativa → Revogar acesso**.

## Schema / auditoria / retenção

A migração **v12** adiciona tabela `platform_admin_invitations` com indexação por e-mail e data, `token_hash`, papel, telefone, remetente, datas, consumo/revogação, destinatário e metadados OTP. Não altera convites de `company_invitations`; a equipe da plataforma continua separada de membros de empresas. A auditoria adiciona eventos `platform.invitation_created`, `platform.invitation_accepted` e `platform.invitation_revoked`, sem salvar token bruto, senha ou OTP. Registros de convites expirados há 30 dias ou mais são removidos oportunisticamente; o log de auditoria não é apagado por essa rotina.

## Gate de release

Os testes locais documentados em [QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md](QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md) não comprovam entrega de OTP real pela Meta, deploy TLS, proteção de produção, monitoramento ou CircleCI verde. **Não realizar merge sem CI verde no SHA exato**. A árvore de dependências é **#129 → #130 → PR desta feature**. Testar migração v12 em cópia do banco com backup antes de deploy.

Referências: [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md), [TEAM.md](TEAM.md), [SECURITY.md](SECURITY.md), [WHATSAPP_AUTH.md](WHATSAPP_AUTH.md).
