# ADR 001 — fundação proposta

Status: proposta, aguardando prova de compatibilidade. Contexto: SaaS multi-tenant para alimentação, com equipe inicial pequena e integridade como prioridade. Alternativas: TypeScript/React/NestJS; ASP.NET com frontend separado; ERP existente. Proposta: TypeScript estrito, React/Vite, NestJS e PostgreSQL, conforme especificação; reduz linguagens e mantém fronteiras explícitas. Consequências: validação de runtime, disciplina transacional e operação própria continuam necessárias. Não prova segurança nem capacidade.
