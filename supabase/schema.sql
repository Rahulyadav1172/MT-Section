-- ============================================================================
-- Ayodhya Police Motor Transport (MT) Branch - Digital Fleet Management System
-- Portal: mt.ayodhyapolice.in
-- Complete Supabase PostgreSQL Schema, RLS Policies, Triggers, Storage & Seed
-- Run directly in Supabase SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

-- 1.1 Role-Based Access Control (Maps Supabase Auth users to Police MT Roles)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin')),
  role_title TEXT NOT NULL,
  officer_name TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.2 Master Fleet Registry (222+ Police Vehicles)
CREATE TABLE IF NOT EXISTS public.vehicles (
  id TEXT PRIMARY KEY,
  reg_no TEXT UNIQUE NOT NULL,
  call_sign TEXT NOT NULL,
  department TEXT NOT NULL CHECK (department IN ('Civil Police', 'Traffic Police', 'UP 112 (PRV)')),
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('Heavy', 'Medium', 'Light (Small)', 'Two-Wheeler (Motorcycle)')),
  make TEXT NOT NULL,
  model TEXT NOT NULL,
  full_name TEXT NOT NULL,
  manufacturing_year INTEGER NOT NULL CHECK (manufacturing_year BETWEEN 2000 AND 2035),
  fuel_type TEXT NOT NULL DEFAULT 'Diesel' CHECK (fuel_type IN ('Diesel', 'Petrol')),
  engine_cc TEXT DEFAULT '1999 cc',
  seating TEXT DEFAULT '5',
  allocation_unit TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  driver_pno TEXT NOT NULL,
  driver_mobile TEXT NOT NULL DEFAULT '+91 94544 00000',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Under Maintenance', 'Reserve')),
  odometer INTEGER NOT NULL DEFAULT 0 CHECK (odometer >= 0),
  original_mileage NUMERIC(5,2) NOT NULL DEFAULT 14.0,
  current_mileage NUMERIC(5,2) NOT NULL DEFAULT 13.0,
  mileage_threshold_pct NUMERIC(5,2) NOT NULL DEFAULT 20.0,
  is_poor_performing BOOLEAN GENERATED ALWAYS AS (
    CASE
      WHEN original_mileage > 0
       AND ((original_mileage - current_mileage) / original_mileage) * 100 >= mileage_threshold_pct
      THEN TRUE
      ELSE FALSE
    END
  ) STORED,
  chassis_no TEXT NOT NULL,
  photos JSONB NOT NULL DEFAULT '{"engine": null, "interior": null, "exterior": null}'::jsonb,
  transfer_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  service_expiry DATE NOT NULL,
  rc_expiry DATE NOT NULL,
  fitness_expiry DATE NOT NULL,
  puc_expiry DATE NOT NULL,
  gps_lat NUMERIC(9,6) DEFAULT 26.774500,
  gps_lng NUMERIC(9,6) DEFAULT 82.142200,
  gps_speed_kmh INTEGER DEFAULT 0,
  gps_status TEXT DEFAULT 'Stopped' CHECK (gps_status IN ('Moving', 'Idle', 'Stopped')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Drop dependent legacy compliance trigger before removing insurance_expiry column
DROP TRIGGER IF EXISTS trg_sync_compliance ON public.vehicles;
ALTER TABLE public.vehicles DROP COLUMN IF EXISTS insurance_expiry CASCADE;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS transfer_history JSONB NOT NULL DEFAULT '[]'::jsonb;
UPDATE public.vehicles SET fuel_type = 'Petrol' WHERE fuel_type NOT IN ('Diesel', 'Petrol');
ALTER TABLE public.vehicles DROP CONSTRAINT IF EXISTS vehicles_fuel_type_check;
ALTER TABLE public.vehicles ADD CONSTRAINT vehicles_fuel_type_check CHECK (fuel_type IN ('Diesel', 'Petrol'));
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON public.vehicles (status);
CREATE INDEX IF NOT EXISTS idx_vehicles_poor_perf ON public.vehicles (is_poor_performing);
CREATE INDEX IF NOT EXISTS idx_vehicles_dept_type ON public.vehicles (department, vehicle_type);
CREATE INDEX IF NOT EXISTS idx_vehicles_call_sign ON public.vehicles (LOWER(call_sign));
CREATE INDEX IF NOT EXISTS idx_vehicles_chassis ON public.vehicles (LOWER(chassis_no));
CREATE INDEX IF NOT EXISTS idx_user_roles_username_lower ON public.user_roles (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_user_roles_badge_lower ON public.user_roles (LOWER(badge_id));

-- 1.3 Maintenance, Repair & 3-5 Year Expense Logs (with Digital Job Card / Bill URLs)
CREATE TABLE IF NOT EXISTS public.maintenance_logs (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  service_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Kolkata')::date,
  workshop TEXT NOT NULL,
  work_description TEXT NOT NULL,
  cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  state TEXT NOT NULL DEFAULT 'Completed' CHECK (state IN ('Completed', 'In Progress')),
  job_card_url TEXT,
  job_card_name TEXT,
  bill_url TEXT,
  bill_name TEXT,
  logged_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maint_vehicle_date ON public.maintenance_logs (vehicle_id, service_date DESC);
CREATE INDEX IF NOT EXISTS idx_maint_sort ON public.maintenance_logs (service_date DESC, created_at DESC, id ASC);
CREATE INDEX IF NOT EXISTS idx_maint_state ON public.maintenance_logs (state);

-- 1.4 Fuel & Logbook Reconciliation Logs
CREATE TABLE IF NOT EXISTS public.fuel_logs (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  issue_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Kolkata')::date,
  slip_no TEXT NOT NULL,
  liters_issued NUMERIC(8,2) NOT NULL CHECK (liters_issued > 0),
  prev_odometer INTEGER NOT NULL CHECK (prev_odometer >= 0),
  new_odometer INTEGER NOT NULL CHECK (new_odometer >= 0),
  distance_km INTEGER NOT NULL,
  actual_efficiency NUMERIC(6,2) NOT NULL DEFAULT 0,
  expected_liters NUMERIC(8,2) NOT NULL DEFAULT 0,
  variance_liters NUMERIC(8,2) NOT NULL DEFAULT 0,
  variance_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  reconciliation_status TEXT NOT NULL CHECK (reconciliation_status IN ('Verified', 'Minor Variance', 'Discrepancy')),
  reason TEXT,
  notes TEXT,
  logged_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fuel_vehicle_date ON public.fuel_logs (vehicle_id, issue_date DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_sort ON public.fuel_logs (issue_date DESC, new_odometer DESC, created_at DESC, id ASC);
CREATE INDEX IF NOT EXISTS idx_fuel_status ON public.fuel_logs (reconciliation_status);
CREATE INDEX IF NOT EXISTS idx_fuel_vehicle_slip_lower ON public.fuel_logs (vehicle_id, LOWER(slip_no));

-- 1.5 Automated Compliance Reminders (Servicing, PUC, Fitness, RC)
CREATE TABLE IF NOT EXISTS public.compliance_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id TEXT NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL CHECK (alert_type IN ('Servicing', 'PUC', 'Fitness', 'RC')),
  expiry_date DATE NOT NULL,
  days_remaining INTEGER NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('expired', '7d', '15d', '30d', 'valid')),
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (vehicle_id, alert_type)
);

-- Clean up any legacy Insurance alerts on existing databases
DELETE FROM public.compliance_alerts WHERE alert_type = 'Insurance';
ALTER TABLE public.compliance_alerts DROP CONSTRAINT IF EXISTS compliance_alerts_alert_type_check;
ALTER TABLE public.compliance_alerts ADD CONSTRAINT compliance_alerts_alert_type_check CHECK (alert_type IN ('Servicing', 'PUC', 'Fitness', 'RC'));

CREATE INDEX IF NOT EXISTS idx_compliance_tier ON public.compliance_alerts (tier, days_remaining);
CREATE INDEX IF NOT EXISTS idx_compliance_resolved_expiry ON public.compliance_alerts (resolved, expiry_date);

-- 1.6 Governance Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_created_desc ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user_id ON public.audit_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_email_lower ON public.user_roles (LOWER(email));

-- ============================================================================
-- 2. HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = auth.uid() LIMIT 1;
$$;

-- Resolve Officer ID (username / badge_id) to Supabase Auth email for Officer ID login
CREATE OR REPLACE FUNCTION public.resolve_officer_email(login_ident TEXT)
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT email
  FROM public.user_roles
  WHERE LOWER(username) = LOWER(TRIM(login_ident))
     OR LOWER(badge_id) = LOWER(TRIM(login_ident))
     OR LOWER(email) = LOWER(TRIM(login_ident))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_officer_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_officer_email(TEXT) TO anon, authenticated;

-- Provision or link a public.user_roles row for an auth.users account
CREATE OR REPLACE FUNCTION public.ensure_user_role_row(
  p_user_id UUID,
  p_email TEXT,
  p_meta JSONB,
  p_app_meta JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_username TEXT;
  v_officer_name TEXT;
  v_badge_id TEXT;
BEGIN
  IF COALESCE(TRIM(p_email), '') = '' THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE LOWER(email) = LOWER(p_email)) THEN
    UPDATE public.user_roles
    SET user_id = COALESCE(user_id, p_user_id)
    WHERE LOWER(email) = LOWER(p_email)
      AND user_id IS NULL;
    RETURN;
  END IF;

  IF (SELECT COUNT(*) FROM public.user_roles) = 0 THEN
    v_role := 'super_admin';
  ELSIF COALESCE(p_app_meta->>'provisioned_by', '') = 'super_admin' THEN
    -- Only accounts explicitly provisioned via admin_create_officer_account receive 'admin' automatically.
    v_role := 'admin';
  ELSE
    -- Block privilege escalation from public /auth/v1/signup calls.
    RETURN;
  END IF;

  v_username := COALESCE(NULLIF(TRIM(p_meta->>'username'), ''), SPLIT_PART(p_email, '@', 1));
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE LOWER(username) = LOWER(v_username)) THEN
    v_username := v_username || '_' || LEFT(p_user_id::TEXT, 4);
  END IF;

  v_officer_name := COALESCE(NULLIF(TRIM(p_meta->>'officer_name'), ''), v_username);
  v_badge_id := COALESCE(NULLIF(TRIM(p_meta->>'badge_id'), ''), UPPER(v_role) || '-' || LEFT(p_user_id::TEXT, 6));

  INSERT INTO public.user_roles (user_id, email, username, role, role_title, officer_name, badge_id)
  VALUES (
    p_user_id,
    LOWER(TRIM(p_email)),
    LOWER(TRIM(v_username)),
    v_role,
    CASE WHEN v_role = 'super_admin' THEN 'Super Admin' ELSE 'Admin' END,
    v_officer_name,
    v_badge_id
  )
  ON CONFLICT (email) DO UPDATE
    SET user_id = COALESCE(public.user_roles.user_id, EXCLUDED.user_id)
    WHERE public.user_roles.user_id IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_user_role_row(UUID, TEXT, JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- Auto-link / provision public.user_roles whenever a user is created in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.ensure_user_role_row(
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data, '{}'::jsonb),
    COALESCE(NEW.raw_app_meta_data, '{}'::jsonb)
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

-- Super Admin RPC: Create a new confirmed Admin / MT Operator account without terminating active session
CREATE OR REPLACE FUNCTION public.admin_create_officer_account(
  p_name TEXT,
  p_email TEXT,
  p_password TEXT,
  p_badge_id TEXT DEFAULT '',
  p_username TEXT DEFAULT ''
)
RETURNS public.user_roles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_raw_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_name TEXT := TRIM(COALESCE(p_name, ''));
  v_badge TEXT := TRIM(COALESCE(p_badge_id, ''));
  v_uname TEXT := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_username, '')), '[^a-zA-Z0-9._-]', '_', 'g'));
  v_email TEXT;
  v_uid UUID := gen_random_uuid();
  v_row public.user_roles;
