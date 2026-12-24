# PyLake Academy completion manifest · 3 December 2026

**Historical release record.** For current Clerk authentication, regression evidence and the production migration hold, see the [Academy 2.0 implementation manifest](ACADEMY_IMPLEMENTATION_MANIFEST.md). The browser recipes below describe the pre-Clerk sign-in flow.

## Start a learning session

Open `/academy/paths/data-ingestion-engineering` and select **Receiving Retail Orders**. Guests can read the lessons and investigate the completeness diagram. An enrolled learner can create a course workspace, upload the five-row retail CSV through Data Explorer, run the examples, submit a regional SQL projection and verify its materialized Gold output. The expected report contains East with zero missing quantities and West with one.

A course credential requires all four lesson checks, a SQL submission that passes alternate data, a verified worker result and at least four correct final answers. Public verification requires the recipient's consent. This credential records completion of this course.

## Curriculum and assessment inventory

| Published path | Published course | Modules | Lessons / practice prompts | Lesson checks | Final questions | Practical grading |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Data Engineering Foundations | Introduction to Data Engineering | 3 | 10 | 10 | 5 | Regional revenue SQL and worker output |
| Data Engineering Foundations | Reconciling Order Counts | 2 | 2 | 2 | 5 | Distinct order count SQL and worker output |
| Data Ingestion Engineering | Receiving Retail Orders | 2 | 4 | 4 | 5 | Actual CSV receipt, completeness SQL and worker output |

The platform now has 3 courses across 2 partially covered paths, 16 lesson exercises with executable examples, 3 graded SQL exercises, 3 native worker labs and 31 assessment questions counting the 16 lesson checks and 15 final questions. The retail receiving case is a course lab. The 15 Engineering Arena projects and 6 multi-course certification pathways remain outstanding.

| New lesson | Practice and evidence |
| --- | --- |
| Receive the original delivery | Reconcile five delivered rows with four distinct orders. Record a supplier receipt and upload the source in an enrollment-owned workspace. |
| Read a preview and an inferred schema | Trace the null quantity to order 4, read its inferred type and write the field contract. |
| Measure completeness at delivery grain | Calculate raw and measured counts for each region. Change a missing retry and a measured zero independently in the interactive diagram. |
| Verify the published receiving report | Follow the dependency from Bronze to Gold. Compare the stored regional values and prepare the receiving lead's handover. |

Each lesson has a knowledge check, worked SQL, expected output, walkthrough, practical assignment, interview prompt, production considerations and documentation link. Versioned content lives in `backend/app/academy/content/receiving-retail-orders.json`. The lesson descriptions are focused technical readings with worked examples. Editorial expansion toward longer substantial lessons remains open.

## Screenshot and diagram inventory

The screenshot registry in `frontend/components/academy/ingestion-screens.json` records the course, lesson, route, workflow step, capture version, dimensions, theme, alternative text and measured annotation rectangles. The JPEG originals are in `frontend/public/academy/ingestion/`, one per theme (`{theme}` in the registry path stands for `dark` or `light`). The player draws the outlines and numbered markers over those images. The full-window viewer supports zoom, scrolling, keyboard dismissal and return of focus. The capture script uses a signed-in test learner and the running frontend, API, storage and worker.

| Image | Workflow step | Lesson |
| --- | --- | --- |
| explorer | Open Data Explorer in the dedicated workspace | Receive the original delivery |
| upload | Inspect and submit the selected CSV | Receive the original delivery |
| preview | Find order 4 and the missing quantity | Read a preview and an inferred schema |
| schema | Inspect the inferred integer and observed nullability | Read a preview and an inferred schema |
| pipeline | Trace the source and dependent materialization | Verify the published receiving report |
| run-monitor | Inspect the completed run and its two step outcomes | Verify the published receiving report |
| verified-output | Confirm stored output verification before assessment | Verify the published receiving report |

