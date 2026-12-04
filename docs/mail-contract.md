# Shared queue contract (#4 / Task Manager #26)

Task Manager produces general jobs via its SQL triggers; OrionTeamMailWorker
consumes only public.email_queue. The legacy Task Manager worker must not be
scheduled concurrently as a second general consumer. speaker_email_queue is
owned separately by the Task Manager speaker worker; speaker_invite requires
speaker_name, speaker_title and speaker_company. Legacy speaker alias welcome is
handled there, not by this general worker.

Producer contract: see server/lib/templateContract.ts. Task Manager PR #103
executes the real SQL triggers and role checks on a disposable database. This
worker validates both the known producer keys and placeholders in the active
template. Missing/inactive templates or invalid parameters fail before provider
delivery; missing data is not replaced with empty text. Numeric values are
normalized for local rendering; birthday bookkeeping metadata is preserved on
the original queue row. Manual compose intentionally retains operator-authored
HTML. Existing renderer interpolation is not a general HTML sanitizer; review
template contexts and escaping separately before activating untrusted input or
portal URL templates. Hosted Brevo templates require independent review of their
provider-side placeholders; local validation cannot inspect them.

2026-11-29 read-only shared project vbokappwelyrvoxnkigp:
15 templates active, all local (no brevo_template_id); required placeholders for
the seven core producer categories match the Task Manager contract. Nine pending
general rows (6 department_member, 2 manual_compose, 1 task_assigned), none
missing an active template or a nonblank required placeholder. This is a snapshot,
not a guarantee of future deliveries. Both queues lack delivery_claim_token and
delivery_claimed_at; existing migration 20261104204533 is required before the
new worker can process live jobs. No migration or sends executed.

Concurrency and logging tests use a fake provider/store; Task Manager #103 checks
the real conditional claim predicate in a disposable database. PR #14 adds direct manual request idempotency, durable review locks and bounded
retry handling. Apply the reviewed manual-mail request migration after the existing
claim migration. Distributed global quota and operator reconciliation of uncertain
provider outcomes remain rollout limitations; actual hosted execution and
health/scheduler readiness remain #6 and Task Manager #26. Do not activate the scheduler before reviewing pending jobs and
applying/verifying the authoritative migration in the approved rollout.
