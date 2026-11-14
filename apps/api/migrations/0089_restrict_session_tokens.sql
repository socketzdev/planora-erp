-- Identity writer alone can read session tokens. Restricted runtime only
-- validates a (user_id, session_id) pair using planora_lock_identity_session.
REVOKE SELECT ON public.session FROM planora_runtime;
