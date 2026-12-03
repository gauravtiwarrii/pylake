# PyLake Academy 2.0 implementation manifest

Updated 3 December 2026. Baseline: `main` at `2f7f4cc`, the Clerk cutover. The branch for this audit is `ci/academy-2-phase0`. Counts below describe published source on this branch. The two earlier release reports preserve their original test dates and scope. [Foundations](ACADEMY.md) and [retail ingestion](ACADEMY_INGESTION.md).

## Curriculum in the application

| Path | Course | Modules | Lessons with SQL examples and checks | Final questions | Graded worker output |
| --- | --- | ---: | ---: | ---: | --- |
| Data Engineering Foundations | Introduction to Data Engineering | 3 | 10 | 5 | Revenue by region |
| Data Engineering Foundations | Reconciling Order Counts | 2 | 2 | 5 | Distinct valid orders by region |
| Data Ingestion Engineering | Receiving Retail Orders | 2 | 4 | 5 | Missing quantities by region from the learner's uploaded CSV |

Both paths have published content and need further authoring. The catalog contains three courses, 16 lessons, 16 checks, 15 final questions and three SQL-to-worker labs. Course assessments issue a versioned completion credential at 80% after all lesson checks and a verified lab.

## Phase 0 audit

| Surface | Implementation and evidence |
| --- | --- |
| Course data and API | `backend/app/academy/content/*.json` contains the three published courses. `curriculum.py` maps paths, prerequisites, visible fixtures, graded exercises and private answer keys. `router.py` serves public content and binds learner actions to the current local user. `models.py` stores versioned enrollments, attempts and credentials. |
| Execution and storage | `lab.py` checks a bounded single-relation SELECT, executes DuckDB examples and grades against visible and alternate data. The application queues a native worker pipeline, verifies the stored Gold Parquet and checks regional results. Receiving also checks uploader, assigned workspace and the supplied five-row file. The downloadable Python exercise runs on the learner's machine. |
| Tutor and credentials | `tutor.py` offers five coaching modes with an authored fallback, structured-provider validation and bounded course context. `certificates.py` produces PDFs with verification QR codes. `revoke.py` is the operator revocation entry point. |
| Discovery and reading | The Academy catch-all route, `frame.tsx`, `discovery.tsx`, `player.tsx`, `lesson-tutor.tsx`, shared types and `learning.css` implement the catalog, lesson reader, assessments, progress, bookmarks and resume links. Search covers course titles/skills and lesson titles/modules. `documentation.tsx` and `guides.ts` expose five guides and a separately searchable live API reference. `verification.tsx` displays consented issuer records. |
| Media | `field-guide.tsx` and `ingestion-screens.json` drive one interactive completeness diagram and seven annotated ingestion JPEGs. Three earlier review PNGs live in `docs/academy`. The two browser scripts in `frontend/scripts/academy*` still expect the retired local signup/login forms. Their historical screenshots and browser runs predate Clerk. |
| Schema | Revision 0016 introduced Academy tables and their foreign keys. Revision 0017 adds the Clerk subject to the existing local user. Revision 0018 drops the legacy session table. Academy enrollments continue to reference the same local user UUID. This branch adds no schema changes. |
| Regression coverage | `backend/tests/test_academy.py` exercises native worker output for all three courses, eligibility, saved state, tutor limits and privacy. `test_academy_content.py` verifies the catalog, answer-key cardinality, prerequisites, guide links, image files and annotation bounds. `test_clerk_cutover.py`, `clerk_sessions.py` and `conftest.py` exercise Clerk-style signed requests with local keys. `frontend/components/academy/learning.test.tsx` covers media, redirects, verification and course-player identity changes. |

### Clerk boundaries checked

| Boundary | Enforcement | Regression evidence |
| --- | --- | --- |
| Enrollment ownership | Clerk subject resolves to the existing or newly provisioned user. Progress reads and writes select by local user, course and version. | Two signed learners enrolled in the same course write independent notes and receive distinct workspaces. Clerk cutover tests cover matching an unclaimed row and rejecting a conflicting link. |
| Workspace isolation | The enrollment determines the workspace. Receiving checks membership and uploader. Verification follows the enrollment's run and a Gold dataset in its workspace. | The worker journey rejects the correct CSV in a personal workspace and a changed CSV in the assigned workspace. Enrolled peers receive different workspace IDs and cross-account workspace access returns 404. |
| Tutor access and usage | The API requires a bearer token and enrollment. Provider-backed coaching also requires current workspace membership. The shared engine scopes request and rolling daily token limits to the user and workspace. | `401` for a guest, 404 before enrollment, course guide before provisioning, structured output and invalid-provider fallback. Tests exercise request and token 429s, a second learner's independent budget and loss of workspace membership. |
| Certificate privacy | The PDF and visibility update join the credential to the owner's enrollment. Public verification checks explicit consent. Revocation blocks downloads. | Private and unknown IDs give the same 404 detail. Consent can be granted and withdrawn. A guest cannot download even with consent. A different user cannot download or toggle visibility. The player uses the authenticated download helper and drops private component state on Clerk identity changes. |