BEGIN
  IF auth.uid() IS NULL OR public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Permission denied: Only Super Admin can create officer accounts.';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'Officer full name is required.';
  END IF;
  IF v_raw_email = '' AND v_uname <> '' THEN
    v_email := v_uname || '@ayodhyapolice.in';
  ELSE
    v_email := v_raw_email;
  END IF;
  IF v_email = '' OR POSITION('@' IN v_email) = 0 THEN
    RAISE EXCEPTION 'Valid Login ID or Email address is required.';
  END IF;
  IF LENGTH(COALESCE(p_password, '')) < 8 THEN
    RAISE EXCEPTION 'Password must be at least 8 characters.';
  END IF;

  IF v_uname = '' THEN
    v_uname := LOWER(REGEXP_REPLACE(SPLIT_PART(v_email, '@', 1), '[^a-zA-Z0-9._-]', '_', 'g'));
  END IF;
  IF v_badge = '' THEN
    v_badge := 'MTO-' || UPPER(LEFT(v_uid::TEXT, 6));
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_email)
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE LOWER(email) = v_email) THEN
    RAISE EXCEPTION 'An officer account with email % already exists.', v_email;
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE LOWER(username) = v_uname) THEN
    v_uname := v_uname || '_' || LEFT(v_uid::TEXT, 4);
  END IF;

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_uid,
    'authenticated',
    'authenticated',
    v_email,
    crypt(p_password, gen_salt('bf')),
    NOW(),
    '{"provider":"email","providers":["email"],"provisioned_by":"super_admin"}'::jsonb,
    jsonb_build_object('officer_name', v_name, 'badge_id', v_badge, 'username', v_uname),
    NOW(),
    NOW(),
    '',
    '',
    '',
    ''
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    v_uid,
    v_uid,
    v_uid::TEXT,
    jsonb_build_object('sub', v_uid::TEXT, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email',
    NOW(),
    NOW(),
    NOW()
  );

  SELECT * INTO v_row FROM public.user_roles WHERE user_id = v_uid LIMIT 1;
  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_officer_account(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_officer_account(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- Super Admin RPC: Directly set/reset an MT Operator or Officer password without email delivery
CREATE OR REPLACE FUNCTION public.admin_reset_officer_password(
  p_row_id UUID,
  p_new_password TEXT
)
RETURNS public.user_roles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_row public.user_roles;
BEGIN
  IF auth.uid() IS NULL OR public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Permission denied: Only Super Admin can reset officer passwords.';
  END IF;
  IF LENGTH(COALESCE(p_new_password, '')) < 8 THEN
    RAISE EXCEPTION 'Password must be at least 8 characters.';
  END IF;

  SELECT * INTO v_row FROM public.user_roles WHERE id = p_row_id LIMIT 1;
  IF v_row.id IS NULL OR v_row.user_id IS NULL THEN
    RAISE EXCEPTION 'Officer auth account not found.';
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(p_new_password, gen_salt('bf')),
      email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
      updated_at = NOW()
  WHERE id = v_row.user_id;

  BEGIN
    DELETE FROM auth.sessions WHERE user_id = v_row.user_id;
  EXCEPTION WHEN undefined_table THEN
    NULL;
  END;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_officer_password(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_officer_password(UUID, TEXT) TO authenticated;

-- Super Admin RPC: Delete an MT Operator or Admin account (blocks self or last Super Admin)
CREATE OR REPLACE FUNCTION public.admin_delete_officer_account(
  p_row_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_row public.user_roles;
  v_super_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL OR public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Permission denied: Only Super Admin can remove officer accounts.';
  END IF;

  SELECT * INTO v_row FROM public.user_roles WHERE id = p_row_id LIMIT 1;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Officer record not found.';
  END IF;
  IF v_row.user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot delete your own active Super Admin account.';
  END IF;
  IF v_row.role = 'super_admin' THEN
    SELECT COUNT(*) INTO v_super_count FROM public.user_roles WHERE role = 'super_admin';
    IF v_super_count <= 1 THEN
      RAISE EXCEPTION 'Cannot remove the last remaining Super Admin account.';
    END IF;
  END IF;

  IF v_row.user_id IS NOT NULL THEN
    DELETE FROM auth.users WHERE id = v_row.user_id;
  ELSE
    DELETE FROM public.user_roles WHERE id = v_row.id;
  END IF;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_officer_account(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_officer_account(UUID) TO authenticated;

-- Super Admin RPC: Clear seeded demo/sample fleet rows (VEH-001..VEH-222) while preserving live vehicles
CREATE OR REPLACE FUNCTION public.admin_clear_demo_fleet_data()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL OR public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Permission denied: Only Super Admin can clear demo fleet data.';
  END IF;

  DELETE FROM public.vehicles WHERE id ~ '^VEH-[0-9]{3}$';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_clear_demo_fleet_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_clear_demo_fleet_data() TO authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Backfill any pre-existing auth.users created before schema.sql was executed
DO $$
DECLARE
  u RECORD;
BEGIN
  FOR u IN SELECT id, email, raw_user_meta_data FROM auth.users WHERE email IS NOT NULL AND TRIM(email) <> '' ORDER BY created_at ASC LOOP
    PERFORM public.ensure_user_role_row(u.id, u.email, COALESCE(u.raw_user_meta_data, '{}'::jsonb));
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vehicles_updated_at ON public.vehicles;
CREATE TRIGGER trg_vehicles_updated_at
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Automatically sync 30 / 15 / 7-day compliance_alerts whenever a vehicle changes
CREATE OR REPLACE FUNCTION public.sync_vehicle_compliance_alerts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec RECORD;
  d_left INTEGER;
  t_tier TEXT;
BEGIN
  FOR rec IN
    SELECT 'Servicing' AS a_type, NEW.service_expiry AS a_date UNION ALL
    SELECT 'PUC', NEW.puc_expiry UNION ALL
    SELECT 'Fitness', NEW.fitness_expiry UNION ALL
    SELECT 'RC', NEW.rc_expiry
  LOOP
    d_left := (rec.a_date - (NOW() AT TIME ZONE 'Asia/Kolkata')::date);
    IF d_left < 0 THEN t_tier := 'expired';
    ELSIF d_left <= 7 THEN t_tier := '7d';
    ELSIF d_left <= 15 THEN t_tier := '15d';
    ELSIF d_left <= 30 THEN t_tier := '30d';
    ELSE t_tier := 'valid';
    END IF;

    INSERT INTO public.compliance_alerts (vehicle_id, alert_type, expiry_date, days_remaining, tier, resolved, updated_at)
    VALUES (NEW.id, rec.a_type, rec.a_date, d_left, t_tier, (t_tier = 'valid'), NOW())
    ON CONFLICT (vehicle_id, alert_type)
    DO UPDATE SET
      expiry_date = EXCLUDED.expiry_date,
      days_remaining = EXCLUDED.days_remaining,
      tier = EXCLUDED.tier,
      resolved = EXCLUDED.resolved,
      updated_at = NOW();
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_compliance ON public.vehicles;
CREATE TRIGGER trg_sync_compliance
  AFTER INSERT OR UPDATE OF service_expiry, puc_expiry, fitness_expiry, rc_expiry
  ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.sync_vehicle_compliance_alerts();

-- Dynamic live view respecting caller RLS (security_invoker = true)
CREATE OR REPLACE VIEW public.compliance_alerts_live
WITH (security_invoker = true) AS
SELECT
  ca.id,
  ca.vehicle_id,
  ca.alert_type,
  ca.expiry_date,
  (ca.expiry_date - (NOW() AT TIME ZONE 'Asia/Kolkata')::date) AS days_remaining,
  CASE
    WHEN (ca.expiry_date - (NOW() AT TIME ZONE 'Asia/Kolkata')::date) < 0 THEN 'expired'
    WHEN (ca.expiry_date - (NOW() AT TIME ZONE 'Asia/Kolkata')::date) <= 7 THEN '7d'
    WHEN (ca.expiry_date - (NOW() AT TIME ZONE 'Asia/Kolkata')::date) <= 15 THEN '15d'
    WHEN (ca.expiry_date - (NOW() AT TIME ZONE 'Asia/Kolkata')::date) <= 30 THEN '30d'
    ELSE 'valid'
  END AS tier,
  ((ca.expiry_date - (NOW() AT TIME ZONE 'Asia/Kolkata')::date) > 30) AS resolved,
  ca.updated_at
FROM public.compliance_alerts ca;

GRANT SELECT ON public.compliance_alerts_live TO authenticated;

-- ============================================================================
-- 3. SCHEMA GRANTS & ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fuel_logs TO authenticated;
GRANT SELECT, UPDATE ON public.compliance_alerts TO authenticated;
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- user_roles policies
DROP POLICY IF EXISTS "Users read own role or Super Admin reads all" ON public.user_roles;
CREATE POLICY "Users read own role or Super Admin reads all" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Super Admin manages user roles" ON public.user_roles;
CREATE POLICY "Super Admin manages user roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

CREATE OR REPLACE FUNCTION public.guard_user_roles_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_super_count INTEGER := 0;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.role = 'super_admin' AND NEW.role IS DISTINCT FROM 'super_admin' THEN
      IF auth.uid() IS NOT NULL AND OLD.user_id = auth.uid() THEN
        RAISE EXCEPTION 'Cannot demote your own active Super Admin account.';
      END IF;
      SELECT COUNT(*) INTO v_super_count FROM public.user_roles WHERE role = 'super_admin';
      IF v_super_count <= 1 THEN
        RAISE EXCEPTION 'Cannot demote the last remaining Super Admin account.';
      END IF;
    END IF;
    NEW.email := LOWER(TRIM(COALESCE(NEW.email, OLD.email)));
    NEW.username := LOWER(TRIM(COALESCE(NEW.username, OLD.username)));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.role = 'super_admin' THEN
      IF auth.uid() IS NOT NULL AND OLD.user_id = auth.uid() THEN
        RAISE EXCEPTION 'Cannot delete your own active Super Admin account.';
      END IF;
      SELECT COUNT(*) INTO v_super_count FROM public.user_roles WHERE role = 'super_admin';
      IF v_super_count <= 1 THEN
        RAISE EXCEPTION 'Cannot remove the last remaining Super Admin account.';
      END IF;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_roles ON public.user_roles;
CREATE TRIGGER trg_guard_user_roles
  BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_roles_mutation();

-- vehicles policies
DROP POLICY IF EXISTS "Authenticated MT users read vehicles" ON public.vehicles;
CREATE POLICY "Authenticated MT users read vehicles" ON public.vehicles
  FOR SELECT TO authenticated
  USING (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Super Admin and Admin insert vehicles" ON public.vehicles;
CREATE POLICY "Super Admin and Admin insert vehicles" ON public.vehicles
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Super Admin and Admin update vehicles" ON public.vehicles;
CREATE POLICY "Super Admin and Admin update vehicles" ON public.vehicles
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Only Super Admin deletes vehicles" ON public.vehicles;
CREATE POLICY "Only Super Admin deletes vehicles" ON public.vehicles
  FOR DELETE TO authenticated
  USING (public.get_my_role() = 'super_admin');

CREATE OR REPLACE FUNCTION public.guard_vehicle_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_len INTEGER;
  v_new_len INTEGER;
  v_shift INTEGER;
  v_idx INTEGER;
BEGIN
  IF auth.uid() IS NOT NULL AND public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    NEW.id := OLD.id;
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;

    IF OLD.odometer IS NOT NULL AND NEW.odometer < OLD.odometer THEN
      RAISE EXCEPTION 'Permission denied: Only Super Admin can reduce vehicle odometer reading.';
    END IF;

    IF NEW.transfer_history IS DISTINCT FROM OLD.transfer_history THEN
      v_old_len := jsonb_array_length(COALESCE(OLD.transfer_history, '[]'::jsonb));
      IF NEW.transfer_history IS NULL OR jsonb_typeof(NEW.transfer_history) <> 'array' THEN
        NEW.transfer_history := OLD.transfer_history;
      ELSE
        v_new_len := jsonb_array_length(NEW.transfer_history);
        IF v_new_len <> LEAST(25, v_old_len + 1) THEN
          NEW.transfer_history := OLD.transfer_history;
        ELSE
          v_shift := LEAST(24, v_old_len);
          FOR v_idx IN 0..(v_shift - 1) LOOP
            IF (NEW.transfer_history->(v_idx + 1)) IS DISTINCT FROM (OLD.transfer_history->v_idx) THEN
              NEW.transfer_history := OLD.transfer_history;
              EXIT;
            END IF;
          END LOOP;
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_vehicles_update ON public.vehicles;
CREATE TRIGGER trg_guard_vehicles_update
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.guard_vehicle_sensitive_columns();

CREATE OR REPLACE FUNCTION public.guard_maintenance_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND public.get_my_role() IS DISTINCT FROM 'super_admin' THEN
    NEW.id := OLD.id;
    NEW.vehicle_id := OLD.vehicle_id;
    NEW.service_date := OLD.service_date;
    NEW.workshop := OLD.workshop;
    NEW.work_description := OLD.work_description;
    NEW.cost := OLD.cost;
    NEW.job_card_url := OLD.job_card_url;
    NEW.job_card_name := OLD.job_card_name;
    NEW.bill_url := OLD.bill_url;
    NEW.bill_name := OLD.bill_name;
    NEW.logged_by := OLD.logged_by;
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_maintenance_update ON public.maintenance_logs;
CREATE TRIGGER trg_guard_maintenance_update
  BEFORE UPDATE ON public.maintenance_logs
  FOR EACH ROW EXECUTE FUNCTION public.guard_maintenance_update();

CREATE OR REPLACE FUNCTION public.enforce_log_insert_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.logged_by := auth.uid();
  END IF;
  IF TG_TABLE_NAME = 'fuel_logs' THEN
    IF COALESCE(NEW.liters, 0) <= 0 OR NEW.new_odometer IS NULL OR NEW.prev_odometer IS NULL OR NEW.new_odometer <= NEW.prev_odometer THEN
      RAISE EXCEPTION 'Invalid fuel log metrics: positive liters and strictly increasing odometer required.';
    END IF;
    NEW.distance_km := NEW.new_odometer - NEW.prev_odometer;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fuel_logs_insert_integrity ON public.fuel_logs;
CREATE TRIGGER trg_fuel_logs_insert_integrity
  BEFORE INSERT ON public.fuel_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_log_insert_integrity();

DROP TRIGGER IF EXISTS trg_maintenance_logs_insert_integrity ON public.maintenance_logs;
CREATE TRIGGER trg_maintenance_logs_insert_integrity
  BEFORE INSERT ON public.maintenance_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_log_insert_integrity();

CREATE OR REPLACE FUNCTION public.enforce_audit_actor()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_officer TEXT;
  v_role TEXT;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.user_id := auth.uid();
    SELECT officer_name, role INTO v_officer, v_role
    FROM public.user_roles
    WHERE user_id = auth.uid()
    LIMIT 1;
    IF v_officer IS NOT NULL THEN
      NEW.actor := v_officer || ' (' || CASE WHEN v_role = 'super_admin' THEN 'SUPER ADMIN' ELSE 'ADMIN' END || ')';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_audit_actor ON public.audit_logs;
CREATE TRIGGER trg_enforce_audit_actor
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_audit_actor();

-- maintenance_logs policies
DROP POLICY IF EXISTS "Authenticated MT users read maintenance" ON public.maintenance_logs;
CREATE POLICY "Authenticated MT users read maintenance" ON public.maintenance_logs
  FOR SELECT TO authenticated
  USING (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Super Admin and Admin insert maintenance" ON public.maintenance_logs;
CREATE POLICY "Super Admin and Admin insert maintenance" ON public.maintenance_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Super Admin and Admin update maintenance" ON public.maintenance_logs;
CREATE POLICY "Super Admin and Admin update maintenance" ON public.maintenance_logs
  FOR UPDATE TO authenticated
  USING (public.get_my_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Only Super Admin deletes maintenance" ON public.maintenance_logs;
CREATE POLICY "Only Super Admin deletes maintenance" ON public.maintenance_logs
  FOR DELETE TO authenticated
  USING (public.get_my_role() = 'super_admin');

-- fuel_logs policies
DROP POLICY IF EXISTS "Authenticated MT users read fuel" ON public.fuel_logs;
CREATE POLICY "Authenticated MT users read fuel" ON public.fuel_logs
  FOR SELECT TO authenticated
  USING (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Super Admin and Admin insert fuel" ON public.fuel_logs;
CREATE POLICY "Super Admin and Admin insert fuel" ON public.fuel_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Only Super Admin updates fuel" ON public.fuel_logs;
CREATE POLICY "Only Super Admin updates fuel" ON public.fuel_logs
  FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Only Super Admin deletes fuel" ON public.fuel_logs;
CREATE POLICY "Only Super Admin deletes fuel" ON public.fuel_logs
  FOR DELETE TO authenticated
  USING (public.get_my_role() = 'super_admin');

-- compliance_alerts policies
DROP POLICY IF EXISTS "Authenticated MT users read compliance" ON public.compliance_alerts;
CREATE POLICY "Authenticated MT users read compliance" ON public.compliance_alerts
  FOR SELECT TO authenticated
  USING (public.get_my_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "Super Admin and Admin update compliance" ON public.compliance_alerts;
CREATE POLICY "Super Admin and Admin update compliance" ON public.compliance_alerts
  FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

-- audit_logs policies
DROP POLICY IF EXISTS "Only Super Admin reads audit logs" ON public.audit_logs;
CREATE POLICY "Only Super Admin reads audit logs" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Authenticated MT users insert audit logs" ON public.audit_logs;
CREATE POLICY "Authenticated MT users insert audit logs" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.get_my_role() IN ('super_admin', 'admin')
    AND user_id = auth.uid()
  );

-- ============================================================================
-- 4. SUPABASE STORAGE BUCKETS & POLICIES (vehicle-photos & repair-bills)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('vehicle-photos', 'vehicle-photos', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('repair-bills', 'repair-bills', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO UPDATE
  SET public = FALSE,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read vehicle-photos and repair-bills" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated MT read vehicle-photos and repair-bills" ON storage.objects;
CREATE POLICY "Authenticated MT read vehicle-photos and repair-bills" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('vehicle-photos', 'repair-bills')
    AND public.get_my_role() IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "Authenticated MT upload vehicle-photos and repair-bills" ON storage.objects;
CREATE POLICY "Authenticated MT upload vehicle-photos and repair-bills" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('vehicle-photos', 'repair-bills')
    AND public.get_my_role() IN ('super_admin', 'admin')
  );

DROP POLICY IF EXISTS "Authenticated MT update vehicle-photos and repair-bills" ON storage.objects;
CREATE POLICY "Authenticated MT update vehicle-photos and repair-bills" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    (bucket_id = 'vehicle-photos' AND public.get_my_role() IN ('super_admin', 'admin'))
    OR (bucket_id = 'repair-bills' AND public.get_my_role() = 'super_admin')
  );

DROP POLICY IF EXISTS "Super Admin and Admin delete storage objects" ON storage.objects;
CREATE POLICY "Super Admin and Admin delete storage objects" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    (bucket_id = 'vehicle-photos' AND public.get_my_role() IN ('super_admin', 'admin'))
    OR (bucket_id = 'repair-bills' AND public.get_my_role() = 'super_admin')
  );

-- ============================================================================
-- 5. SEED 222 AYODHYA POLICE VEHICLES + MULTI-YEAR LOGS (IDEMPOTENT)
-- ============================================================================

DO $$
DECLARE
  blueprint RECORD;
  i INTEGER;
  s_idx INTEGER := 0;
  v_id TEXT;
  v_reg TEXT;
  v_call TEXT;
  v_make TEXT;
  v_model TEXT;
  v_fuel TEXT;
  v_unit TEXT;
  v_driver TEXT;
  v_pno TEXT;
  v_mob TEXT;
  v_status TEXT;
  v_year INTEGER;
  v_odo INTEGER;
  v_orig_m NUMERIC(5,2);
  v_curr_m NUMERIC(5,2);
  v_svc DATE;
  v_rc DATE;
  v_fit DATE;
  v_puc DATE;
  yr INTEGER;
  c_cost NUMERIC(12,2);
  drivers TEXT[] := ARRAY[
    'HC Rajendra Singh', 'Const. Amit Tiwari', 'HC Pradeep Kumar Yadav', 'Const. Vineet Verma',
    'HC Dinesh Pandey', 'Const. Saurabh Mishra', 'HC Manoj Chauhan', 'Const. Deepak Nishad',
    'HC Rajesh Maurya', 'Const. Ashish Shukla', 'HC Santosh Dubey', 'Const. Rohit Yadav'
  ];
  civil_units TEXT[] := ARRAY[
    'PS Kotwali Nagar', 'PS Ram Janmabhoomi', 'PS Ayodhya Cantt', 'PS Kotwali Ayodhya',
    'PS Bikapur', 'PS Rudauli', 'PS Milkipur', 'PS Sohawal',
    'Chowki Naya Ghat', 'Chowki Hanumangarhi', 'SSP Ayodhya Escort', 'Police Lines MT Reserve'
  ];
  traffic_units TEXT[] := ARRAY[
    'Traffic Lines Ayodhya', 'Chowki Naya Ghat Traffic', 'Chowki Tedhi Bazar Post',
    'NH-27 Highway Interceptor', 'Devkali Bypass Post', 'Sahadatganj Traffic Zone'
  ];
  prv_units TEXT[] := ARRAY[
    'PRV Zone 1 - Ayodhya Dham', 'PRV Zone 2 - Cantt & Civil Lines', 'PRV Zone 3 - Bikapur Corridor',
    'PRV Zone 4 - Rudauli NH-27', 'PRV Zone 5 - Milkipur Sector', 'PRV Zone 6 - Sohawal & Darshan Nagar'
  ];
BEGIN
  IF (SELECT COUNT(*) FROM public.vehicles) > 0 THEN
    RETURN;
  END IF;

  FOR blueprint IN
    SELECT * FROM (VALUES
      ('Civil Police', 'Heavy', 16),
      ('Civil Police', 'Medium', 38),
      ('Civil Police', 'Light (Small)', 14),
      ('Civil Police', 'Two-Wheeler (Motorcycle)', 42),
      ('Traffic Police', 'Heavy', 4),
      ('Traffic Police', 'Medium', 10),
      ('Traffic Police', 'Light (Small)', 6),
      ('Traffic Police', 'Two-Wheeler (Motorcycle)', 16),
      ('UP 112 (PRV)', 'Heavy', 2),
      ('UP 112 (PRV)', 'Medium', 44),
      ('UP 112 (PRV)', 'Light (Small)', 4),
      ('UP 112 (PRV)', 'Two-Wheeler (Motorcycle)', 26)
    ) AS b(dept, vtype, cnt)
  LOOP
    FOR i IN 1..blueprint.cnt LOOP
      s_idx := s_idx + 1;
      v_id := 'VEH-' || LPAD(s_idx::TEXT, 3, '0');

      IF blueprint.dept = 'UP 112 (PRV)' THEN
        v_reg := (CASE WHEN s_idx % 3 = 0 THEN 'UP-32-BG-' ELSE 'UP-42-AG-' END) || LPAD((1100 + s_idx * 7)::TEXT, 4, '0');
        v_call := 'PRV-' || LPAD((900 + s_idx)::TEXT, 4, '0');
        v_unit := prv_units[1 + ((i + s_idx) % array_length(prv_units, 1))];
      ELSIF blueprint.dept = 'Traffic Police' THEN
        v_reg := 'UP-42-TG-' || LPAD((300 + s_idx * 3)::TEXT, 4, '0');
        v_call := 'TRF-' || LPAD((40 + s_idx)::TEXT, 3, '0');
        v_unit := traffic_units[1 + ((i + s_idx) % array_length(traffic_units, 1))];
      ELSE
        v_reg := (CASE WHEN s_idx % 4 = 0 THEN 'UP-42-AG-' ELSE 'UP-42-G-' END) || LPAD((100 + s_idx * 9)::TEXT, 4, '0');
        v_call := 'AYD-MT-' || LPAD(s_idx::TEXT, 3, '0');
        v_unit := civil_units[1 + ((i + s_idx) % array_length(civil_units, 1))];
      END IF;

      IF blueprint.vtype = 'Heavy' THEN
        v_make := CASE WHEN s_idx % 2 = 0 THEN 'Tata' ELSE 'Ashok Leyland' END;
        v_model := CASE WHEN blueprint.dept = 'Traffic Police' THEN 'Hydraulic Recovery Crane' WHEN blueprint.dept = 'UP 112 (PRV)' THEN 'Mobile Command Van' ELSE 'LPO Troop Carrier' END;
        v_fuel := 'Diesel';
        v_orig_m := 5.2;
      ELSIF blueprint.vtype = 'Medium' THEN
        v_make := CASE WHEN s_idx % 3 = 0 THEN 'Toyota' ELSE 'Mahindra' END;
        v_model := CASE WHEN blueprint.dept = 'UP 112 (PRV)' THEN 'Scorpio UP-112 PRV' WHEN s_idx % 2 = 0 THEN 'Bolero B6 Patrol' ELSE 'Scorpio-N Escort SUV' END;
        v_fuel := 'Diesel';
        v_orig_m := 13.5;
      ELSIF blueprint.vtype = 'Light (Small)' THEN
        v_make := 'Maruti Suzuki';
        v_model := CASE WHEN s_idx % 2 = 0 THEN 'Swift Dzire Staff Car' ELSE 'Eeco Utility Van' END;
        v_fuel := 'Petrol';
        v_orig_m := 18.2;
      ELSE
        v_make := CASE WHEN s_idx % 2 = 0 THEN 'TVS' ELSE 'Bajaj' END;
        v_model := CASE WHEN blueprint.dept = 'UP 112 (PRV)' THEN 'Apache RTR 160 PRV-2W' ELSE 'Pulsar 150 Beat Patrol' END;
        v_fuel := 'Petrol';
        v_orig_m := 48.0;
      END IF;

      v_status := CASE WHEN s_idx % 9 = 0 THEN 'Under Maintenance' WHEN s_idx % 16 = 0 THEN 'Reserve' ELSE 'Active' END;
      v_year := 2018 + ((s_idx * 3) % 8);
      v_odo := 24000 + ((s_idx * 1789) % 85000);
      v_curr_m := ROUND((v_orig_m * (CASE WHEN s_idx % 12 = 0 THEN 0.72 ELSE 0.91 END))::numeric, 1);
      v_driver := drivers[1 + (s_idx % array_length(drivers, 1))];
      v_pno := '1' || LPAD((100000 + ((s_idx * 7919) % 880000))::TEXT, 6, '0');
      v_mob := '+91 94544 ' || LPAD((10000 + ((s_idx * 3571) % 89999))::TEXT, 5, '0');

      v_rc := (NOW() AT TIME ZONE 'Asia/Kolkata')::date + (420 + (s_idx * 19) % 700);
      v_fit := (NOW() AT TIME ZONE 'Asia/Kolkata')::date + (CASE WHEN s_idx % 23 = 0 AND s_idx % 2 = 0 THEN 11 ELSE 140 + (s_idx % 200) END);
      v_puc := (NOW() AT TIME ZONE 'Asia/Kolkata')::date + (CASE WHEN s_idx % 29 = 0 AND s_idx % 3 = 1 THEN 5 WHEN s_idx % 19 = 0 AND s_idx % 2 = 0 THEN 20 ELSE 85 + (s_idx % 120) END);
      v_svc := (NOW() AT TIME ZONE 'Asia/Kolkata')::date + (CASE WHEN s_idx % 37 = 0 THEN -4 WHEN s_idx % 29 = 0 AND s_idx % 3 = 0 THEN 3 WHEN s_idx % 23 = 0 AND s_idx % 2 = 1 THEN 12 ELSE 60 + (s_idx % 90) END);

      INSERT INTO public.vehicles (
        id, reg_no, call_sign, department, vehicle_type, make, model, full_name,
        manufacturing_year, fuel_type, allocation_unit, driver_name, driver_pno, driver_mobile,
        status, odometer, original_mileage, current_mileage, mileage_threshold_pct,
        chassis_no, service_expiry, rc_expiry, fitness_expiry, puc_expiry
      ) VALUES (
        v_id, v_reg, v_call, blueprint.dept, blueprint.vtype, v_make, v_model, v_make || ' ' || v_model,
        v_year, v_fuel, v_unit, v_driver, v_pno, v_mob,
        v_status, v_odo, v_orig_m, v_curr_m, 20.0,
        'MA1AYD' || v_year || LPAD((s_idx * 13)::TEXT, 6, '0'),
        v_svc, v_rc, v_fit, v_puc
      )
      ON CONFLICT (reg_no) DO NOTHING;

      -- Seed 3 years of historical maintenance logs per vehicle
      FOR yr IN 0..2 LOOP
        c_cost := CASE WHEN blueprint.vtype = 'Heavy' THEN 12500 WHEN blueprint.vtype = 'Medium' THEN 6800 WHEN blueprint.vtype = 'Light (Small)' THEN 4500 ELSE 1600 END + ((s_idx * 197 + yr * 950) % 4500);
        INSERT INTO public.maintenance_logs (id, vehicle_id, service_date, workshop, work_description, cost, state)
        VALUES (
          'JC-' || (2100 + s_idx * 4 - yr),
          v_id,
          (NOW() AT TIME ZONE 'Asia/Kolkata')::date - (yr * 365 + (s_idx % 40) + 5),
          CASE WHEN (s_idx + yr) % 2 = 0 THEN 'Police Lines MT Workshop, Ayodhya' ELSE 'Authorized OEM Service Center, Faizabad Rd' END,
          'Periodic preventive service, brake & suspension inspection',
          c_cost,
          CASE WHEN yr = 0 AND v_status = 'Under Maintenance' THEN 'In Progress' ELSE 'Completed' END
        )
        ON CONFLICT (id) DO NOTHING;
      END LOOP;

      -- Seed 1 recent fuel logbook entry per vehicle
      INSERT INTO public.fuel_logs (
        id, vehicle_id, issue_date, slip_no, liters_issued, prev_odometer, new_odometer,
        distance_km, actual_efficiency, expected_liters, variance_liters, variance_pct,
        reconciliation_status, reason, notes
      ) VALUES (
        'FL-' || (3000 + s_idx),
        v_id,
        (NOW() AT TIME ZONE 'Asia/Kolkata')::date - (2 + (s_idx % 5)),
        'SLIP-' || (4200 + s_idx),
        35.0,
        GREATEST(0, v_odo - (CASE WHEN s_idx % 18 = 0 THEN 210 ELSE 420 END)),
        v_odo,
        CASE WHEN s_idx % 18 = 0 THEN 210 ELSE 420 END,
        ROUND(((CASE WHEN s_idx % 18 = 0 THEN 210 ELSE 420 END) / 35.0)::numeric, 2),
        ROUND(((CASE WHEN s_idx % 18 = 0 THEN 210 ELSE 420 END) / GREATEST(0.5, v_curr_m))::numeric, 1),
        CASE WHEN s_idx % 18 = 0 THEN 16.5 ELSE 1.2 END,
        CASE WHEN s_idx % 18 = 0 THEN 42.0 ELSE 3.5 END,
        CASE WHEN s_idx % 18 = 0 THEN 'Discrepancy' ELSE 'Verified' END,
        CASE WHEN s_idx % 18 = 0 THEN 'Excess fuel issued vs logged patrol km - flagged for MTO verification' ELSE 'Fuel issued aligns with distance traveled.' END,
        'Police Lines Fuel Issue'
      )
      ON CONFLICT (id) DO NOTHING;
    END LOOP;
  END LOOP;
END $$;
