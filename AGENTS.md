# Convenções permanentes: Planora

- Produto: **Planora**. Nunca chamar o produto de "Planora 2.0".
- Prioridade: interface limpa e organizada, código TypeScript estrito, poucos conceitos por arquivo.
- Base: React + Vite + shadcn/ui, preset `b2pjIZwOW`.
- Visual: branco, tipografia discreta, espaço consistente, bordas suaves, cantos arredondados, ícones lucide. Verde somente em detalhes de ação e indicadores. Não colocar fundos verdes em páginas.
- Componentes: preferir `src/components/ui` gerados pelo CLI; compor interfaces em `src/components/shared`. Evitar CSS global que altere componentes do shadcn indiscriminadamente.
- Domínios: organizar cada feature em seu diretório; modelos e invariantes são explícitos e testados.
- Backend: zero autenticação fictícia, zero confiança em tenant_id do cliente, separar credenciais e chave Gemini exclusivamente no servidor.
- Sem gateways de pagamento por enquanto. Sem KDS no Food; usar impressão de comandas em implementação futura segura.
- Garçom recebe tela própria mobile (não navegação Superadmin) quando permissões reais estiverem disponíveis.
- A base atual roda em modo demonstrativo local; não chamar recursos simulados de produção.
- Não inserir dependências novas sem motivação. Não copiar o legado para a nova arquitetura.
