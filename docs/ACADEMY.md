# PyLake Academy implementation and verification

**Historical release record.** For current Clerk authentication, regression evidence and the production migration hold, see the [Academy 2.0 implementation manifest](ACADEMY_IMPLEMENTATION_MANIFEST.md). The browser recipes below describe the pre-Clerk sign-in flow.

The 3 December release adds the retail ingestion course, registered screenshots, lesson search and Academy tutoring. See the [current completion manifest and local setup](ACADEMY_INGESTION.md). The inventory below records the 2 December foundation release.

## Delivered learning experience

A new learner can start at `/academy`, explore Data Engineering Foundations, register, sign in and finish a course. Completion requires saved lesson checks, a graded SQL submission, a verified Gold Parquet output from a real PyLake worker and at least 80% on the final assessment. Passing issues a private course certificate. The learner controls public verification and can continue into the next course.

| Published course, version 1 | Modules | Lessons and worked SQL examples | Authored final questions | Graded SQL challenges | Worker labs |
| --- | --- | ---: | ---: | ---: | ---: |
| Introduction to Data Engineering | Define the work, Read the source, Publish a result | 10 | 5 | 1 | 1 |
| Reconciling Order Counts | Reconcile a delivery, Publish the reconciliation | 2 | 5 | 1 | 1 |

Both courses together contain five modules, twelve practical lesson prompts, twelve knowledge checks and ten final assessment questions. The first is course 01 of the requested curriculum. The second is a short follow-on created for progression. One downloadable Python practice exercise uses the standard library and the original five-row orders CSV. The release includes zero capstones. Lesson durations are editorial estimates.

## Repository integration

The existing Next.js App Router, FastAPI application, session authentication, SQLAlchemy models, Alembic migrations, DuckDB engine, Parquet storage and worker queue remain the normal application entry points. The regression baseline included the pending Autopilot worker changes. Those changes have a separate Git commit and verification report.

- Versioned lesson content lives under `backend/app/academy/content`. Published JSON contains lesson objectives, walkthroughs, executable examples, input and expected output, production notes, references and knowledge checks. Answer keys and grading fixtures remain server-side.
- Migration `20261202_0016` adds enrollments, assessment attempts and credentials. Each enrollment belongs to a user, course and curriculum version. The learner's notes, bookmarks and lesson completion survive a new session. Submission keys prevent duplicate assessment attempts on retries.
- The SQL exercise executes a restricted SELECT against the orders relation in the platform's isolated DuckDB connection. Submissions are compared by keyed results across visible and alternate fixtures. SQL requests use the application's database rate limiter, query timeout and engine output limits.
- A lab creates a learner-owned workspace, Bronze dataset and native two-node pipeline. A worker executes the approved query and writes Gold Parquet. The grader follows the recorded run and output version, opens the file and compares the region/value pairs. Repeating a start request returns the active or successful run. Failed or cancelled runs can be retried.
- The first lab publishes East revenue of 42 and West revenue of 4. The second publishes two valid orders in East and one in West. The graders check both regions individually.
- Course eligibility, scores and issuance are computed by the API. Certificates carry a UUID, issue date, curriculum version and verification QR code. The public record requires explicit consent. Private IDs and unknown IDs return the same response. An operator with deployment database access can revoke a credential using `python -m app.academy.revoke <credential-uuid>`. Revoked public records show their status and further PDF downloads are blocked.
- The course player shares the platform account and CSRF controls. The public homepage, paths, catalog, lesson previews, four documentation guides, API reference and consented credential verification are available to guests. The workspace account menu links back to Academy and documentation.

## HTTP operations

All 15 routes use the existing `/api/v1/academy` prefix. The interactive API reference at `/docs/api` reads the running application's OpenAPI document.

| Method | Relative path | Purpose |
| --- | --- | --- |
| GET | `/catalog` | Published paths and course metadata |
| GET | `/courses/{slug}` | Curriculum, examples, lab and public assessment prompts |
| GET | `/datasets/orders.csv` | Practice dataset download |
| GET | `/reference` | Running platform OpenAPI schema |
| GET | `/me` | Learner dashboard and saved progress |
| POST | `/courses/{slug}/enroll` | Enroll or resume after checking prerequisites |
| POST | `/courses/{slug}/lessons/{lesson}/check` | Grade and save a knowledge check |
| PUT | `/courses/{slug}/lessons/{lesson}/note` | Save a note and bookmark |
| POST | `/courses/{slug}/sql` | Execute or grade a query |
| POST | `/courses/{slug}/lab` | Build and queue a native pipeline |
| POST | `/courses/{slug}/lab/verify` | Grade the stored Gold file |
| POST | `/courses/{slug}/assessment` | Grade a submission and evaluate credential eligibility |
| PATCH | `/certificates/{identifier}` | Change the owner's public verification consent |
| GET | `/certificates/{identifier}/pdf` | Download the owner's credential PDF |
| GET | `/verify/{identifier}` | Look up a consented public credential |

