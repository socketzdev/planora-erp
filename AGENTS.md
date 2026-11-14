# Orientações de trabalho

## Revisão de interface e referência Apple

Ao alterar o frontend de autenticação, Superadmin ou Food, consulte a adaptação local em `docs/design/apple-hig-2026.md` e o repositório de referência https://github.com/dickwu/apple-design-skill, lendo apenas as seções HIG pertinentes. É um *skill de revisão*, não uma biblioteca CSS. Preserve a marca verde (`#77bf65`, `#a7df91`), interfaces de negócios existentes, estados semânticos e acessibilidade. Não copiar fontes, símbolos ou código proprietário e não alegar validação visual sem capturas atuais. Mantenha os arquivos `styles/hig-auth-2026.css`, `styles/platform/hig-2026.css`, `styles/food/hig-2026.css` e `test/hig-2026-ui.test.mjs` coerentes e execute os testes antes de integrar.


Leia docs/README.md, PLANORA_MASTER_SPEC.md, docs/progress/STATE.md, docs/progress/BACKLOG.md e a fase ativa antes de alterar o projeto. Especificações e planos históricos não substituem o estado do código e os testes. Preserve trabalho existente. Não trate esta preparação como produto funcional. Registre decisões, riscos e evidências. Não invente pagamentos, emissão fiscal, impressão ou isolamento testado. Não use credenciais de produção em testes. Não execute alterações destrutivas sem autorização. Comandos de build e teste serão documentados quando existirem e forem executados.

## Apple White Edition · 14/11/2026

**Regra prioritária do produto:** tela e cards de autenticação, Superadmin e Food têm fundo **branco puro `#FFFFFF`**. Não pintar o canvas nem cards inteiros de verde, mesmo que referências históricas mencionem esse destaque. A marca `#77BF65` / `#A7DF91` continua em botões, ícones, contornos e estados ativos; mesas mantêm estado semântico. Não forçar branco no tema escuro opcional do Superadmin.

Conhecimento de UI carregado no repositório em `.agents/skills/{apple-design,emil-design-eng,mobile-native}/SKILL.md`, a partir de [emilkowalski/skills](https://github.com/emilkowalski/skills) @ `0f2e23b32bb1265e84cff8d3e75785fec953fb1b` (licença MIT inclusa). Comandos reproduzíveis na raiz, se desejar atualizar manualmente usando a ferramenta Skills:

```bash
npx skills@latest add emilkowalski/skills --skill apple-design
npx skills@latest add emilkowalski/skills --skill emil-design-eng
npx skills@latest add emilkowalski/skills --skill mobile-native
```

Estas skills são instruções de desenvolvimento, não dependências de produção. Seguir feedback imediato, movimento intencional, redução de movimento, tipografia legível, `viewport-fit=cover`, safe areas e entrada de dados sem zoom forçado. Nunca copiar recursos proprietários da Apple, nem afirmar homologação física sem evidência.
