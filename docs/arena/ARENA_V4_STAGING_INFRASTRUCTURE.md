# Staging infrastructure inventory — 2026-12-16

Production is outside the scope of these changes. No paid renewal or upgrade was performed.

| Resource | Provider / purpose | Expiration assessment | Cost and retention |
| --- | --- | --- | --- |
| `br-calm-wave-bb9lemtg` | Neon / schema-only staging branch | Previously 2026-12-23 18:00 UTC; expiration removed and provider response verified on December 16 | Organization plan verified `free`; no renewal charge. Keep within shared project free quotas. |
| `arena_v4_staging` database/login | Neon / synthetic users, attempts, evidence, durable queue | Dependent on the branch; no separate December 23 expiry | Included in branch usage. Losing branch loses saved work, XP, queue and all test records. |
| `arena-v4-staging` private bucket | Neon / uploaded staging datasets | Dependent on branch; no separately configured December 23 expiry | Branch-scoped credentials; included free allowance subject to quota. Losing branch breaks stored downloads. |
| `pylake-arena-staging` | Vercel / isolated frontend and API Preview project | No December 23 expiration was configured by this task; deployment retention remains provider/account policy | Existing account plan; no paid upgrade. Usage must stay within existing allowance; do not assume unlimited free deployment retention. |
| `staging-pylake.hellogaurav.me` | Existing DNS / Vercel alias | No new domain was purchased; parent domain registration is independently managed | No added domain subscription. Provider certificate renewal is automatic; parent-domain renewal remains the owner's existing responsibility. |
| Dedicated learner/author/admin + staging organization | Existing Clerk development instance / signed authentication | No December 23 deletion was configured; short-lived sign-in tickets expire independently | Existing test instance; no paid account or production identity changes. |
| Docker Desktop Linux engine | Authorized development machine / staged execution worker and disposable learner containers | No cloud lease; unavailable when machine sleeps, Docker stops or operator stops worker | No new cloud server cost. Local power/network costs remain; not a continuously available production host. |

Neon free-plan limits are shared with other branches of this project. A dedicated free staging project is the preferred long-term separation if quotas become a concern; move only synthetic data and create new branch-scoped credentials. Keep autosuspend, stop the local worker outside acceptance windows, and avoid sustained idle polling that prevents suspension. Do not upgrade plans or increase paid capacity automatically.

Sources checked: [Neon plans](https://github.com/neondatabase/website/blob/main/content/docs/introduction/plans.md), [branch expiration](https://github.com/neondatabase/website/blob/main/content/docs/manage/branches.md), [Vercel plans](https://vercel.com/docs/plans). Free tiers are conditional on provider allowances and eligibility; paid VM estimates require a concrete provider quote and user approval.

Renewal options: expiration can be restored or rescheduled with `neon branches set-expiration` targeting this branch only. Removing the timestamp does not create a backup. Before destructive cleanup, export and restore-test synthetic acceptance evidence. Do not copy production data into this environment.
