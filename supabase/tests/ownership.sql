-- Run in the development SQL editor as postgres. All fixtures are rolled back.
BEGIN;

INSERT INTO auth.users (id) VALUES
    ('00000000-0000-4000-8000-000000000001'),
    ('00000000-0000-4000-8000-000000000002');
INSERT INTO public.profiles (user_id, display_name) VALUES
    ('00000000-0000-4000-8000-000000000001', 'First fixture'),
    ('00000000-0000-4000-8000-000000000002', 'Second fixture');
INSERT INTO public.saved_plans (user_id, id, schema_version, payload) VALUES
    ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 1, '{}'),
    ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000004', 1, '{}');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
DO $test$
BEGIN
    IF (SELECT count(*) FROM public.profiles) <> 1
       OR (SELECT count(*) FROM public.saved_plans) <> 1 THEN
        RAISE EXCEPTION 'Ownership isolation failed';
    END IF;
    UPDATE public.saved_plans SET payload = '{"checked":true}'
        WHERE id = '00000000-0000-4000-8000-000000000003';
    IF (SELECT revision FROM public.saved_plans) <> 2 THEN
        RAISE EXCEPTION 'Revision trigger failed';
    END IF;
    BEGIN
        UPDATE public.profiles SET user_id = '00000000-0000-4000-8000-000000000002';
        RAISE EXCEPTION 'Ownership change was allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
    BEGIN
        INSERT INTO public.saved_plans (user_id, id, schema_version, payload)
        VALUES ('00000000-0000-4000-8000-000000000002', gen_random_uuid(), 1, '{}');
        RAISE EXCEPTION 'Cross-account insert was allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
END;
$test$;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
DO $test$
BEGIN
    IF (SELECT count(*) FROM public.profiles) <> 1
       OR (SELECT count(*) FROM public.saved_plans) <> 1
       OR (SELECT display_name FROM public.profiles) <> 'Second fixture' THEN
        RAISE EXCEPTION 'Second account isolation failed';
    END IF;
END;
$test$;

SET LOCAL ROLE anon;
DO $test$
BEGIN
    BEGIN
        PERFORM 1 FROM public.profiles;
        RAISE EXCEPTION 'Anonymous profile read was allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
    BEGIN
        PERFORM 1 FROM public.saved_plans;
        RAISE EXCEPTION 'Anonymous plan read was allowed';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;
END;
$test$;

ROLLBACK;
SELECT 'Ownership, revision, and anonymous-access checks passed; fixtures rolled back.' AS result;
