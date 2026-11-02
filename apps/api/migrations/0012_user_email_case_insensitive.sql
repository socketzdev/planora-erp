CREATE UNIQUE INDEX user_email_case_insensitive_idx ON public."user" (lower(email));
