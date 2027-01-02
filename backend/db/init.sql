-- BasFive PostgreSQL Schema, Indexes, Analytics View & Seed Data
-- Designed for concurrency safety, idempotency, fast queue lookups, and RAG context.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users (Customers & Vendors)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('CUSTOMER', 'VENDOR', 'ADMIN')),
    wallet_balance NUMERIC(10, 2) NOT NULL DEFAULT 500.00 CHECK (wallet_balance >= 0),
    is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
    phone VARCHAR(20),
    avatar_url TEXT,
    avatar_verified BOOLEAN NOT NULL DEFAULT FALSE,
    email_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    refresh_token_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Shops (Clinics, Salons, Canteens, etc.) + RAG Context Column
CREATE TABLE IF NOT EXISTS shops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(80) NOT NULL,
    avg_service_mins INT NOT NULL DEFAULT 10 CHECK (avg_service_mins > 0),
    deposit_amount NUMERIC(10, 2) NOT NULL DEFAULT 20.00 CHECK (deposit_amount >= 0),
    services_and_policy TEXT NOT NULL,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    verification_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
    verified_at TIMESTAMPTZ,
    verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
    rejection_reason TEXT,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    paused_until TIMESTAMPTZ,
    pause_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Virtual Queue Tokens
CREATE TABLE IF NOT EXISTS tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_number INT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'WAITING'
        CHECK (status IN ('WAITING', 'CALLED', 'COMPLETED', 'SKIPPED', 'CANCELLED')),
    called_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    grace_extended BOOLEAN NOT NULL DEFAULT FALSE,
    grace_until TIMESTAMPTZ,
    counter_label VARCHAR(40),
    scheduled_slot VARCHAR(40),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Selected menu items / prep list attached to a token
CREATE TABLE IF NOT EXISTS token_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_id UUID NOT NULL REFERENCES tokens(id) ON DELETE CASCADE,
    name VARCHAR(140) NOT NULL,
    price NUMERIC(10, 2),
    mins INT,
    qty INT NOT NULL DEFAULT 1 CHECK (qty > 0)
);

-- 5. Double-Entry Style Ledger Transactions with Idempotency Key
CREATE TABLE IF NOT EXISTS ledger_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_id UUID REFERENCES tokens(id) ON DELETE SET NULL,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    type VARCHAR(30) NOT NULL CHECK (type IN ('DEPOSIT_HOLD', 'REFUND', 'NO_SHOW_PENALTY', 'TOP_UP', 'CANCEL_REFUND')),
    idempotency_key VARCHAR(160) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Shop Ratings & Reviews (one review per completed visit)
CREATE TABLE IF NOT EXISTS reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_id UUID UNIQUE REFERENCES tokens(id) ON DELETE SET NULL,
    rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment VARCHAR(280),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_shop_created
    ON reviews (shop_id, created_at DESC);

-- 7. Admin Audit Log (immutable record of approvals, rejections & suspensions)
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action VARCHAR(60) NOT NULL,
    target_type VARCHAR(30) NOT NULL,
    target_id VARCHAR(120) NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- INDEXES (Key Interview Talking Points: Composite B-Tree, Partial Unique, GIN)
-- =========================================================================

-- Composite B-Tree index for instant FIFO queue lookups per shop
CREATE INDEX IF NOT EXISTS idx_tokens_shop_status_created
    ON tokens (shop_id, status, created_at ASC);

-- Partial Unique Index: prevents a customer from holding 2 active tokens in the SAME shop at DB level
CREATE UNIQUE INDEX IF NOT EXISTS idx_tokens_one_active_per_user_shop
    ON tokens (shop_id, user_id)
    WHERE status IN ('WAITING', 'CALLED');

-- GIN Full-Text Search Index for fast shop search across name, category, and services
CREATE INDEX IF NOT EXISTS idx_shops_fts
    ON shops
    USING GIN (to_tsvector('english', name || ' ' || category || ' ' || services_and_policy));

