-- CPF remains numeric; CNPJ may contain letters in its first twelve positions.
ALTER TABLE public.company_profile DROP CONSTRAINT company_profile_document_check;
--> statement-breakpoint
ALTER TABLE public.company_profile ADD CONSTRAINT company_profile_document_check
  CHECK (document IS NULL OR document ~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$');