The new original interactive diagram is **What changes the missing count?** in the third lesson. It recalculates the delivered, measured and missing values from the selected scenario. It uses no automatic motion. The three earlier Academy QA screenshots in `docs/academy/` and the platform's older visual-review archive are separate from the lesson gallery.

## Platform integration and security

- `app/academy/curriculum.py` registers the path, course, assessment bank and expected metric. `router.py` publishes the lesson search index and handles workspace initialization and tutor requests. `lab.py` binds the worker's source to the receiving workspace and validates the learner's actual file.
- Initializing a workspace uses the authenticated enrollment and the existing serialized write path. Repeated initialization returns the same workspace. The receiving grader accepts the learner's latest completed CSV named orders.csv in that workspace. It bounds its source inspection to 4 KiB and checks the headers and five supplied rows, preserving duplicates. The normal Data Explorer upload retains the platform's configured upload limit.
- SQL uses the existing restricted relation, query timeout, output limits and alternate fixture grading. The worker reads the uploaded dataset. Verification opens the resulting Gold Parquet and compares values by region. Issuance, PDF ownership and public consent use the existing credential implementation.
- `app/academy/tutor.py` uses the shared structured-task engine with authenticated enrollment, workspace membership, provider usage accounting and AI quotas. It sends authored course context, example SQL, the synthetic fixture and a small set of lab status fields. The tutor supports beginner explanation, SQL explanation, a hint, interview practice and run diagnosis. It has no action tools. The player labels authored guidance when a workspace or provider is unavailable. Rate-limit responses remain visible.
- The slice reuses migration `20261202_0016`. It adds no database columns or tables. A lab writes ordinary enrollment, workspace, dataset, version, pipeline, run and credential records. Configured AI calls also write normal usage and audit records.
- The workspace is learner-owned and created separately from personal workspaces. Lab TTL, reset, per-learner storage quotas and restrictions on ordinary operations inside an Academy workspace remain open. The 4 KiB grading limit applies to the course fixture.

## Routes and changed files

| Entry point | Purpose |
| --- | --- |
| `/academy/paths/data-ingestion-engineering` | Ingestion path and its published course |
| `/academy/courses` | Search course metadata, lesson titles and module names |
| `/academy/courses/receiving-retail-orders` | Syllabus and enrollment |
| `/academy/courses/receiving-retail-orders/lessons/{lesson}` | Four lesson readers, media, notes and tutor |
| `/academy/courses/receiving-retail-orders/lab` and `/assessment` | Workspace, SQL, output verification, final assessment and certificate |
| `/docs/retail-ingestion` | Receiving reference |
| `POST /api/v1/academy/courses/{slug}/receiving-workspace` | Create or reopen the receiving workspace |
| `POST /api/v1/academy/courses/{slug}/lessons/{lesson}/tutor` | Request bounded coaching for the enrolled course |
| `GET /api/v1/academy/catalog` and `/me` | Additive lesson index and source dataset ID |
| `/verify/certificate/{id}` | Existing opt-in public verification |

Frontend changes are in the Academy catch-all page and `frontend/components/academy/` under `discovery.tsx`, `player.tsx`, `types.ts`, `guides.ts`, `field-guide.tsx`, `lesson-tutor.tsx`, `academy.module.css` and the screenshot registry. The browser capture and acceptance script is `frontend/scripts/academy-ingestion-capture.cjs`. Tests are in `backend/tests/test_academy.py`, `backend/tests/test_academy_content.py` and `frontend/components/academy/learning.test.tsx`.

## Reproduce locally

Use Python 3.12, Node 24 and Chrome. From `backend`, create and activate a virtual environment and install the development extras with `python -m pip install -e ".[dev]"`. From `frontend`, install the locked dependencies with `npm ci`. Use a fresh disposable database and storage directory for capture. In **both** backend terminals, set these PowerShell variables from `backend`.

```powershell
$env:DATABASE_URL = 'sqlite:///./academy-review.db'
$env:LOCAL_STORAGE_DIR = './storage/academy-review'
$env:CORS_ORIGINS = 'http://127.0.0.1:3197'
$env:ACADEMY_PUBLIC_URL = 'http://127.0.0.1:3197'
```

