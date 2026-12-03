# Hugging Face demos and datasets

PyLake's Hugging Face presence is a set of free-tier Static Spaces and public,
synthetic datasets. The Spaces are standalone browser demos: they do not
connect to a PyLake workspace, upload local files, or call an LLM. Autopilot
and Copilot examples are deterministic previews, not live backend features.
Use synthetic or non-sensitive data in the demos.

## Workspace dataset connector

The authenticated Data Explorer can search, preview, and import public
Hugging Face datasets:

- Search, preview, and file-list requests require workspace membership.
- Import requires the `EDITOR` role or higher.
- Only public, ungated repositories are supported. The connector does not use
  an HF token or request access to private/gated datasets.
- Previews return at most 20 rows; the UI requests 10. Only CSV, JSON, Parquet,
  and XLSX files can be imported. The file picker lists at most 50 supported
  files per repository.
- Imports are pinned to the repository commit returned by the Hub metadata API,
  constrained by the configured upload-size limit, and use the existing PyLake
  file validation and ingestion flow. Redirects are restricted to HTTPS
  Hugging Face download hosts.
- The source URL, file path, commit, and declared license are recorded in the
  dataset description. A missing license is recorded as undeclared; importing
  data does not grant redistribution rights.
- Import runs synchronously. The UI shows an indeterminate activity indicator
  while the server downloads and validates the file; the backend does not report
  byte-level transfer progress.

API routes (all require a signed-in user):

```text
GET  /api/v1/workspaces/{workspace_id}/datasets/huggingface/search?search=...
GET  /api/v1/workspaces/{workspace_id}/datasets/huggingface/files?repo_id=owner/name
GET  /api/v1/workspaces/{workspace_id}/datasets/huggingface/preview?repo_id=owner/name
POST /api/v1/workspaces/{workspace_id}/datasets/huggingface/import
```

## Publishing

`huggingface/publish.py` builds the three demo apps locally and publishes the
Spaces, datasets, or organization card. The compiled Space output is uploaded
as static assets; Hugging Face does not run a remote build. This avoids
requiring account credits for build jobs. It uses the `huggingface_hub` Python
SDK and can be run locally after `hf auth login`:

```powershell
python -m pip install huggingface_hub
hf auth login
python huggingface\publish.py --target all
```

The GitHub Actions workflow `.github/workflows/publish-huggingface.yml` runs the
dataset tests and Space builds, scans the repository for secrets, then publishes
on a manual dispatch or a published GitHub release. Configure the repository
secret `HF_TOKEN` with permission to write public repositories in the PyLake
organization. Do not put the token in source files or command-line arguments.
The deployment workflow never reads application environment files.

To roll back a bad deployment, revert the source change, then run the workflow
again to publish the previous version. The script updates only the configured
PyLake repositories and does not delete repositories or files outside its
upload scope.
