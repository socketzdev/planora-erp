# Planora AI Hub: referências do ClickUp e limites

## Referências oficiais pesquisadas (2026-11-14)

- [AI Hub do ClickUp](https://help.clickup.com/hc/en-us/articles/36954958035863-AI-Hub): sidebar com Ask/Create, Skills, Workflows e Recent Chats.
- [Brain MAX chat](https://help.clickup.com/hc/en-us/articles/37456580967063-Chat-with-Brain-on-the-Brain-MAX-desktop-app): chats recentes, prompts salvos, sugestões, navegação lateral.
- [Agent Workflows](https://help.clickup.com/hc/en-us/articles/44785851374487-Create-and-run-an-Agent-Workflow): etapas e aprovações explícitas.
- [Ferramentas do ClickUp Brain](https://help.clickup.com/hc/pt-br/articles/33032484272023-O-que-s%C3%A3o-as-ferramentas-de-IA-do-ClickUp-Brain): ferramentas com escopos distintos.

Referências funcionais e de organização visual, **sem copiar código, logotipos, marcas, interface pixel a pixel, assets ou funcionalidades que o Planora não suporta**.

## Implementado

Painel unificado *Planora Agent* em Food e Superadmin, com sidebar recolhível e abas **Chats**, **Ferramentas** e **Atividade**. A experiência oferece:

- Nova conversa, histórico **somente enquanto esta página estiver montada**, busca em até oito conversas e títulos extraídos do primeiro pedido. Não usa localStorage, sessionStorage, cookies próprios ou servidor de histórico.
- Sugestões prontas que preenchem o compositor, atalho **Alt+K** para focá-lo e respeito a leitor de tela, foco visível, botões acessíveis e a preferência do sistema por movimento reduzido.
- Lista real de ferramentas: quatro consultas do Food e cadastro de produto com aprovação; duas consultas do Superadmin e ações administrativas **guiadas fora do chat**. O painel não oferece agentes de web search, ações financeiras, agendamentos ou conectores inexistentes.
- Atividade na sessão: solicitação, resposta, aprovação aguardada, cadastro confirmado, falha, cancelamento. **Esta é uma linha do tempo local da interface, não um log de auditoria do servidor.** Respostas de servidor e transições condicionam os estados da UI.
- Prévia com validade e contador visível. Quando expira, o botão de aprovação fica indisponível; o backend também valida validade, sessão, empresa, filial, escopo e assinatura HMAC.
- Layout responsivo: três colunas em desktop amplo, duas com indicadores abaixo em telas médias e sidebar recolhida por padrão em celulares. Sem blur pesado, mantendo o branco e verde característicos do Planora.

## Limitações e riscos pendentes

Atualmente, o Planora Agent tem uma única ferramenta de escrita supervisionada: **cadastrar produtos**. Ele ainda não cria agendamentos, não executa tarefas de Superadmin via Gemini, não mantém memória durável e não executa cadeias arbitrárias de ferramentas. Também não existem conversas históricas persistentes, trilha completa de auditoria das decisões, conexões externas, busca web do agente, nem automações por gatilhos. Não denominar a interface de agente universal ou equivalente funcional ao ClickUp.

Para produção, são necessários testes manuais mobile em Android/iOS, revisão de acessibilidade e de contrastes, inspeção visual real em Chromium/Firefox, e teste com chave Gemini real. Não enviar dados pessoais ou segredos ao modelo. Só adicionar histórico persistente se existir autorização, política de retenção e isolamento de tenant, empresa e sessão.
