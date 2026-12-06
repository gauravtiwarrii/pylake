# Development seccomp profile provenance

`seccomp-moby-docker-v29.9.3.json` is the unmodified default seccomp JSON
vendored by Moby in its signed `docker-v29.9.3` release:

https://github.com/moby/moby/blob/docker-v29.9.3/vendor/github.com/moby/profiles/seccomp/default.json

Moby vendors `github.com/moby/profiles/seccomp` version `v0.2.4` in that
release. The file is byte-identical to the signed upstream
`seccomp/v0.2.4` tag:

https://github.com/moby/profiles/blob/seccomp/v0.2.4/seccomp/default.json

SHA-256: `785b2429264afba4d594320337cb17f144f3c7d51585f9805eef72e28f4f9334`

The profile defaults to `SCMP_ACT_ERRNO`; 36 allow rules include capability
conditions for administrative syscalls. Arena also drops every capability,
runs as UID/GID 65532, denies network access, and uses a read-only root.
The real-container m060 test checks active seccomp mode, zero effective
capabilities, and the other isolation limits.

This file is for reproducible **development verification**. It is not a
production security approval. Production still requires independent image and
profile review, a dedicated worker host, and the documented release gates.

The upstream Moby profile is distributed under Apache-2.0. Its license is
copied as `LICENSE-moby-profiles.txt`.
