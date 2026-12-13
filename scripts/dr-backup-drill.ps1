<#
.SYNOPSIS
  NSL Isolated Backup, Migration & Disaster Recovery Restoration Drill
.DESCRIPTION
  Spins up an ephemeral, isolated PostgreSQL 18 cluster in $env:TEMP on port 54329,
  applies supabase/tests/00_stubs.sql and all supabase/migrations/*.sql,
  seeds synthetic test data, verifies Chat/Privacy/Settings RLS & RPCs,
  creates a custom-format pg_dump (-Fc) with SHA-256 checksum,
  restores into a fresh database (nsl_dr_restore) using pg_restore,
  and verifies restored schema, row counts, RLS, and RPC functionality.
  Never touches production or any pre-existing PostgreSQL cluster.
#>
[CmdletBinding()]
param(
  [string]$PgBin = "C:\Program Files\PostgreSQL\18\bin",
  [int]$Port = 54329
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$ClusterDir = Join-Path $env:TEMP "nsl_dr_cluster_$PID"
$BackupDir = Join-Path $env:TEMP "nsl_dr_backups_$PID"
$DumpFile = Join-Path $BackupDir "nsl_dr_source.dump"

$InitDb  = Join-Path $PgBin "initdb.exe"
$Postgres= Join-Path $PgBin "postgres.exe"
$PgCtl   = Join-Path $PgBin "pg_ctl.exe"
$PgReady = Join-Path $PgBin "pg_isready.exe"
$Psql    = Join-Path $PgBin "psql.exe"
$PgDump  = Join-Path $PgBin "pg_dump.exe"
$PgRest  = Join-Path $PgBin "pg_restore.exe"

foreach ($bin in @($InitDb, $Postgres, $PgCtl, $PgReady, $Psql, $PgDump, $PgRest)) {
  if (-not (Test-Path $bin)) {
    throw "Required PostgreSQL binary not found: $bin"
  }
}

New-Item -ItemType Directory -Force -Path $ClusterDir | Out-Null
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

$pgProc = $null
try {
  Write-Host "[1/6] Initializing isolated PostgreSQL cluster at $ClusterDir (port $Port)..."
  $initOut = Join-Path $BackupDir "initdb.out"
  $initErr = Join-Path $BackupDir "initdb.err"
  $initProc = Start-Process -FilePath $InitDb -ArgumentList @("-D", $ClusterDir, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C") -Wait -PassThru -NoNewWindow -RedirectStandardOutput $initOut -RedirectStandardError $initErr
  if ($initProc.ExitCode -ne 0) {
    $errText = if (Test-Path $initErr) { Get-Content $initErr -Raw } else { "" }
    throw "initdb failed with exit code $($initProc.ExitCode): $errText"
  }

  $pgOut = Join-Path $BackupDir "postgres.out"
  $pgErr = Join-Path $BackupDir "postgres.err"
  $pgProc = Start-Process -FilePath $Postgres -ArgumentList @("-D", $ClusterDir, "-p", "$Port", "-h", "127.0.0.1") -PassThru -WindowStyle Hidden -RedirectStandardOutput $pgOut -RedirectStandardError $pgErr
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    & $PgReady -h 127.0.0.1 -p $Port -q
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 300
  }
  if (-not $ready) {
    $errText = if (Test-Path $pgErr) { Get-Content $pgErr -Raw } else { "" }
    throw "postgres failed to become ready on port ${Port}: $errText"
  }

  Write-Host "[2/6] Creating nsl_dr_source and applying stubs + all migrations..."
  & $Psql -h 127.0.0.1 -p $Port -U postgres -d postgres -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE nsl_dr_source;"
  if ($LASTEXITCODE -ne 0) { throw "Failed to create nsl_dr_source" }

  & $Psql -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_source -v ON_ERROR_STOP=1 -q -c "CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;"
  if ($LASTEXITCODE -ne 0) { throw "Failed to enable pgcrypto" }

  $stubsFile = Join-Path $RepoRoot "supabase\tests\00_stubs.sql"
  & $Psql -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_source -v ON_ERROR_STOP=1 -q -f $stubsFile
  if ($LASTEXITCODE -ne 0) { throw "Failed applying 00_stubs.sql" }

  $migrations = Get-ChildItem (Join-Path $RepoRoot "supabase\migrations") -Filter "*.sql" | Sort-Object Name
  foreach ($m in $migrations) {
    & $Psql -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_source -v ON_ERROR_STOP=1 -q -f $m.FullName
    if ($LASTEXITCODE -ne 0) { throw "Migration failed: $($m.Name)" }
  }
  Write-Host "  Applied $($migrations.Count) migrations cleanly."

  Write-Host "[3/6] Seeding synthetic data & verifying Chat/Privacy/Settings RLS & RPCs..."
  $seedSql = @'
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', now(), '{"display_name":"Alice Rai"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', now(), '{"display_name":"Bob Thapa"}'::jsonb),
  ('33333333-3333-3333-3333-333333333333', 'eve@example.com', now(), '{"display_name":"Eve Gurung"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, display_name, email_verified, phone_verified, status)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'Alice Rai', true, true, 'active'),
  ('22222222-2222-2222-2222-222222222222', 'Bob Thapa', true, true, 'active'),
  ('33333333-3333-3333-3333-333333333333', 'Eve Gurung', true, true, 'active')
ON CONFLICT (id) DO NOTHING;

-- Verify set_user_settings upserts and persists notification preferences
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT public.set_user_settings('ne', true, true, true, true);

-- Start direct chat between Alice and Bob
SELECT public.start_direct_chat('22222222-2222-2222-2222-222222222222') AS conv_id \gset

-- Alice sends a message and edits it
INSERT INTO public.messages (conversation_id, sender_id, body)
VALUES (:'conv_id', '11111111-1111-1111-1111-111111111111', 'Hey Bob, match at 5pm?')
RETURNING id AS msg_id \gset

SELECT public.edit_message(:'msg_id'::bigint, 'Hey Bob, match at 6pm?') AS edited_row;

-- Verify get_conversation_members works for Alice
DO $$
DECLARE v_conv uuid; v_count int;
BEGIN
  SELECT id INTO v_conv FROM public.conversations WHERE kind = 'direct' LIMIT 1;
  SELECT count(*) INTO v_count FROM public.get_conversation_members(v_conv);
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 conversation members, got %', v_count;
  END IF;
END $$;

-- Verify Eve (non-member) cannot read conversation members or messages
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
DO $$
DECLARE v_conv uuid; v_msg_count int;
BEGIN
  SELECT id INTO v_conv FROM public.conversations WHERE kind = 'direct' LIMIT 1;
  SELECT count(*) INTO v_msg_count FROM public.messages WHERE conversation_id = v_conv;
  IF v_msg_count <> 0 THEN
    RAISE EXCEPTION 'Unauthorized user Eve read % messages!', v_msg_count;
  END IF;
END $$;

-- Verify Alice export_my_account_data includes messages_sent
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
DO $$
DECLARE v_export jsonb;
BEGIN
  v_export := public.export_my_account_data();
  IF jsonb_array_length(v_export->'messages_sent') < 1 THEN
    RAISE EXCEPTION 'export_my_account_data missing messages_sent';
  END IF;
END $$;

RESET ROLE;
COMMIT;
'@
  $seedFile = Join-Path $BackupDir "seed_and_verify.sql"
  Set-Content -Path $seedFile -Value $seedSql -Encoding UTF8
  & $Psql -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_source -v ON_ERROR_STOP=1 -q -f $seedFile
  if ($LASTEXITCODE -ne 0) { throw "Seed & verification failed" }
  Write-Host "  Synthetic seed & RLS/RPC verification passed."

  Write-Host "[4/6] Creating pg_dump custom-format archive & SHA-256 checksum..."
  $dumpStart = Get-Date
  & $PgDump -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_source -Fc -f $DumpFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }
  $dumpMs = [int]((Get-Date) - $dumpStart).TotalMilliseconds
  $dumpHash = (Get-FileHash -Path $DumpFile -Algorithm SHA256).Hash
  $dumpSize = (Get-Item $DumpFile).Length
  Write-Host "  Dump created: $dumpSize bytes in ${dumpMs}ms (SHA256: $dumpHash)"

  Write-Host "[5/6] Restoring backup into fresh nsl_dr_restore database..."
  $restoreStart = Get-Date
  & $Psql -h 127.0.0.1 -p $Port -U postgres -d postgres -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE nsl_dr_restore;"
  if ($LASTEXITCODE -ne 0) { throw "Failed to create nsl_dr_restore" }

  & $PgRest -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_restore --no-owner --no-acl $DumpFile
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed with exit code $LASTEXITCODE" }
  $restoreMs = [int]((Get-Date) - $restoreStart).TotalMilliseconds
  Write-Host "  Restore completed in ${restoreMs}ms."

  Write-Host "[6/6] Verifying restored schema, data integrity, RLS, and RPCs..."
  $verifySql = @'
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS public_tables,
  (SELECT count(*) FROM public.profiles) AS profiles_count,
  (SELECT count(*) FROM public.user_settings) AS settings_count,
  (SELECT count(*) FROM public.conversations) AS conversations_count,
  (SELECT count(*) FROM public.conversation_members) AS conv_members_count,
  (SELECT count(*) FROM public.messages) AS messages_count,
  (SELECT count(*) FROM public.notifications) AS notifications_count,
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity = true) AS rls_enabled_tables;
'@
  $srcMetrics = (& $Psql -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_source -t -A -c $verifySql).Trim()
  $rstMetrics = (& $Psql -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_restore -t -A -c $verifySql).Trim()
  Write-Host "  Source  metrics: $srcMetrics"
  Write-Host "  Restore metrics: $rstMetrics"
  if ($srcMetrics -ne $rstMetrics) {
    throw "Parity mismatch between source and restored databases!"
  }

  # Verify restored RPC works as authenticated user
  $rpcCheck = @'
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
DO $$
DECLARE v_cnt int;
BEGIN
  v_cnt := jsonb_array_length(public.export_my_account_data()->'messages_sent');
  IF v_cnt < 1 THEN
    RAISE EXCEPTION 'Restored export_my_account_data() returned % messages_sent', v_cnt;
  END IF;
END $$;
COMMIT;
'@
  & $Psql -h 127.0.0.1 -p $Port -U postgres -d nsl_dr_restore -v ON_ERROR_STOP=1 -q -c $rpcCheck
  if ($LASTEXITCODE -ne 0) {
    throw "Restored export_my_account_data() failed!"
  }
  Write-Host "  Restored DB RPC & data integrity verified."
  Write-Host "DR_DRILL_STATUS=PASSED"
}
finally {
  if ($pgProc -and -not $pgProc.HasExited) {
    & $PgCtl -D $ClusterDir stop -m immediate 2>$null | Out-Null
    if (-not $pgProc.HasExited) { Stop-Process -Id $pgProc.Id -Force -ErrorAction SilentlyContinue }
  }
  if (Test-Path $ClusterDir) { Remove-Item -Recurse -Force $ClusterDir -ErrorAction SilentlyContinue }
  if (Test-Path $BackupDir) { Remove-Item -Recurse -Force $BackupDir -ErrorAction SilentlyContinue }
}
