-- VYNTRA Enterprise PostgreSQL Schema for Supabase
-- Run this in Supabase Dashboard -> SQL Editor

-- 1. Users table (replaces in-memory UserStore)
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'client' CHECK (role IN ('admin', 'client')),
  organization text NOT NULL DEFAULT 'Enterprise Client',
  title text NOT NULL DEFAULT 'Operations Lead',
  badge text NOT NULL DEFAULT 'Enterprise Member',
  avatar_initials text NOT NULL DEFAULT 'EN',
  password_hash text NOT NULL,
  joined_at date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (email);

-- 2. Enterprise Service Intake Requests
CREATE TABLE IF NOT EXISTS public.service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text NOT NULL,
  organization text,
  service_type text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Contact & Workshop Leads
CREATE TABLE IF NOT EXISTS public.contact_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text NOT NULL,
  company text,
  message text,
  source text DEFAULT 'contact_workshop_form',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Security Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  session_id text,
  event_type text NOT NULL,
  email text,
  ip text,
  user_agent text,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Allow anonymous/public form submissions to insert leads & service requests
CREATE POLICY "Allow public insert on service_requests"
  ON public.service_requests FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow public insert on contact_leads"
  ON public.contact_leads FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Note: users and audit_logs have no public policies;
-- only the backend service_role key can read/write them.
