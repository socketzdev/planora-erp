# Orientações de trabalho

## Revisão de interface e referência Apple

Ao alterar o frontend de autenticação, Superadmin ou Food, consulte a adaptação local em `docs/design/apple-hig-2026.md` e o repositório de referência https://github.com/dickwu/apple-design-skill, lendo apenas as seções HIG pertinentes. É um *skill de revisão*, não uma biblioteca CSS. Preserve a marca verde (`#77bf65`, `#a7df91`), interfaces de negócios existentes, estados semânticos e acessibilidade. Não copiar fontes, símbolos ou código proprietário e não alegar validação visual sem capturas atuais. Mantenha os arquivos `styles/hig-auth-2026.css`, `styles/platform/hig-2026.css`, `styles/food/hig-2026.css` e `test/hig-2026-ui.test.mjs` coerentes e execute os testes antes de integrar.


Leia docs/README.md, PLANORA_MASTER_SPEC.md, docs/progress/STATE.md, docs/progress/BACKLOG.md e a fase ativa antes de alterar o projeto. Especificações e planos históricos não substituem o estado do código e os testes. Preserve trabalho existente. Não trate esta preparação como produto funcional. Registre decisões, riscos e evidências. Não invente pagamentos, emissão fiscal, impressão ou isolamento testado. Não use credenciais de produção em testes. Não execute alterações destrutivas sem autorização. Comandos de build e teste serão documentados quando existirem e forem executados.