## Verification on 2 December 2026

| Check | Observed result |
| --- | --- |
| Baseline before Academy integration | 162 backend tests passed, one opt-in live-provider test skipped. 42 frontend tests passed. |
| Integrated suites | 169 backend tests passed, one opt-in live-provider test skipped. 45 frontend tests passed. |
| SQL and grading | All 12 lesson examples matched expected rows. A query that deduplicated distinct orders by equal line value passed the visible totals and failed the alternate fixture. |
| Native execution | Both course labs ran through job claim, execution, file verification, failed and passing assessment attempts, credential issue and sign-in persistence. |
| Privacy | Guest and cross-account PDF access, private lookup, owner visibility changes and revoked downloads exercised. |
| Browser | Headless Chrome completed the introductory course using the production Next build, local API, local file storage and a separate worker. A second guest browser opened the public credential. The learner enrolled in the next course, reloaded and resumed its first lesson. |
| PDF | Downloaded a PDF in Chrome. Rendered and inspected a one-page certificate with identifier, issue date, curriculum version and linked verification QR. |
| Migration and build | SQLite upgrade to head, downgrade to base and re-upgrade passed. Next production build, standalone TypeScript check, backend undefined-name lint and Compose configuration validation passed. Frontend lint returned one pre-existing dependency warning in `pipeline-graph.tsx`. |

The browser script uses disposable loopback services and mirrors the production same-origin API rewrite. Reproduce with `frontend/scripts/academy-review.cjs` and optional `REVIEW_SITE` and `REVIEW_API`. The screen captures contain synthetic course data. [Desktop homepage](academy/academy-desktop.png) · [Mobile homepage](academy/academy-mobile.png) · [Verified pipeline lab](academy/verified-lab.png)

## Deployment requirements

The original local release used a disposable database upgraded to the then-current revision. Consult the current manifest before any production migration. The API and worker require the same application database and storage. Start the worker with `python -m app.worker`. Set `ACADEMY_PUBLIC_URL` to the public HTTPS frontend origin so printed QR codes resolve to the correct issuer. Configure the existing production cookie, CORS and authentication settings. Same-origin deployments forward `/api/*` to FastAPI. Split-origin deployments set `NEXT_PUBLIC_API_URL` at frontend build time.

Validation used SQLite and local storage. Docker Desktop's Linux engine was unavailable on the verification host, so the PostgreSQL/MinIO deployment, horizontal load behavior and production rollout remain unverified. The native PDF fonts also require broader international-name coverage testing before a multilingual rollout.

## Persistent milestone tracker

| Milestone | Status | Delivered or outstanding |
| --- | --- | --- |
| A0 Audit and design | Complete for this release | Mapped existing application, identity, storage, worker, deployment and test entry points. Established backend and frontend baselines. |
| A1 Academy foundation | Partial | Public discovery, one path, two courses, learner dashboard and workspace navigation. Six additional paths and advanced discovery remain. |
| A2 Learning experience | Complete for the two published courses | Lesson player, content, examples, notes, bookmarks, progression and saved completion. Rich media, historical curriculum browsing and broader learner analytics remain. |
| A3 Interactive labs | Partial | Two graded SQL challenges and two worker-backed labs. The Python file runs locally. Hosted Python execution, expanded dataset library and additional lab environments remain. |
| A4 Assessments | Partial | Deterministic checks, attempts, practical grading and passing threshold. Timed exams, randomized banks, richer question types and analytics remain. |
| A5 AI tutor | Deferred | Academy-specific tutoring modes, grounding and quality evaluation remain. |
| A6 Certifications | Complete for course completion | Private issuance, download, opt-in verification and operator revocation. Multi-course professional certifications and issuer administration remain. |
| A7 Documentation | Partial | Four authored guides covering onboarding, orders, pipelines and credentials, plus one generated API reference. Guide search and operation filtering work. Remaining platform reference sections, version navigation and unified search remain. |
| A8 Advanced curriculum | Partial | Course 01 and a short reconciliation follow-on published. Requested courses 02–20, question banks at target scale, Arena and ten capstone projects remain. |
| A9 Institutional features | Deferred | Faculty and university dashboards, campus roles, authoring and review tools, commercial tiers and billing remain. |
| A10 Production hardening | Partial | Automated API and browser acceptance, access checks, retry handling and migration validation. PostgreSQL/MinIO staging, accessibility audit, load testing and operational rollout remain. |

The next curriculum milestone is course 02, Python for Data Engineering, alongside an isolated Python execution environment and tests for its resource limits. The next release verification is the same learner journey on PostgreSQL and shared object storage.
