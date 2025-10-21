-- =====================================================
-- 1. BANKING SOURCES
-- =====================================================
DROP TABLE IF EXISTS public.banking_sources CASCADE;
CREATE TABLE public.banking_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT
);

INSERT INTO public.banking_sources (id, name, description)
VALUES
('RBK', 'Retail Banking', 'Where customer accounts are stored'),
('GTD', 'Transaction Banking', 'Corporate and institutional payments'),
('REM', 'Remittance', 'Money transfer for domestic and international remittances'),
('LNS', 'Loan Systems', 'Where customer loan info and disbursement details are stored'),
('VSB', 'Visa Systems', 'Where credit card transactions are stored'),
('BWC', 'BankWide CIF', 'Where customer information is stored'),
('SKN', 'Settlement System', 'Handles interbank clearing and settlements'),
('FIS', 'Information Services', 'Financial data services');


-- =====================================================
-- 2. COUNTRIES
-- =====================================================
DROP TABLE IF EXISTS public.countries CASCADE;
CREATE TABLE public.countries (
  code CHAR(2) PRIMARY KEY,
  name TEXT NOT NULL,
  risk_tier TEXT DEFAULT 'Low',
  is_sanctioned BOOLEAN DEFAULT FALSE
);

INSERT INTO public.countries (code, name)
VALUES
('AF', 'Afghanistan'),
('AL', 'Albania'),
('CN', 'China'),
('SG', 'Singapore'),
('TH', 'Thailand'),
('VN', 'Vietnam'),
('MM', 'Myanmar'),
('IR', 'Iran'),
('KP', 'North Korea'),
('US', 'United States of America'),
('GB', 'United Kingdom of Great Britain and Northern Ireland'),
('MY', 'Malaysia'),
('ID', 'Indonesia');

UPDATE public.countries
SET risk_tier = 'High', is_sanctioned = TRUE
WHERE code IN ('IR', 'KP', 'MM');

UPDATE public.countries
SET risk_tier = 'Medium'
WHERE code IN ('CN', 'ID', 'MY', 'TH', 'VN');


