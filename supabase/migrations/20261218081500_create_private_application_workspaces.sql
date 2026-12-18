-- Isolated Pipeline QA staging schema. No production data is copied.
CREATE TABLE public.application_workspaces (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  workspace jsonb NOT NULL DEFAULT '{"apps": [], "theme": "system"}'::jsonb
    CHECK (
      jsonb_typeof(workspace) = 'object'
      AND workspace ? 'apps'
      AND jsonb_typeof(workspace -> 'apps') = 'array'
      AND workspace ? 'theme'
      AND jsonb_typeof(workspace -> 'theme') = 'string'
    ),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.application_workspaces ENABLE ROW LEVEL SECURITY;

CREATE POLICY application_workspaces_select_own
  ON public.application_workspaces FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY application_workspaces_insert_own
  ON public.application_workspaces FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY application_workspaces_update_own
  ON public.application_workspaces FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY application_workspaces_delete_own
  ON public.application_workspaces FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

REVOKE ALL ON TABLE public.application_workspaces FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.application_workspaces TO authenticated;
