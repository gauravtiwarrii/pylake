# Arena V4 bounded staging load test

Executed 2026-12-16 against `https://staging-pylake.hellogaurav.me` on Preview `dpl_9sd1xDrRua3Rh9XLkh43Pu6JLCsL`, with the authorized local Docker Desktop Linux staging worker and separate Neon staging database. Production was untouched.

## Workload and outcome

`frontend/scripts/arena-staging-load.mjs` used real Clerk learner and author test sessions, two concurrent clients, one outstanding public-sample job per client and 15 sequential jobs each. All 30 jobs completed with the expected output columns. There were zero job failures and zero client failures. Wall-clock duration, including authentication and setup, was 457,951 ms (7.63 minutes); throughput was 3.93 jobs/minute.

The deployed controller processes jobs serially, while database admission permits a maximum of two leased jobs across workers. This run did not add controller processes, increase limits or exercise capacity beyond the two clients.

| Measurement | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| API admission | 347 ms | 613 ms | 643 ms |
| Observed queue wait upper bound | 17,326 ms | 21,000 ms | 21,199 ms |
| Evaluator-reported execution | 5,281 ms | 6,800 ms | 8,011 ms |
| Browser end-to-end job completion | 29,695 ms | 32,978 ms | 33,865 ms |

Queue observations include admission, polling interval and API/network latency; they are not precise server-side queue durations. Execution timing is the evaluator's reported duration, not just database query CPU time. Percentiles use nearest rank from 30 samples, so p99 is the maximum and has limited statistical strength. These results do not establish a production capacity or latency guarantee.

## Resource observations

Forty-six controller-only Docker samples were captured without sampling errors. Observed controller memory ranged from 90.91 to 98.79 MiB out of a 1 GiB limit; maximum CPU was 8.26% in Docker's reporting convention, and maximum process count was 15. Sampling can miss peaks. Learner containers, Docker daemon and total host resources are not included in these controller figures.

The approximately 33-second end-to-end p95 is a material responsiveness limitation. Before production, measure on a dedicated reviewed worker near the database, establish latency/throughput targets, instrument exact server-side queue timestamps and test sustained capacity across multiple worker processes. CPU observations alone do not identify the latency bottleneck.

## Reproduction and limitations

Use the injected Clerk **test** secret and the ignored staging account map as documented in ARENA_V4_DEPLOYMENT.md. The script writes secret-free metrics and resource samples to ignored `frontend/.test-tmp/staging-load-results.json`. It reports incomplete clients separately and waits for both clients before cleanup.

This is a bounded public-run workload, not a hidden-test/submission soak, daemon-outage test, high-concurrency benchmark or independent security review. Actual SIGKILL/restart recovery was verified separately. No additional paid infrastructure was provisioned.
