# Arena V4 Windows storage recovery

Audit date: 2026-12-16. Production is outside this operation's scope.

## Before changes

| Item | Observed size or status |
| --- | --- |
| C: free | 8,329,342,976 bytes (7.76 GiB) at start of this audit |
| D: free | 29,169,287,168 bytes (27.17 GiB) at start of this audit |
| Docker Desktop | 4.100.1.247138 |
| WSL | 3.0.5.0; Ubuntu and docker-desktop use WSL2 |
| Docker data disk | 33.67 GiB, `C:\Users\gaura\AppData\Local\Docker\wsl\disk\docker_data.vhdx` |
| Docker distribution disk | 0.094 GiB |
| Ubuntu disk | 3.483 GiB; left intact |
| Docker build cache | 24.52 GB total; 21.13 GB reported reclaimable |
| Docker inventory | 9 containers, 13 images, 21 volumes |
| Windows pagefile | 11,132 MiB allocated; left intact |
| Claude VM bundles | Approximately 7.994 GiB; not classified as disposable |
| pnpm cache | Approximately 0.820 GiB |
| Puppeteer browser cache | Approximately 0.686 GiB |

On 2026-12-17, following explicit user approval, `docker builder prune --all --force` completed successfully and reported **24.52 GB reclaimed**. Docker now reports zero build-cache entries/bytes; all 13 images remain. This is guest cache reclamation, not measured Windows free-space recovery. No volume-prune, distribution-unregister, disk deletion or factory reset was used.

## Capacity and migration

D: has less free space than the current Docker disk file; it cannot hold a full copy, let alone a separate verified backup plus migrated disk. Migration to `D:\DockerDesktop` has not been attempted. Docker documents the supported location control under Settings → Resources → Advanced (or VM resources in newer layouts). Use that control only after backup verification and sufficient destination headroom. Do not manually relocate/delete the VHDX or edit undocumented settings.

