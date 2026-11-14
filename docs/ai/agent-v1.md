# Planora Agent: ações supervisionadas dentro do ERP

## O que funciona nesta versão

O Planora Food continua respondendo perguntas pelo Gemini e pelas quatro ferramentas de leitura já aprovadas (mesas, cardápio, caixa manual para gestor e estoque mínimo para gestor).

Pedidos explícitos de **cadastrar um produto** passam por um segundo fluxo de Gemini **function calling** com a ferramenta fechada \`draft_food_product\`, que apenas prepara um rascunho. O usuário vê nome, categoria, preço em centavos convertido e descrição, além do escopo da unidade.

Nada é gravado até o operador clicar **Confirmar cadastro**. O frontend envia ao backend um token HMAC assinado com \`BETTER_AUTH_SECRET\`, ligado a identidade, sessão, empresa, filial, produto e chave UUID de idempotência, com validade máxima de 3 minutos. O backend nunca confia em parâmetros de escrita fornecidos livremente pelo Gemini ou navegador. Na execução, as permissões são conferidas novamente e a escrita usa o esquema atual de produtos, RLS, autor e \`request_key\`. Repetir o mesmo token após falha de rede retorna o mesmo produto (sem duplicá-lo).

Outros pedidos continuam **somente leitura**, sem SQL gerado pelo modelo, ações administrativas arbitrárias, alteração de permissões, cobrança ou pagamentos. O Superadmin ainda oferece apenas análises e o handoff com aprovação nativa, não ações escritas pelo Gemini.

## Configuração

\`GEMINI_API_KEY\` e \`BETTER_AUTH_SECRET\` são definidos somente no backend. \`GEMINI_MODEL\` usa por padrão \`gemini-2.5-flash\`. Nenhuma chave vai para o navegador. É necessário um usuário gerencial com permissão \`food_product_permission manage\` na unidade. O limite de chamadas existente (\`food_ai_admit\`) continua valendo para o planejamento e para as perguntas normais.

## Experiência visual

O painel Food Agent tem anel animado, entrada suave das mensagens, indicador de três pontos, cartão de proposta com etapas e botão de aprovação destacado. Não utiliza blur pesado. Respeita \`prefers-reduced-motion\` e alvos de toque de no mínimo 44px. A animação não substitui o status real do servidor.

## Limites e próximo ciclo

- Histórico de conversa e rascunho ficam só no navegador. Produtos aprovados persistem no banco com \`created_by\` e \`request_key\`. **Ainda não há uma tabela de auditoria de tentativas rejeitadas, logs de atividades de agentes, memória durável, timers nem automações recorrentes.**
- Se um usuário fechar a página durante um envio, o resultado pode ser incerto. Reenviar **a mesma aprovação** protege contra duplicatas até a expiração; depois conferir no catálogo antes de iniciar outra proposta.
- Chaves de assinatura rotacionadas invalidam propostas pendentes. A autorização para uma empresa é revalidada na execução e falha fechada se revogada.
- Precisam de implementação e homologação adicionais: ações de mesas, estoque e relatórios, propostas de operações do Superadmin, registro persistente de decisões, testes adversariais contra prompt injection, avaliação da compreensão do Gemini com dados reais, métricas/custos e testes manuais em Android/iOS. **Esta PR não reivindica um agente ClickUp completo.**