In the API terminal run the migration, then start the server.

```powershell
python -m alembic upgrade head
python -m uvicorn app.main:app --host 127.0.0.1 --port 8197
```

In the worker terminal run `python -m app.worker`. From `frontend`, start the application.

```powershell
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:8197'
npm run dev -- -H 127.0.0.1 -p 3197
```

Visit `http://127.0.0.1:3197/academy`. To repeat the browser journey and update all seven screenshots and the registry, run `node scripts/academy-ingestion-capture.cjs` from another frontend terminal. `REVIEW_SITE` and `REVIEW_API` override the loopback origins. Sign-in belongs to Clerk, so set `REVIEW_STATE` to a Playwright storage-state file for a signed-in test learner who has not joined the course yet. For tests run `python -m pytest` in the backend and `npm test`, `npm run lint` and `npm run build` in the frontend.

## Verification on 3 December 2026

| Check | Result |
| --- | --- |
| Backend regression suite | 172 passed, 1 opt-in provider test skipped. An earlier full run intermittently failed the existing Autopilot clarification-message ordering assertion. A fresh full run passed including that assertion. |
| Frontend and build | 47 tests passed. The production Next build compiled, type-checked and generated its routes. ESLint finished with zero errors and its existing dependency warning in the pipeline graph. |
| Browser acceptance | Headless Chrome exercised both the new receiving course and the original Foundations journey against the production frontend, FastAPI, migrated SQLite, local file storage and a separate worker. Both issued a course credential and verified the consented record in a separate guest context. The Foundations run also downloaded the PDF and resumed the follow-on course. |
| Reader and media | The receiving test found the course through path navigation, found a lesson by search, requested authored tutor guidance, opened and zoomed the gallery at 390 px, dismissed it with Escape, checked horizontal overflow, inspected step logs and verified all seven published JPEGs. |
| Access and grading | API tests exercised guest access, CSRF, enrollment ownership, cross-user dataset and credential access, a matching file in the wrong workspace, changed file contents, hidden SQL fixtures, run verification, consent and revocation. The tutor test used a deterministic provider to check bounded context, structured replies, fallback and rate-limit responses. |

Run `node scripts/academy-ingestion-capture.cjs --check` against the local services to repeat the receiving journey and verify served images without rewriting assets. The original journey is `scripts/academy-review.cjs`. Its optional `REVIEW_SCREENSHOT_DIR` directs review images to a scratch directory. Dashboard links now resume the next learning activity and list the learner's bookmarked lessons.

## Remaining scope against the requested release

| Area | Remaining work |
| --- | --- |
| Data Engineering Foundations and Data Ingestion Engineering | Extend the two started paths to the requested breadth, format handling, storage comparisons, security, performance and failure investigations. |
| Mastering PyLake, Lakehouse Architecture, Data Transformation, SQL Engineering, Pipeline Engineering and Data Quality | Publish full learning paths. Current courses demonstrate a subset of their concepts. |
| AI-Powered Data Engineering, Production and DevOps, Advanced Big Data, Engineering Arena | Author, exercise and verify these paths against the platform and identify external technologies explicitly. |
| Content targets | 32 more courses for 35, 234 more lessons for 250, 49 more diagrams for 50, 93 more registered learning screenshots for 100, and 469 more assessment questions for 500. Expand practical exercises beyond the current 16 lesson prompts and 3 graded labs. |
| Learner experience | Recent views, streaks, skill trees, achievements, expanded reader controls, multi-select and design assessments, additional tutor modes and dedicated Arena project evaluation. |
| Reference and operations | Extend the five guides and generated API reference, add lab lifecycle controls, and validate PostgreSQL, object storage, production load, accessibility and provider behavior in staging. |

See the earlier Foundation release for its existing APIs, deployment settings and historical verification. [Foundation release record](ACADEMY.md)