-- =====================================================
-- 3. CURRENCY
-- =====================================================
DROP TABLE IF EXISTS public.currency CASCADE;
CREATE TABLE public.currency (
  code CHAR(3) PRIMARY KEY,
  name TEXT,
  country_code CHAR(2) REFERENCES public.countries(code),
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO public.currency (code, name, country_code)
VALUES
('SGD', 'Singapore Dollar', 'SG'),
('THB', 'Thai Baht', 'TH'),
('CNY', 'Chinese Yuan', 'CN'),
('MYR', 'Malaysian Ringgit', 'MY'),
('IDR', 'Indonesian Rupiah', 'ID'),
('USD', 'United States Dollar', 'US');


-- =====================================================
-- 4. TENANTS
-- =====================================================
DROP TABLE IF EXISTS public.tenants CASCADE;
CREATE TABLE public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_code TEXT UNIQUE,
  name TEXT NOT NULL,
  currency_code CHAR(3) REFERENCES public.currency(code),
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO public.tenants (tenant_code, name, currency_code)
VALUES
('SG', 'Singapore', 'SGD'),
('CN', 'China', 'CNY'),
('TH', 'Thailand', 'THB'),
('MY', 'Malaysia', 'MYR'),
('ID', 'Indonesia', 'IDR');


-- =====================================================
-- 5. RULES
-- =====================================================
DROP TABLE IF EXISTS public.rules CASCADE;
CREATE TABLE public.rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_code VARCHAR(25) UNIQUE NOT NULL,
  rule_name TEXT,
  description TEXT,
  transaction_type TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO public.rules (rule_code, rule_name, description, transaction_type)
VALUES
('AML-TRX-ALL-ALL-A-A01-FTR', 'High-Value Transaction',
 'Transaction Amount is greater than $100K', 'TRANSFER'),
('AML-TRX-ALL-ALL-B-B02-FTR', 'Transaction to Sanctioned Country',
 'Transaction made to any sanctioned country', 'TRANSFER'),
('AML-ATM-ALL-ALL-C-C03-FTR', 'ATM 3-Day Withdrawal Pattern',
 '3 ATM withdrawals made in 3 consecutive days with transaction amount more than $5K', 'ATM'),
('AML-TRX-ALL-ALL-D-D04-FTR', 'Frequent Low-Value Transfers',
 'Money sent 10 times to the same country where amount is less than $100', 'TRANSFER'),
('AML-ATM-TH--ALL-E-E05-FTR', 'Rapid ATM Withdrawals Near Midnight',
 '≥3 ATM withdrawals within 1 hour between 11pm–1am', 'ATM');


-- =====================================================
-- 6. RULE ↔ TENANTS MAPPING
-- =====================================================
DROP TABLE IF EXISTS public.rulestenants CASCADE;
CREATE TABLE public.rulestenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id UUID REFERENCES public.rules(id),
  tenant_id UUID REFERENCES public.tenants(id),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Map global rules to all tenants
INSERT INTO public.rulestenants (rule_id, tenant_id, created_at)
SELECT r.id, t.id, NOW()
FROM public.rules r
JOIN public.tenants t ON r.rule_code IN (
  'AML-TRX-ALL-ALL-A-A01-FTR',
  'AML-TRX-ALL-ALL-B-B02-FTR',
  'AML-ATM-ALL-ALL-C-C03-FTR',
  'AML-TRX-ALL-ALL-D-D04-FTR'
);

-- Map rule 5 to Thailand only
INSERT INTO public.rulestenants (rule_id, tenant_id, created_at)
SELECT r.id, t.id, NOW()
FROM public.rules r
JOIN public.tenants t ON t.tenant_code = 'TH'
WHERE r.rule_code = 'AML-ATM-TH--ALL-E-E05-FTR';


-- =====================================================
-- 7. THRESHOLDS
-- =====================================================
DROP TABLE IF EXISTS public.thresholds CASCADE;
CREATE TABLE public.thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id UUID UNIQUE REFERENCES public.rules(id) ON DELETE CASCADE,
  amount_gt NUMERIC,
  amount_lt NUMERIC,
  count INTEGER,
  min_withdrawals INTEGER,
  period_days INTEGER,
  period_hours INTEGER,
  is_sanctioned BOOLEAN,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO public.thresholds (rule_id, amount_gt, is_sanctioned, min_withdrawals, period_days, count, amount_lt, period_hours)
SELECT
  r.id,
  CASE 
    WHEN r.rule_code = 'AML-TRX-ALL-ALL-A-A01-FTR' THEN 100000
    WHEN r.rule_code = 'AML-ATM-ALL-ALL-C-C03-FTR' THEN 5000
    WHEN r.rule_code = 'AML-ATM-TH--ALL-E-E05-FTR' THEN 0
    ELSE NULL 
  END AS amount_gt,
  CASE WHEN r.rule_code = 'AML-TRX-ALL-ALL-B-B02-FTR' THEN TRUE ELSE NULL END AS is_sanctioned,
  CASE WHEN r.rule_code = 'AML-ATM-ALL-ALL-C-C03-FTR' THEN 3 ELSE NULL END AS min_withdrawals,
  CASE WHEN r.rule_code = 'AML-ATM-ALL-ALL-C-C03-FTR' THEN 3 ELSE NULL END AS period_days,
  CASE 
    WHEN r.rule_code = 'AML-TRX-ALL-ALL-D-D04-FTR' THEN 10
    WHEN r.rule_code = 'AML-ATM-TH--ALL-E-E05-FTR' THEN 3
    ELSE NULL 
  END AS count,
  CASE WHEN r.rule_code = 'AML-TRX-ALL-ALL-D-D04-FTR' THEN 100 ELSE NULL END AS amount_lt,
  CASE WHEN r.rule_code = 'AML-ATM-TH--ALL-E-E05-FTR' THEN 1 ELSE NULL END AS period_hours
FROM public.rules r;