-- =========================================================================
-- ANALYTICS VIEW (SQL Date/Time Functions: DATE_TRUNC & EXTRACT EPOCH)
-- =========================================================================
CREATE OR REPLACE VIEW shop_hourly_wait_analytics AS
SELECT
    shop_id,
    DATE_TRUNC('hour', created_at) AS hour_bucket,
    COUNT(*) FILTER (WHERE status = 'COMPLETED') AS total_served,
    ROUND(
        AVG(EXTRACT(EPOCH FROM (COALESCE(completed_at, called_at) - created_at)) / 60.0)
        FILTER (WHERE status = 'COMPLETED' AND COALESCE(completed_at, called_at) IS NOT NULL),
        1
    ) AS avg_wait_minutes
FROM tokens
GROUP BY shop_id, DATE_TRUNC('hour', created_at)
ORDER BY hour_bucket DESC;

-- =========================================================================
-- SEED DATA (Password for all demo accounts: demo1234)
-- bcryptjs hash of "demo1234" generated with cost 10
-- =========================================================================
INSERT INTO users (id, name, email, password_hash, role, wallet_balance)
VALUES
    ('11111111-1111-1111-1111-111111111111', 'Demo Customer', 'customer@basfive.app',
     '$2a$10$k.AaYI8lMQUoJamaNKZNcuxnPTxE7RG7Qwbt2thQNYnRtVwCyVVGC', 'CUSTOMER', 500.00),
    ('22222222-2222-2222-2222-222222222222', 'Demo Vendor', 'vendor@basfive.app',
     '$2a$10$k.AaYI8lMQUoJamaNKZNcuxnPTxE7RG7Qwbt2thQNYnRtVwCyVVGC', 'VENDOR', 0.00),
    ('33333333-3333-3333-3333-333333333333', 'Aarav Sharma', 'aarav@basfive.app',
     '$2a$10$k.AaYI8lMQUoJamaNKZNcuxnPTxE7RG7Qwbt2thQNYnRtVwCyVVGC', 'CUSTOMER', 300.00),
    ('44444444-4444-4444-4444-444444444444', 'Priya Verma', 'priya@basfive.app',
     '$2a$10$k.AaYI8lMQUoJamaNKZNcuxnPTxE7RG7Qwbt2thQNYnRtVwCyVVGC', 'CUSTOMER', 300.00)
ON CONFLICT (email) DO NOTHING;

