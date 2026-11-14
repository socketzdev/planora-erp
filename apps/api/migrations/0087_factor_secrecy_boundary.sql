-- Runtime never reads TOTP secrets. It may only check the factor's verified bit
-- via a fixed SECURITY DEFINER function, while the identity login can read the
-- required read-only platform role metadata.
GRANT SELECT ON public.platform_administrator,public.platform_role,
 public.platform_role_permission,public.platform_administrator_role
 TO planora_identity;
--> statement-breakpoint
CREATE FUNCTION public.planora_factor_verified(p_user text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT f.verified FROM public."twoFactor" f WHERE f."userId"=p_user
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.planora_factor_verified(text)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.planora_factor_verified(text) TO planora_runtime;
--> statement-breakpoint
REVOKE SELECT ON public."twoFactor" FROM planora_runtime;
