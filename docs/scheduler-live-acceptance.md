# Scheduler acceptance — 2026-12-10

- Render service `srv-dccm34dbedkc73eni0kg`: live deploy `dep-dcdcbidiufvc73fhmcrg`, commit `d4f0fefec78486aa73f6d4dacb493872615d9b10`.
- Startup at 15:35 UTC logged internal standby timer (5 minutes) and Brevo connected.
- Render logged `[scheduler] internal ok` at 15:40, 15:45, 15:50, 15:55, 16:00, 16:05 and 16:10 UTC. The owner independently observed queued records sent automatically and attempt count 1.
- Read-only queue inventory: one pending scheduled for the future, zero due pending, zero claimed, three visible sent and one hidden sent, no failed. The operator tested cancellation/cleanup warnings. No additional real send was initiated by this verification.
- General and automatic delivery are currently enabled. Render Free sleep means this is evidence of successful runs, not a guarantee of uninterrupted service.
- New deadline migration and log visibility migration are separate from this historical acceptance. Before applying deadline migration, explicitly pause automatic delivery, review prospective old overdue jobs and do not send them without approval. Do not create a second worker.