INSERT INTO shops (id, owner_id, name, category, avg_service_mins, deposit_amount, services_and_policy, is_open, lat, lng)
VALUES
    (
        'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '22222222-2222-2222-2222-222222222222',
        'Fade & Blade Barber Studio',
        'Salon',
        12,
        20.00,
        'Services: Haircut Rs 150 (15 mins), Beard Styling Rs 100 (10 mins), Haircut + Beard Combo Rs 220 (25 mins), Skin Fade Rs 190 (20 mins), Head Massage Rs 120 (12 mins), Clean Shave Rs 80 (10 mins), Charcoal Facial Rs 350 (25 mins), Hair Wash & Blowdry Rs 90 (10 mins), Hair Spa Rs 450 (30 mins), Global Hair Color Rs 600 (35 mins), Dandruff Treatment Rs 280 (20 mins), Kids Haircut Rs 120 (15 mins). Timings: 10 AM to 9 PM daily. Policy: Rs 20 refundable token deposit is refunded immediately upon check-in. Once your token is CALLED, you have a strict 5-minute grace window to arrive. No-shows after 5 minutes are automatically skipped and the Rs 20 deposit is forfeited.',
        TRUE,
        28.6139,
        77.2090
    ),
    (
        'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        '22222222-2222-2222-2222-222222222222',
        'CityCare Dental & Clinic',
        'Clinic',
        10,
        20.00,
        'Services: General Consultation Rs 300 (10 mins), Dental Checkup & Scaling Rs 500 (25 mins), Prescription Renewal Rs 150 (5 mins), Teeth Whitening Rs 1200 (40 mins), Cavity Filling Rs 700 (25 mins), Blood Pressure & Sugar Check Rs 100 (5 mins), Pediatric Checkup Rs 350 (15 mins), Ear & Throat Exam Rs 250 (10 mins), X-Ray Review Rs 200 (10 mins), Dressing & First Aid Rs 180 (10 mins), Vaccination Slot Rs 400 (10 mins), Health Certificate Rs 250 (10 mins). Timings: 9 AM to 1 PM and 4 PM to 8 PM (Closed Sundays). Policy: Bring previous prescriptions. Rs 20 token deposit is refunded at the reception desk upon check-in. 5-minute grace period after token is called before auto-skip.',
        TRUE,
        28.6175,
        77.2082
    ),
    (
        'cccccccc-cccc-cccc-cccc-cccccccccccc',
        '22222222-2222-2222-2222-222222222222',
        'Hostel Block C Canteen',
        'Canteen',
        5,
        20.00,
        'Services: Masala Chai Rs 15 (2 mins), Bun Maska Rs 25 (3 mins), Paneer Roll Rs 70 (6 mins), Maggi Classic Rs 45 (5 mins), Cheese Maggi Rs 65 (6 mins), Cold Coffee Rs 60 (3 mins), Mini Thali Rs 90 (5 mins), Egg Bhurji Pav Rs 60 (6 mins), Veg Grilled Sandwich Rs 55 (5 mins), Samosa Plate Rs 30 (2 mins), Chole Bhature Rs 80 (5 mins), Fresh Lime Soda Rs 30 (2 mins). Timings: 7 AM to 11:30 PM. Policy: Show your token screen at Counter 2 to collect food. Deposit is refunded instantly on pickup. Unclaimed orders after 5 minutes move to the back of the queue.',
        TRUE,
        28.6112,
        77.2131
    ),
    (
        'dddddddd-dddd-dddd-dddd-dddddddddddd',
        '22222222-2222-2222-2222-222222222222',
        'QuickFix Laptop & Phone Lab',
        'Repair',
        15,
        20.00,
        'Services: Screen Replacement (quote after check), Battery Swap Rs 800 (20 mins), Charging Port Repair Rs 450 (20 mins), OS & SSD Upgrade Rs 600 (30 mins), Keyboard Replacement Rs 900 (25 mins), Thermal Paste Cleaning Rs 400 (20 mins), Tempered Glass Install Rs 150 (5 mins), Data Backup & Transfer Rs 350 (25 mins), Speaker & Mic Fix Rs 380 (15 mins), RAM Upgrade Labor Rs 250 (15 mins), Water Damage Check Rs 300 (20 mins), Virus & Tune-up Rs 300 (20 mins). Timings: 11 AM to 8 PM. Policy: Free diagnostic check on valid token. Rs 20 deposit is refunded upon check-in at the desk. 5-minute grace timer applies after your token is called.',
        TRUE,
        28.6152,
        77.2115
    ),
    (
        'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        '22222222-2222-2222-2222-222222222222',
        'Scissors & Soul Lounge',
        'Salon',
        14,
        30.00,
        'Services: Precision Haircut Rs 250 (20 mins), Classic Shave Rs 120 (12 mins), Fade & Beard Sculpt Rs 320 (30 mins), Keratin Express Rs 800 (45 mins), De-Tan Cleanup Rs 400 (25 mins), Scalp Detox Rs 350 (20 mins), Grey Blending Rs 500 (30 mins), Eyebrow Threading Rs 60 (5 mins), Party Styling Rs 300 (20 mins), Aromatherapy Head Massage Rs 220 (18 mins). Timings: 10:30 AM to 9:30 PM. Policy: Rs 30 deposit is refunded on arrival. 5-minute grace timer starts once your token is called.',
        TRUE,
        28.6190,
        77.2140
    ),
    (
        'ffffffff-ffff-ffff-ffff-ffffffffffff',
        '22222222-2222-2222-2222-222222222222',
        'CarePlus Diagnostic & Physio',
        'Clinic',
        12,
        25.00,
        'Services: Complete Blood Count Rs 350 (10 mins), Thyroid Profile Rs 550 (10 mins), Vitamin D Test Rs 900 (10 mins), Physio Consultation Rs 400 (20 mins), Back Pain Session Rs 500 (25 mins), ECG Screening Rs 300 (10 mins), Lipid Profile Rs 650 (10 mins), Fasting Sugar Test Rs 100 (5 mins), Doctor Report Review Rs 200 (10 mins), Sports Taping Rs 250 (15 mins). Timings: 7 AM to 1 PM and 4 PM to 8 PM. Policy: Fasting recommended for lipid/sugar panels. Rs 25 refundable deposit on check-in.',
        TRUE,
        28.6105,
        77.2062
    ),
    (
        '10101010-1010-1010-1010-101010101010',
        '22222222-2222-2222-2222-222222222222',
        'Midnight Chai & Roll Co.',
        'Canteen',
        6,
        20.00,
        'Services: Kulhad Chai Rs 20 (2 mins), Adrak Chai Rs 20 (2 mins), Chicken Tikka Roll Rs 110 (7 mins), Double Egg Roll Rs 75 (6 mins), Peri Peri Fries Rs 80 (5 mins), Tandoori Momos Rs 90 (6 mins), Steamed Veg Momos Rs 60 (4 mins), Aloo Paratha + Curd Rs 70 (7 mins), Oreo Shake Rs 95 (4 mins), Classic Cold Coffee Rs 75 (3 mins), Bun Omelette Rs 55 (5 mins), Schezwan Noodles Rs 85 (6 mins). Timings: 12 PM to 3 AM daily. Policy: Pickup at Window 1 with your QR pass. Rs 20 refunded instantly on pickup.',
        TRUE,
        28.6168,
        77.2045
    ),
    (
        '20202020-2020-2020-2020-202020202020',
        '22222222-2222-2222-2222-222222222222',
        'ByteCraft Mobile & Mac Care',
        'Repair',
        18,
        50.00,
        'Services: iPhone Display Check Rs 200 (15 mins), MacBook Battery Health Check Rs 250 (15 mins), Logic Board Diagnostics Rs 500 (30 mins), USB-C Port Cleaning Rs 150 (10 mins), Back Glass Replacement (quote after check), Camera Lens Swap Rs 750 (25 mins), Speaker Deep Clean Rs 200 (15 mins), Thermal Repaste (Laptop) Rs 650 (35 mins), OS Reinstall & Recovery Rs 700 (40 mins), Matte Screen Guard Rs 250 (5 mins). Timings: 10:30 AM to 8:30 PM. Policy: Rs 50 deposit refunded at the service desk on check-in. 5-minute grace period applies.',
        TRUE,
        28.6122,
        77.2170
    )
ON CONFLICT (id) DO NOTHING;

-- Seed a few historical completed tokens so the Analytics table has data on first boot
INSERT INTO tokens (shop_id, user_id, token_number, status, called_at, completed_at, created_at)
VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 1, 'COMPLETED',
     NOW() - INTERVAL '2 hours 40 minutes', NOW() - INTERVAL '2 hours 32 minutes', NOW() - INTERVAL '2 hours 55 minutes'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '44444444-4444-4444-4444-444444444444', 2, 'COMPLETED',
     NOW() - INTERVAL '2 hours 20 minutes', NOW() - INTERVAL '2 hours 10 minutes', NOW() - INTERVAL '2 hours 38 minutes'),
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 3, 'COMPLETED',
     NOW() - INTERVAL '1 hour 10 minutes', NOW() - INTERVAL '1 hour 2 minutes', NOW() - INTERVAL '1 hour 25 minutes'),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '44444444-4444-4444-4444-444444444444', 1, 'COMPLETED',
     NOW() - INTERVAL '1 hour 30 minutes', NOW() - INTERVAL '1 hour 20 minutes', NOW() - INTERVAL '1 hour 45 minutes');
