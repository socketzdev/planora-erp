# Riscos

| Risco | Probabilidade / impacto | Mitigação | Responsável |
|---|---|---|---|
| Vazamento entre tenants | desconhecida / crítico | RLS, autorização e testes A/B com pool | técnico a designar |
| Erro financeiro ou duplicação | desconhecida / crítico | decimal, transações e idempotência | técnico e negócio a designar |
| Cobertura fiscal insuficiente | desconhecida / alto | escopo por jurisdição, parceiro e homologação | fiscal a designar |
| Impressão falha | desconhecida / alto | teste físico e recuperação | operação a designar |
| Offline presumido | desconhecida / alto | definir operações e conflitos antes de prometer | produto a designar |
| Infraestrutura não disponível | alta / médio | obter banco de teste isolado | técnico a designar |
| Dependências incompatíveis | desconhecida / médio | instalar e executar conjunto fixado | técnico a designar |
| Custo do piloto desconhecido | alta / alto | cotações e cenários explícitos | negócio a designar |

| Risco atual | Impacto | Situação |
|---|---|---|
| Perda do autenticador de um administrador | Alto | Recuperação de MFA ainda não implementada; não liberar operação em produção. |
| Credencial de runtime da identidade comprometida | Crítico | Runtime ainda escreve em tabelas de identidade e sessão; segregar credenciais e revisar arquitetura antes de produção. |
| Proxy não substitui o IP do cliente | Alto | Exigir proxy confiável configurado e cabeçalho sobrescrito conforme README; validar implantação real. |
| Concessão ou revogação administrativa sem auditoria | Alto | Não há fluxo de concessão com identificação humana; o registro técnico pode ser alterado pelo proprietário do banco. Implementar auditoria independente e revisão antes de liberar operações sensíveis. |

| Requisição em andamento durante revogação | Médio | A leitura atual valida a autorização no início; operações futuras com dados sensíveis exigem política transacional explícita. |
| Contexto de tenant forjado por SQL arbitrário | Crítico | Variáveis de contexto são definidas pelo runtime; RLS protege contra filtros omitidos, mas não contra credencial comprometida ou injeção SQL. Reforçar a fronteira antes de produção. |
| Cobertura parcial de isolamento | Alto | As verificações atuais cobrem apenas as leituras implementadas de tenants, empresas e unidades. Arquivos, filas, relatórios e escritas ainda não existem. |
