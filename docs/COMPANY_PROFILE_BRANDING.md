# Perfil visual das empresas no Superadmin

## Escopo e interface

- O cadastro rápido de empresas continua em quatro etapas e não pede imagens. O cabeçalho redundante "Nova organização / Etapa 1 de 4" foi removido.
- Em Empresas, o card mobile e **toda a área livre de cada linha da tabela desktop** abrem os detalhes, não apenas o nome. O acionamento é um botão HTML real sobreposto ao fundo; as ações Editar, Estrutura, WhatsApp e status ficam em camada separada e não acionam a navegação.
- Editar cadastro abre um modal amplo com prévia estilo perfil: **banner panorâmico e logo circular sobreposto**, uploads e remoção independentes, nome, telefone, descrição curta e website HTTPS. As alterações são persistidas ao salvar, não apenas na prévia local.
- Detalhes da empresa exibem banner, logo, descrição e link do site vindos do servidor, com placeholder clean para registros sem imagens.

## Dados e API

- A migração **v17** cria `company_branding(company_id,logo_data,banner_data,description,website,updated_at)` com FK para `companies` e exclusão em cascata. A listagem paginada continua leve, sem bytes de imagem.
- `GET /api/admin/companies/:id/details` inclui `branding: {logo,banner,description,website}`. Sem registro, devolve campos vazios.
- `PATCH /api/admin/companies/:id` aceita alterações parciais de nome/telefone/status **ou** perfil. `logo` e `banner` podem ser data URIs de PNG/JPEG/WebP ou `null` para remover; campos não enviados permanecem inalterados. A atualização ocorre em uma transação e tem auditoria apenas por nome de campo, nunca conteúdo de fotos ou telefone.
- Limites no backend: logo até 256.000 bytes, banner até 768.000 bytes; corpo JSON até 1.500.000 bytes **somente** nessa rota autenticada. O limite global de 8.192 bytes das demais rotas continua intacto.
- Somente Superadmins com permissão de escrita podem editar, com validação de sessão após leitura assíncrona, origem estrita, formatos raster verificados por assinatura, website HTTPS sem credenciais e descrição até 280 caracteres sem HTML. Usuários comuns e administradores de leitura não podem escrever.
- Fotos são redimensionadas e recortadas localmente em WebP antes do envio; nunca se executa SVG. O editor não altera permissões, assinatura, status, tenant ou provimento.

## Verificações

- `tests/company-branding.test.mjs`: persistência, remoção, isolamento, autorização, origem e conteúdo inválido.
- `tests/company-branding-ui.test.mjs`: elementos de edição, detalhes e clique pelo fundo.
- `tests/e2e/superadmin.spec.ts`: criação, upload real, reabertura de detalhes e exclusão de banner.

Executar `npm test`, `npm run typecheck`, `npm run build` e `npm run test:e2e:chromium` em um checkout com dependências antes da homologação. A checagem de fonte não substitui o teste de navegador.
