# Painel Planora Food — implementação visual

**Objetivo:** reproduzir as referências fornecidas para visão geral, mesas, pedidos, PDV, cozinha, clientes e relatórios, preservando o tema Planora e a preferência por superfícies sem vidro.

**Acesso e dados:** o painel da empresa usa somente as empresas retornadas pelo contexto autenticado existente. Os módulos operacionais, pagamentos, impressão e métricas ainda não possuem backend verificado; a área real deve informar indisponibilidade e não apresentar números inventados. A seleção do Food é explícita porque o contexto autenticado ainda não informa o ecossistema da empresa. Uma prévia separada, explicitamente identificada e inteiramente em memória, permite explorar o desenho e interações com dados fictícios.

**Plano de execução:**
1. Implementar estrutura responsiva, navegação e componentes seguindo as imagens; reutilizar a tipografia e identidade do projeto.
2. Reproduzir as telas de referência com interações locais na prévia e estados transparentes na área autenticada.
3. Conferir navegação, filtros, ações, acesso e ausência de overflow no navegador, além de build, lint e testes aplicáveis.
4. Comparar capturas com as imagens, registrar diferenças e limitações, e publicar somente arquivos desta entrega no ramo existente.

**Limitações conhecidas:** cadastro de empresa não implica provisionamento, associação de usuário ou ativação; pagamentos, emissão fiscal, impressão e isolamento contra comprometimento de credencial não devem ser simulados como concluídos.

**Continuação em 04/11:** a identificação de empresas Food pelo perfil e o cadastro inicial persistente de mesas foram implementados separadamente em `2026-11-04-food-mesas-reais.md`; permissão e vínculo do responsável ainda dependem de provisionamento.
