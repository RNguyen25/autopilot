BEGIN;

CREATE TABLE public.profiles (
    user_id uuid PRIMARY KEY DEFAULT auth.uid()
        REFERENCES auth.users (id) ON DELETE CASCADE,
    display_name text NOT NULL DEFAULT '',
    default_day_type text NOT NULL DEFAULT 'lazy'
        CHECK (default_day_type IN ('lazy', 'focus', 'recovery', 'social', 'errands', 'active')),
    preferences jsonb NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(preferences) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.saved_plans (
    user_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users (id) ON DELETE CASCADE,
    id uuid NOT NULL,
    schema_version integer NOT NULL CHECK (schema_version > 0),
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, id)
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select_own
    ON public.profiles FOR SELECT TO authenticated
    USING (auth.uid() = user_id);
CREATE POLICY profiles_insert_own
    ON public.profiles FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);
CREATE POLICY profiles_update_own
    ON public.profiles FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
CREATE POLICY profiles_delete_own
    ON public.profiles FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY saved_plans_select_own
    ON public.saved_plans FOR SELECT TO authenticated
    USING (auth.uid() = user_id);
CREATE POLICY saved_plans_insert_own
    ON public.saved_plans FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);
CREATE POLICY saved_plans_update_own
    ON public.saved_plans FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
CREATE POLICY saved_plans_delete_own
    ON public.saved_plans FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.saved_plans FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.saved_plans TO authenticated;

CREATE FUNCTION public.touch_profile_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
END;
$function$;

CREATE FUNCTION public.touch_saved_plan()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
    NEW.updated_at := pg_catalog.now();
    NEW.revision := OLD.revision + 1;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.touch_profile_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.touch_saved_plan() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER profiles_touch_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.touch_profile_updated_at();
CREATE TRIGGER saved_plans_touch_updated_at
    BEFORE UPDATE ON public.saved_plans
    FOR EACH ROW EXECUTE FUNCTION public.touch_saved_plan();

COMMIT;
