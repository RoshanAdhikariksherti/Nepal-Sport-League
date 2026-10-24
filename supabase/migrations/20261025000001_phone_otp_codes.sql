-- Server-side OTP store for WhatsApp phone verification.
-- Written/read only by the send-whatsapp-otp and verify-whatsapp-otp edge
-- functions via the service-role key; RLS denies everything else.
create table if not exists public.phone_otp_codes (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists phone_otp_codes_phone_created_idx
  on public.phone_otp_codes (phone_e164, created_at desc);

alter table public.phone_otp_codes enable row level security;
-- No policies: only the service role (which bypasses RLS) can touch this table.
revoke all on table public.phone_otp_codes from public, anon, authenticated;

-- Invitation codes only need a delivery timestamp for the WhatsApp sender.
alter table public.invitation_codes
  add column if not exists delivered_at timestamptz;
