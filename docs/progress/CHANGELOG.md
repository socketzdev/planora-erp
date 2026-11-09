# Registro

01/11/2026: início documental da Fase 00; cópia integral da especificação e registros de preparação. Nenhuma alteração de produto ou dados.

01/11/2026: workspace inicial, health HTTP, página de estado, testes básicos e configuração de CI; CI remoto e banco ainda pendentes.

01/11/2026: base de dados de desenvolvimento e testes com PostgreSQL/Drizzle, migration, papéis, readiness, lint, testes de integração e instalação limpa; configuração CI expandida. CI remoto continua pendente.

01/11/2026, revisão: privilégios padrão de banco reduzidos, testes de isolamento do banco de teste fortalecidos, workflow verificado sintaticamente e comandos reproduzidos em instância nova.

02/11/2026: adicionados MFA por sessão, proteções de autenticação e catálogo inicial de ecossistemas, segmentos e módulos planejados. O console passa a apresentar navegação, busca e temas claro/escuro. A especificação completa do Superadmin foi preservada no repositório; a maior parte dos módulos permanece pendente.

02/11/2026: incluído comando interativo de bootstrap para desenvolvimento local, sem senha padrão, e índice de e-mail sem distinção de caixa. A concessão auditável para produção permanece pendente.

02/11/2026: adicionados papéis internos e permissões distintas de leitura, invalidação de MFA por mudanças de atribuição/política e registro técnico das mudanças. A identidade do operador humano e a retenção independente da auditoria ainda não foram implementadas.

02/11/2026: endurecidas as funções de auditoria, bloqueado TRUNCATE nas tabelas de segurança e registrada uma fotografia consistente dos papéis, permissões e atribuições. A migração usa NOWAIT e deve ser repetida manualmente caso uma transação concorrente esteja escrevendo nesses dados.

02/11/2026: adicionados modelos de tenant, empresa, unidade, vínculo e escopos; RLS e rotas autenticadas de leitura com paginação e contexto transacional. Provisionamento e gestão de vínculos continuam pendentes.

02/11/2026: adicionada consulta protegida aos papéis e permissões internas, com página de segurança, atualização periódica e manual e permissão de leitura específica. A gestão de operadores e concessões continua pendente.

03/11/2026: interface web redesenhada na direção Apple Design: fonte do sistema com tracking por tamanho, paleta neutra com acento azul, materiais translúcidos restritos ao chrome do console (sidebar, topbar e busca), feedback no toque, respeito às preferências de movimento, transparência e contraste, e tabela do diretório em cartões sob telas estreitas. A direção anterior "sem efeito de vidro" fica registrada como histórica; a validação visual ocorreu em prévia isolada com dados sintéticos.

03/11/2026: refino da direção Apple: botões, filtros e chips em cápsula, raios maiores em cartões e campos, ícones de ação circulares, barras de rolagem discretas e tipografia Inter Variable embutida (aproximação aberta da SF Pro fora do macOS, licença OFL) com pré-carregamento no HTML.

03/11/2026: acento do Superadmin passa de azul para verde claro no console e no gate de MFA (preenchimentos com texto verde-escuro para contraste AA); as telas de acesso mantêm o azul. A topbar ganha um avatar com popover de conta (material, foco gerenciado, "Sair da conta" em vermelho).

03/11/2026: login refeito conforme a referência do usuário: painel esquerdo com a arte glassmorphism fornecida (WebP otimizado + recorte de arte para telas menores), formulário com "Acesse sua conta", campos com placeholder, botão verde escuro "Entrar" e "Acessar com Google" com a logo oficial colorida; acento verde escopado no login.

03/11/2026: arte do login e da recuperação passa a ser exibida inteira, sem cortes, em qualquer largura (fundo com as cores das bordas da imagem); tela de recuperação de acesso refeita na mesma composição com a arte de segurança fornecida, marca em tile, campo de e-mail e nota de segurança.

03/11/2026: corrigidos relatos do usuário no login e na recuperação: o card se ajusta à altura da janela (sem rolagem em desktops comuns) e o fundo do painel de arte voltou ao eco desfocado da própria imagem para fundir as bordas.

03/11/2026: arte estendida com o próprio fundo da imagem (2304×2100); o painel preenche 100% com a arte (`object-fit: cover` fixado no canto superior esquerdo) — composição original inteira, sem corte e sem espaço vazio.

05/11/2026: implementado o vínculo do responsável por empresa pendente com aceite da pessoa indicada (ADR 005). O operador com a nova permissão `platform.companies.owner` (papel `platform_admin`) indica por e-mail, com MFA, origem e prova assinada conferida no banco; a pessoa indicada confirma em `/vincular`, criando associação, escopos de empresa e unidades, conclusão da etapa `owner` da fila e trilha transacional. Recusa, revogação com encerramento de acesso e devolução da etapa para aguardando, expiração de 30 dias, idempotência e concorrência coberta por testes; a empresa permanece pendente. Página `/vincular` lista apenas os vínculos do próprio usuário. Verificação em navegador com dados sintéticos, removidos ao final; dados de venda continuam inexistentes e nada foi ativado.

05/11/2026: Planora Food ganhou atendimento de mesas completo sobre a interface existente: sessões com uma única abertura por mesa, comanda digital com itens (rascunho → cozinha → pronto → entregue/cancelado), totais reais, fila de cozinha com transições e o painel da mesa com as abas Pedido, Clientes e Detalhes. "Solicitar conta" apenas registra a solicitação; não há fechamento ou cobrança nesta etapa. O modal da mesa substitui o painel lateral (decisão do usuário). Corrigido o defeito visual das páginas que "recarregavam": a atualização de dados agora é silenciosa. Verificado no navegador com dados sintéticos; os dados sintéticos permanecem no planora_dev para demonstração.

05/11/2026: Planora Food recebeu o desenho completo do salão no modelo aprovado — Mesa/Comanda digital com itens em rascunho/enviado/em preparo/pronto/entregue, cozinha com avanço de estágios, totais reais, transferência auditada, fechamento manual pelo caixa com confirmação de duas etapas, impressão de comanda e divisão de conta por pessoas. O tema segue Apple/verde; no mobile o layout vira bottom sheet de largura total. Nenhum valor é fabricado e nenhum pagamento é simulado.

08/11/2026: Planora Food ganhou Clientes (cadastro, edição e busca por unidade) e Estoque (saldo declarado, mínimo e ajustes com motivo), com a migração 0057, RLS forçada e funções auditáveis `food_update_customer` e `food_adjust_stock`. O vínculo do cliente com a mesa e a baixa automática por venda ainda não existem.
08/11/2026: Planora Food ganhou Pedidos, Financeiro e Relatórios com dados reais de atendimentos e pagamentos, visão geral somando `food_payment` e edição de produto pelo cardápio (PATCH com função auditável `food_update_product`). A migração 0055 expõe só o fuso da empresa ao runtime e a 0056 permite a edição sem `UPDATE` direto. Taxa de serviço, remoção por conta e Configurações seguem como antes.
08/11/2026: Planora Food ganhou taxa de serviço configurável por unidade (0053; 0–20%, padrão 0), em linha separada na comanda, nos cards, na conta e no pagamento. A remoção da taxa por conta (0054) é auditada com eventos `fee_waived`/`fee_restored`. A tela Configurações é real, com stepper e modo leitura para quem não gerencia. Também entraram ordenação natural das mesas e refinamentos HIG no mobile (controle segmentado de categorias, lista inset, cabeçalho do sheet, foco só por teclado).
