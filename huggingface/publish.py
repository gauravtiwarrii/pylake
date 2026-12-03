#!/usr/bin/env python3
"""Publish the versioned PyLake demos, datasets, and organization card."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from huggingface_hub import HfApi


ROOT = Path(__file__).resolve().parent
REPOSITORIES = {
    "spaces": [
        ("Pylake/PyLake", "space", ROOT / "spaces" / "PyLake", "static"),
        ("Pylake/Engineering-Arena", "space", ROOT / "spaces" / "Engineering-Arena", "static"),
        ("Pylake/Autopilot", "space", ROOT / "spaces" / "Autopilot", "static"),
    ],
    "datasets": [
        ("Pylake/Synthetic-Data-Engineering", "dataset", ROOT / "datasets" / "Synthetic-Data-Engineering", None),
        ("Pylake/Engineering-Arena-Benchmark", "dataset", ROOT / "datasets" / "Engineering-Arena-Benchmark", None),
        ("Pylake/Data-Quality-Benchmark", "dataset", ROOT / "datasets" / "Data-Quality-Benchmark", None),
        ("Pylake/SQL-Challenges", "dataset", ROOT / "datasets" / "SQL-Challenges", None),
    ],
    "organization": [
        ("Pylake/README", "space", ROOT / "organization", "static"),
    ],
}
IGNORE_PATTERNS = [
    "node_modules/**",
    "dist/**",
    "**/node_modules/**",
    "**/dist/**",
    "**/__pycache__/**",
    "*.pyc",
]
IGNORE_COPY_PATTERNS = shutil.ignore_patterns("node_modules", "dist", "__pycache__", "*.pyc")
NPM = "npm.cmd" if os.name == "nt" else "npm"


def publish(target: str, dry_run: bool = False, build_spaces: bool = True) -> None:
    api = HfApi()
    groups = ("spaces", "datasets", "organization") if target == "all" else (target,)
    repositories = [
        repository
        for group in groups
        for repository in REPOSITORIES[group]
    ]
    if build_spaces and not dry_run and "spaces" in groups:
        for _, _, folder_path, _ in REPOSITORIES["spaces"]:
            if not (folder_path / "node_modules").is_dir():
                subprocess.run([NPM, "ci"], cwd=folder_path, check=True)
            subprocess.run([NPM, "test", "--if-present"], cwd=folder_path, check=True)
            subprocess.run([NPM, "run", "build"], cwd=folder_path, check=True)

    for repo_id, repo_type, folder_path, space_sdk in repositories:
        if not folder_path.is_dir():
            raise FileNotFoundError(f"Publishing source directory does not exist: {folder_path}")
        print(f"{'Would publish' if dry_run else 'Publishing'} {repo_type} {repo_id} from {folder_path.relative_to(ROOT)}")
        if dry_run:
            continue

        create_kwargs = {
            "repo_id": repo_id,
            "repo_type": repo_type,
            "private": False,
            "exist_ok": True,
        }
        if space_sdk:
            create_kwargs["space_sdk"] = space_sdk
        api.create_repo(**create_kwargs)
        repository_info = api.repo_info(repo_id=repo_id, repo_type=repo_type)
        if getattr(repository_info, "private", False):
            raise RuntimeError(f"Refusing to publish to private repository {repo_id}; make it public first.")
        if repo_id in {entry[0] for entry in REPOSITORIES["spaces"]}:
            build_folder = folder_path / "dist"
            if not (build_folder / "index.html").is_file():
                raise FileNotFoundError(f"Static Space build output is missing: {build_folder / 'index.html'}")
            with tempfile.TemporaryDirectory(prefix="pylake-hf-space-") as temporary:
                staging = Path(temporary)
                shutil.copytree(folder_path, staging, dirs_exist_ok=True, ignore=IGNORE_COPY_PATTERNS)
                shutil.copytree(build_folder, staging, dirs_exist_ok=True)
                api.upload_folder(
                    repo_id=repo_id,
                    repo_type=repo_type,
                    folder_path=str(staging),
                    ignore_patterns=IGNORE_PATTERNS,
                    commit_message="Publish prebuilt Static Space",
                )
        else:
            api.upload_folder(
                repo_id=repo_id,
                repo_type=repo_type,
                folder_path=str(folder_path),
                ignore_patterns=IGNORE_PATTERNS,
                commit_message="Publish PyLake Hugging Face release",
            )
        if repo_id == "Pylake/README":
            logo_path = ROOT.parent / "frontend" / "public" / "pylake-logo.png"
            if not logo_path.is_file():
                raise FileNotFoundError(f"Organization card logo not found: {logo_path}")
            api.upload_file(
                path_or_fileobj=str(logo_path),
                path_in_repo="logo.png",
                repo_id=repo_id,
                repo_type=repo_type,
                commit_message="Add PyLake organization card logo",
            )
        print(f"Published https://huggingface.co/{'spaces/' if repo_type == 'space' else 'datasets/'}{repo_id}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=(*REPOSITORIES, "all"), default="all")
    parser.add_argument("--dry-run", action="store_true", help="List repositories without using the Hub API.")
    parser.add_argument("--skip-build", action="store_true", help="Reuse already-tested local Space build output.")
    args = parser.parse_args()
    publish(args.target, args.dry_run, build_spaces=not args.skip_build)


if __name__ == "__main__":
    main()
