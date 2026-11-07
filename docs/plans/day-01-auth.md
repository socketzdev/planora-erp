# Dia 1 — acesso ao Planora

Objetivo: implementar login e as quatro telas de referência, com sessões e fluxos de convite e recuperação verificáveis. A interface segue os arquivos fornecidos, adaptando a marca para Planora e sem dados de cliente inventados.

1. Identidade: biblioteca mantida, cookies de sessão protegidos, login/logout, validação de origem, limites e falhas seguras. Verificar erros, invalidação e ausência de vazamento de segredos.
2. Convite e recuperação: tokens com expiração e uso único, vinculados ao destinatário; testar repetição, expiração e resposta que não enumera contas. Entrega de e-mail e Google usam serviços reais configurados; não simular sucesso.
3. Interface React: entrada, convite, esqueci e redefinição, formulários acessíveis e responsivos, estados de erro e carregamento. Conferir referências e testar navegação e fluxos com a API real.
4. Validar build, lint, tipos, testes e integração PostgreSQL; registrar evidências e limites. Publicar no GitHub em branch revisável com CI.

Não confundir identidade com autorização multi-tenant, RLS, MFA ou homologação de produção. Estes controles permanecem dependências até serem comprovados separadamente.
