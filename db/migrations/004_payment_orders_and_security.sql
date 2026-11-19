-- ============================================================
-- 004_payment_orders_and_security.sql
-- Production Payment State Machine, Idempotency & Security Gates
-- ============================================================

-- 1. PAYMENTS & ORDERS TABLE
CREATE TABLE IF NOT EXISTS public.payments (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    payment_id TEXT,
    story_id TEXT,
    template_slug TEXT NOT NULL DEFAULT 'aurora-noire',
    amount_paise INTEGER NOT NULL DEFAULT 900, -- Authoritative ₹9.00
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'CREATED', -- 'CREATED' | 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED' | 'REFUNDED'
    customer_name TEXT,
    customer_email TEXT,
    invoice_ref TEXT,
    signature TEXT,
    raw_response JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Unique & Indexing constraints for performance & strict idempotency
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_order_id ON public.payments(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_payment_id ON public.payments(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_story_id ON public.payments(story_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_created_at ON public.payments(created_at DESC);

-- 2. WEBHOOK IDEMPOTENCY TRACKING TABLE
CREATE TABLE IF NOT EXISTS public.processed_webhook_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    order_id TEXT,
    payment_id TEXT,
    processed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_processed_at ON public.processed_webhook_events(processed_at DESC);

-- 3. EXTEND STORIES TABLE FOR PAYMENT STATUS & AUDIT
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS order_id TEXT;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending';

-- 4. ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processed_webhook_events ENABLE ROW LEVEL SECURITY;

-- Deny all anonymous / public access to payment records
-- Service role (Netlify serverless functions) has full verified access
CREATE POLICY "Service role full access on payments" 
ON public.payments FOR ALL 
USING (auth.role() = 'service_role');

CREATE POLICY "Service role full access on webhook events" 
ON public.processed_webhook_events FOR ALL 
USING (auth.role() = 'service_role');