The original tutor test returned 200 because `create_workspace()` called `sign_in()`, which set a default Authorization header. Omitting per-request headers retained that authenticated identity. The test now deletes the default header and checks the actual anonymous contract, HTTP 401. Its subsequent positive controls use explicit bearer headers. [Original failing main run](https://github.com/gauravtiwarrii/pylake/actions/runs/46985689427).

### Phase 0 checkpoint

Local full regression: 174 backend tests passed with the opt-in live-provider smoke skipped. All 29 frontend tests passed. TypeScript, the Next build and backend undefined-name lint passed. Frontend lint exited successfully with one existing warning in `components/pipelines/pipeline-graph.tsx`. Backend runs used local SQLite, local storage and local signing keys. Hosted Clerk sign-in and production services were outside this verification. Both GitHub Actions jobs passed at `170df24`, including the temporary SQLite migration round trip. [Phase 0 CI](https://github.com/gauravtiwarrii/pylake/actions/runs/47007756116).

### Production migration hold

Merged application source uses Clerk exclusively. GitHub records a successful Vercel deployment for the merge. That status alone does not establish which API serves the production alias, whether every active instance has cut over, or the current Neon schema revision. Revision 0018 drops session rows permanently. The default API Docker command runs `alembic upgrade head` at startup. Inspect deployment commands and the live API version with the operator before any production rollout. The requested production SQL step belongs to the user in Vercel's SQL editor. [Vercel deployment for the merge](https://vercel.com/gaurvx/pylake/BYGJLckPDV1eUSMoSZHCjmSwYiWA).

## Remaining implementation tracker

| Workstream | Outstanding work and reason for deferral |
| --- | --- |
| Curriculum and authoring | At least 10 further paths, 57 further courses and 284 further lessons to reach the stated minima of 12/60/300. Expand the two partial paths. Author and verify the requested Mastering PyLake, Lakehouse Architecture, Transformation, SQL, Pipelines, Data Quality, AI, Production/DevOps, Advanced Big Data and Arena material. Each addition needs executable examples, keyed assessments and editorial review. |
| Visual learning and screenshots | Expand beyond the receiving diagram and seven registered images. Capture real sessions, supply labels/alternatives and validate each reference at desktop and mobile sizes. |
| Practical learning and backend resources | Add dataset and exercise variety, lab TTL/reset, per-learner storage budgets and resource ceilings. Any new execution sandbox requires a human-reviewed design. |
| Arena and certifications | All 15 Arena projects and six multi-course certification pathways remain open. Review evaluation, identity, abuse controls and appeals before implementation. |
| Faculty and institutions | Tenant boundaries, roles, rosters, assignments and reporting require human authorization and data-isolation design review. |
| Mentor and dashboard | Expand the five current tutor modes and progress/bookmarks view only with bounded context and usage tests. Skill progression, achievements and institutional views remain open. |
| UI and search | Complete accessibility and responsive verification for the requested page set. Design cross-content discovery beyond the current catalog, guide and API-reference filters. |
| Testing and documentation | Port both browser journeys to a dedicated Clerk test tenant and verify the real sign-in and PDF flows. Validate Postgres/object storage, load and provider behavior in staging. Reconcile the requested 11-document set against authored features as they land. Production verification and migrations require a separate attended session. |

## Completed course slice

**Reconciling Order Counts** now takes a learner from a disputed receipt count to a verified regional handover. The two existing lesson IDs, prerequisites, answer-key indices, assessment, grading contract and curriculum version are preserved. Existing enrollments can resume at their saved position.

| Lesson | What the learner does | Verified evidence |
| --- | --- | --- |
| Count at the right grain | Predict and run per-ID counts, isolate repeat deliveries with HAVING, explain the difference between an identity and a measured delivery, then predict a replay. | The duplicate investigation returns order 1 with two deliveries and two measurements. Replaying it once produces six deliveries, four identities and five measurements. |
| Reconcile valid orders by region | Trace each exclusion, compare positive deliveries and distinct valid IDs, diagnose a report with swapped counts, then run and verify the native Gold lab. | The worked query returns East (3 deliveries, 2 IDs) and West (1 delivery, 1 ID). The grader rejects East 1 / West 2 despite the correct grand total. The existing worker journey verifies East 2 / West 1. |

Both lessons include worked explanations, a knowledge check, a practical investigation, an interview prompt and production handover guidance. The public course-detail route served both lessons. The sample, replay and duplicate investigations ran through the local SQL engine. Final local regression was 175 backend tests passed with one opt-in provider test skipped, and all 29 frontend tests passed.

The next verification milestone is a Clerk test-tenant browser journey through sign-in, course resume, private PDF download and consent withdrawal. The next authoring milestone can use the same published-example and worker-output checks on another existing course. The remaining inventory above tracks the longer program.
