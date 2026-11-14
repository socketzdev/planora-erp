-- Prepare one operational unit automatically for every new Planora Food
-- company. The company remains pending: this trigger MUST NOT grant user
-- membership, assign an owner, publish a plan or activate the tenant.
CREATE FUNCTION public.planora_food_default_branch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.ecosystem_id='food' THEN
    INSERT INTO public.branch (tenant_id,company_id,name)
    SELECT NEW.tenant_id,NEW.company_id,'Matriz'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.branch b
      WHERE b.tenant_id=NEW.tenant_id AND b.company_id=NEW.company_id
    );
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.planora_food_default_branch()
FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
--> statement-breakpoint
-- The other profile trigger creates the provisioning job in the same commit.
CREATE TRIGGER food_profile_default_branch
AFTER INSERT ON public.company_profile
FOR EACH ROW WHEN (NEW.ecosystem_id='food')
EXECUTE FUNCTION public.planora_food_default_branch();
--> statement-breakpoint
-- Backfill only still-pending Food spaces with no branches. Preserve existing
-- active/suspended installations and any manually configured units.
INSERT INTO public.branch (tenant_id,company_id,name)
SELECT p.tenant_id,p.company_id,'Matriz'
FROM public.company_profile p
JOIN public.tenant t ON t.id=p.tenant_id AND t.status='pending'
WHERE p.ecosystem_id='food'
  AND NOT EXISTS (
    SELECT 1 FROM public.branch b
    WHERE b.tenant_id=p.tenant_id AND b.company_id=p.company_id
  );