References: [Docker WSL storage location](https://docs.docker.com/desktop/features/wsl/), [Docker backup guidance](https://docs.docker.com/desktop/settings-and-maintenance/backup-and-restore/).

## Recovery and verification in progress

Docker Desktop started successfully during this audit. The Linux x86_64 engine and overlayfs respond, Compose reports v5.7.1, and a disposable read-only/no-network Linux container completed successfully. All 21 original volumes were archived while containers were stopped, through read-only mounts. Backup location: ignored `D:\PyLake\.test-tmp\docker-volume-backup-20261216`; all archive headers were readable and SHA-256 checksums recorded (1.795 GiB total). All 21 checksums were independently re-read and matched on December 17. These archives are not a full disk backup.

The existing local PostgreSQL archive was restored into a newly created volume and launched with network disabled. All 25 public tables and exact canonical row contents matched the original database. The original volume was untouched. The restored container was gracefully stopped and removed; its new volume is retained. Other archived volumes have checksum/header verification only. The inventory now contains 23 volumes, including this retained restore and the new synthetic test volume; all 21 original volumes remain.

After the approved cache cleanup, a comparison against the backup manifest confirmed all nine original container identities, image IDs and mounts, and all 21 original volume names. A new disposable PostgreSQL test volume is retained; no volumes were deleted. The existing `pylake-postgres-1` is healthy, accepts connections, and a read-only catalog query returned 25 public tables.

Created the previously absent `C:\Users\gaura\.wslconfig`: 3 GB memory, two processors, 1 GB swap at `D:\DockerDesktop\wsl-swap.vhdx`, and gradual automatic memory reclamation. A graceful Docker stop/WSL shutdown/start applied it; Linux reported approximately 3 GB RAM and 1 GB swap. This config affects all WSL2 distributions. Rollback is removal of this newly created configuration followed by a graceful restart. The Docker data disk itself remains on C:.

C: free space fluctuated from 6.25 GiB immediately before pruning to approximately 73 MiB, then 3.82 GiB; Windows' pagefile grew to approximately 16.74 GiB. Docker's data VHDX remains 36,176,920,576 bytes (33.69 GiB). The 15–20 GiB host-space target has **not** been reached. No positive net host-space recovery is claimed from the cache-prune figure. D: currently has approximately 25.34 GiB free.

The executed learner-container isolation probe passed non-root UID, seccomp, no-new-privileges, zero capabilities, no secrets/socket, read-only root filesystem, denied outbound network, and exact memory/CPU/PID limits. PostgreSQL migration rollback/re-upgrade, immutable evidence and 0027 consent/appeal guards passed. A separate synthetic dump/restore passed for all 57 tables, exact rows, schema-object counts and restored immutable submission guards. The strict mission matrix passed 102 definitions with zero failures. These results do not close full ranked edge-case acceptance or independent security review.

After these checks, PostgreSQL was gracefully stopped, Docker Desktop exited successfully, and WSL reported no running distributions. A compressed full data-disk backup **completed and passed full decompression/SHA-256 verification** at ignored `D:\PyLake\.test-tmp\docker-disk-backup-20261217`. It includes Docker Desktop settings. The stopped source was 35,897,999,360 bytes (33.433 GiB); compressed archive size is 18,437,542,383 bytes (17.171 GiB). Uncompressed SHA-256: `89fd46fbf5258ed8b062ebe4184e3eb9e6f4cd2117bedc033ef09a6330e0497e`. Source modification time remained unchanged during capture. This is byte-integrity verification, not a full VM restoration test.

Final measurement: C: **11,126,263,808 bytes (10.36 GiB)** free, D: **8,804,245,504 bytes (8.20 GiB)** free. Net C: increase relative to audit start is **2.605 GiB**, reflecting runtime/pagefile fluctuations as well as storage changes; do not attribute Docker's separate 24.52 GB cache figure to host recovery. The 15–20 GiB C: target remains unmet. D: cannot currently hold the Docker disk plus retained backup.

No VHDX compaction or migration has been executed. Docker/WSL are intentionally stopped with the backup matching the disk. The current shell has a non-elevated administrator token; disk compaction requires user intervention for elevation as well as explicit confirmation under the user's safety rules.

No production resources, source files, existing container definitions, persistent volumes, or WSL disks have been deleted. Reclaiming guest build cache may not immediately shrink the host VHDX; host free-space measurements must be reported separately from Docker's cache-reclamation figure.

## Next maintenance gate

The cache deletion approval does not authorize VHDX compaction. Once the full stopped-disk backup passes decompression/checksum verification, request explicit approval for offline compaction. The current non-elevated shell cannot perform the administrator-only disk operation. Keep Docker/WSL stopped and verify the selected file remains exactly `C:\Users\gaura\AppData\Local\Docker\wsl\disk\docker_data.vhdx` before using DiskPart's `select vdisk` and `compact vdisk`. Do not issue delete, clean, format, resize, detach of unrelated disks, or WSL unregister commands. Compaction may reclaim less than the guest cache figure; measure the actual result before claiming recovery or deciding whether D: can hold the supported migration and retained backup.

Microsoft documents compaction only for a detached or read-only attached dynamic virtual disk: [compact vdisk](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/compact-vdisk). Docker requires the VM to be fully stopped for a whole-disk backup: [Docker backup guidance](https://docs.docker.com/desktop/settings-and-maintenance/backup-and-restore/).

Prepared `scripts/compact-arena-docker-disk.ps1` for review. It requires administrator access, stopped Docker/WSL, a verified full-backup manifest for the exact disk path, and a fresh matching source SHA-256 before offering PowerShell's high-impact confirmation prompt. It invokes only `select vdisk`, `compact vdisk`, and `exit`, retains the DiskPart log, and reports observed sizes without assuming successful reclamation. Syntax parsing passed; the non-elevated `-WhatIf` check correctly stopped at the administrator guard without disk changes. Elevated compaction has **not** been tested or approved.

After approval, the manual administrator command is:

```powershell
& 'D:\PyLake\scripts\compact-arena-docker-disk.ps1' -BackupDirectory 'D:\PyLake\.test-tmp\docker-disk-backup-20261217'
```

Keep Docker/WSL stopped until this operation is approved and completed, or explicitly choose to postpone compaction and resume Docker. After restarting Docker, recheck every original volume/container and database health before resuming the staging worker.
