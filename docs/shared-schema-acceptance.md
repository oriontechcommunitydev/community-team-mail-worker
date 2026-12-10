# Shared schema and operator provisioning — 2026-12-10

Production read-only catalog audit `supabase/audits/mail_worker_schema_gate.sql` passed all 33 checks. Both delivery queues have the expected claim columns; RLS is active and ordinary browser roles have no direct table/column access. The manual request ledger exists and cannot be selected by anon/authenticated. `claim_portal_mail(bigint,integer,integer,uuid)` and `clear_mail_dashboard(text,bigint[])` execute permission is granted only to service_role among tested app roles. No grants were changed.

Confirmed Auth accounts: one with server-managed mail_role=admin, three with no mail_role, zero operators. The owner independently confirmed signed-in access in the deployed dashboard. The live code uses Supabase password authentication, validates the bearer against Auth on every API request and checks server-managed app_metadata. Role regression tests cover anonymous, invalid, member, forged client metadata and removal; no live non-admin session was created or impersonated. A separate Community Management #133 will define stricter role mapping and exercise a genuine ordinary-member account during rollout.

This is evidence for the original shared-schema/provisioning task, not proof that newer pending log and deadline migrations have been applied. No production roles, schema or mail settings were changed.
