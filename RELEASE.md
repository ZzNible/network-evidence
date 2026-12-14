# Release status

## v1.4.0 source-only candidate (unsigned, not released)

An **unsigned source-only v1.4.0 candidate** was prepared on 14 December 2026.
It has no tag, GitHub Release or announcement. Public
[v1.3.0](https://github.com/ZzNible/network-evidence/releases/tag/v1.3.0),
described below, remains the current release.

- **Scope.** Builds on the v1.3.0 source and adds read-only PoDA observation
  summaries in `@nec/lens`, with a synthetic offline example in
  [docs/PODA.md](docs/PODA.md). Lens source provenance is recorded in
  [FREEZE_MANIFEST.md](FREEZE_MANIFEST.md).
- **Nonclaims.** No owner signature is claimed for this candidate. No npm
  publication, OCI image, hosted MCP service, MCP Registry update or on-chain
  action is part of it. A PoDA summary does not establish data availability,
  publication, inclusion or finality, and it is not a native PoDA receipt.

## Current signed source release — v1.3.0 (24 November 2026)

[Network Evidence v1.3.0](https://github.com/ZzNible/network-evidence/releases/tag/v1.3.0)
is the current **owner-signed, source-only** release (GitHub Release ID
`457381244`, published 24 November 2026). The *annotated* Git tag object
`18a5d7f3616d6603dbb1334e24dc3a9a0719ae7d` peels to exact source
commit `48576823a5af175c0bd7b16b565c4339ba9f8785`, Git tree
`6bc5bd805312c32c132e15c2c8d4e37f786abb8a`.

The release contains **four** assets: `network-evidence-v1.3.0-source.tar`
(SHA256 `d54375b926ddb969656735d5a1552656228db66960637020079c670b0edd339f`),
`NE-v1.3.0-owner-source-attestation.txt` (SHA256
`5aba8f36de2d43b6c99adacf3cce5d86681d209b20682d3fdae0eb5e86cefea0`),
its detached ED25519 signature (SHA256
`87b428e5cb53cb7bb1416e36c21af8105e3137ca1228401567110724bcbd05d1`),
and `SHA256SUMS` (SHA256
`b50256b2ec833eaaa9424fef18bf6a252c95fc283e935d5757f112f78db8b60c`).
Root `package-lock.json` SHA256 is
`08a20e7ffb758d9bd52ccd4a444f30ef596f9505d3892ea9dc15a2b4b4bda7ca`.
The owner reported clean download/replay, byte comparison and
`ssh-keygen -Y verify` against the previously authenticated `ne-owner`
SSH public key; GitHub REST independently reported all four asset digests
and tag-to-commit binding. Independently authenticate the owner's signing
public key out of band; GitHub co-location is not an authentication root.

Release scope: **NE Core + Hub + Lens + read-only local MCP + generic multichain
NE Maps**, including Lens/Trail and historical zkSYS Genesis testnet replay.
The historical MOCK proof is not cryptographically verified finality; neither
MCP hosting nor live blockchain settlement is established by this release.
**No npm, OCI, public hosted service, MCP Registry update or on-chain action.**
The source qualification includes exact-product CI, Chromium QA, and native
macOS Safari WebDriver 6/6; **no independent external beta report** was
received. See [source-only closeout](docs/release/NE_SUITE_V1_SOURCE_CLOSEOUT_20261124.md).

## Prior signed source release — v1.2.1 (13 November 2026)

## NE Suite v1 source-only closeout — 24 November 2026

The public `main` branch integrates Core, Hub, Lens, local MCP and the
generic/multichain NE Maps case viewer, including Lens and Trail. The product
source was merged in [PR #13](https://github.com/ZzNible/network-evidence/pull/13)
at `2ce1bd46c8cab20c2c620613d49032702f2ccaaa`; documentation-only
[PR #14](https://github.com/ZzNible/network-evidence/pull/14) followed.
Exact-source candidate CI and native macOS Safari **6/6** have been checked.
The owner accepts closing the source-only milestone **without independent
beta reports**: zero were observed, and independent novice/agent-client QA
is **not claimed**. See the [dated, source-bound closeout](docs/release/NE_SUITE_V1_SOURCE_CLOSEOUT_20261124.md)
for the complete evidence and limits.

**Historical closeout checkpoint:** source completion preceded the separately
owner-signed and published `v1.3.0` GitHub Release described above. The earlier
`v1.2.1` archive remains immutable and does not contain the newer NE Maps UI.
Neither source publication includes npm/OCI/registry packages or hosted services.

[v1.2.1](https://github.com/ZzNible/network-evidence/releases/tag/v1.2.1) is a prior **source-only** release. Exact commit `7d8a9730a26ebd89a1ba2c4e2222a78bc76f5d9a`; Git tree `56cf0559ccb9c8e2fcfac2361285f0c80d68d27d`. Hono is locked at `4.13.18`, and the update includes the [first-evidence quickstart](docs/START_HERE.md). The release includes a deterministic source archive and an owner-signed SSH source statement. **No npm, hosted MCP service or registry update** is part of v1.2.1. Earlier snapshots below are historical.

## Prior signed source release — v1.2.0 (13 November 2026)

As verified on 13 November 2026, the public **source-only** GitHub Release was [Network Evidence Suite v1.2.0](https://github.com/ZzNible/network-evidence/releases/tag/v1.2.0), exact commit `272856c94514f1579c0f77f8a301a46f73049561`, source tree `f4e4da5e50ddbdb837428b6ce5c571b67a9991d6`. The release includes a deterministic source archive and an owner-authenticated SSH source statement; no npm package, hosted MCP/Maps service, wallet transaction or deployment is released. A moderate transitive Hono advisory was disclosed. Do not treat this source as a hardened Internet-facing MCP service.

**This file retains dated historical checkpoints below.** Any statements that v1.1.0 was the latest release, or that NE Suite v1 was not yet published, describe the *date of those checkpoints*, not today's publication status. The independently signed security-patch source was later published as `v1.2.1`, without modifying the immutable `v1.2.0` tag. See [Start here](docs/START_HERE.md) for a credential-free local test.

## Historical public v1.1.0 and pre-publication checkpoints (archived)

This file describes the **historical public v1.1.0 source release**,
the separate **unpublished NE Suite v1 source candidate** and earlier
independent MCP Cloud Run services. It is documentation only; it neither
performs nor authorizes any tag, GitHub Release, npm publication or deployment.
The historical inventory below does not describe a deployed NE Suite v1.

```text
LATEST_PUBLIC_RELEASE     = v1.1.0  (annotated tag; peeled commit de3ee11d08d22d2791d8b5acfe17c2e61df23e81; published 2026-10-08)
HISTORICAL_PUBLIC_RELEASE = v1.0.0  (annotated tag; peeled commit d3827f9b42084bf893e8d93faa0fb905fa339155; immutable)
RUNTIME_AUTHORITY         = ed5273b2e28cf7438dcdade0a2d48a08ffa7f9ef  (runtime/product authority; BEFORE + Discovery complete)
V1_1_0_TAG_OBJECT         = 62044f78851260d6af8bc5e8dffd6d8bace46d15
NPM_PUBLICATION           = NO  (every package manifest is "private": true)
V1_1_0_RELEASE_DEPLOYMENT = NONE  (source-only release, not later beta services)
TARGET_CORE_MUTATIONS     = 0
```

`v1.1.0` is the latest public source release: an annotated Git tag and GitHub
Release published on 2026-10-08. Its tag peels exactly to
`de3ee11d08d22d2791d8b5acfe17c2e61df23e81`. The release source commit is the
runtime authority above plus the independently reviewed documentation-only
release alignment; its source, tests, fixtures, package manifests and lockfile
are byte-identical to `ed5273b`.

`v1.0.0` remains an immutable historical release at
`d3827f9b42084bf893e8d93faa0fb905fa339155`. Earlier tags (`v0.1.0` –
`v0.4.0`) are also historical; `FREEZE_MANIFEST.md` records the `v0.1.0`
release and the provenance of the imported frozen package trees.

The v1.1 integrability target was published as `v1.1.0`. That **source-only
release** shipped neither an npm package nor a hosted executable. Separately
operated Cloud Run preview/beta services have historical observations in
`docs/distribution/MCP_BASE_SOLANA_PUBLIC_BETA_QUICKSTART.md`; their current
revisions and availability are not established by the historical source tag.

## NE Suite v1 — historical private documentation checkpoint (11 November 2026, Europe/Brussels)

At the 2026-11-11 Europe/Brussels private documentation checkpoint, a locally sanitized
six-tool integrated source candidate existed and had not been publicly released.
For any **subsequent** publication, consult
[GitHub Releases](https://github.com/ZzNible/network-evidence/releases);
this dated record is not a live release-status announcement. The separate
historical Cloud Run beta, MCP Registry entry and source tag are different
products/versions and are not upgraded by this candidate. Every final release
requires independently reproduced and authenticated exact-source evidence,
the owner's privacy/IP/disclosure approval, and a separate owner publication
GO for the exact final commit. The internal approval draft was
intentionally withheld from candidate history. **Never fast-forward private
development history to public Git.** See `docs/release/REPRODUCTION.md` for
qualification steps, not permission to publish.

## NE Suite v1 — real-action qualification (12 November 2026)

A real Base Sepolia EIP-3009 testnet action has now been assessed through
the existing local Core -> Hub -> Lens -> generic NE Maps pipeline.
The exact transaction, scope and limitations are recorded in
[the source behavior contract](docs/distribution/MCP_PUBLIC_CONTRACT.md).
Older offline BEFORE fixtures remain **simulated**. No current hosted MCP
or independent economic settlement/finality is demonstrated.

**At the 12 November checkpoint, this was an unpublished source-only candidate**; the exact source was subsequently published as v1.2.0 on 13 November 2026.
Any source commit change requires fresh integrity identifiers and
qualification. Publication, owner signing, tag, deployment and Registry
registration remain unapproved and are not performed by this document.

## Release documentation


- [docs/release/REPRODUCTION.md](docs/release/REPRODUCTION.md) — clean-machine
  reproduction steps and expected deterministic outputs.
- [docs/release/DEPENDENCY_ADVISORIES.md](docs/release/DEPENDENCY_ADVISORIES.md)
  — host-observed `npm audit` results and their classification.
- [docs/INTEGRABILITY_V1_1.md](docs/INTEGRABILITY_V1_1.md) — Hub/Lens/Maps
  contracts, BEFORE + Discovery completion summary and Definition of Done.
- [SECURITY_BOUNDARIES.md](SECURITY_BOUNDARIES.md) — evidence boundaries and
  the public/private boundary.
- [FREEZE_MANIFEST.md](FREEZE_MANIFEST.md) — source provenance of the frozen
  package trees and the `v0.1.0` release record.

## Package and version inventory

Host-observed from `packages/*/package.json` at the runtime authority. The
tree column is `git rev-parse ed5273b:<path>`; the last column compares it
with the same path at `v1.0.0`.

| Package | Manifest | Version | `private` | Tree at `ed5273b` | vs `v1.0.0` |
| --- | --- | --- | --- | --- | --- |
| `nec-monorepo` (workspace root) | `package.json` | none declared | `true` | — | scripts added |
| `@nec/core` | `packages/core/package.json` | `0.1.0` | `true` | `b8ed923c9f43d17365f224e3f03f3df3135c5e87` | identical |
| `@nec/resolver-evm` | `packages/resolver-evm/package.json` | `0.1.0` | `true` | `52ab4f567c0be829bf078e7ad34975a7b7d874ab` | identical |
| `@nec/adapter-x402` | `packages/adapter-x402/package.json` | `0.1.0` | `true` | `1564b2858621dbefdbb1862c1b398a827bb7d45f` | identical |
| `@nec/resolver-opstack` | `packages/resolver-opstack/package.json` | `0.1.0` | `true` | `98df0a31ba509e5b18ea5fac9d70c9ad0bf6015d` | changed (Base BEFORE) |
| `@nec/adapter-erc4337` | `packages/adapter-erc4337/package.json` | `0.1.0` | `true` | `e3e4bae3bbd0db734efa8af54bfe273ec28f471b` | identical |
| `@nec/resolver-solana` | `packages/resolver-solana/package.json` | `0.1.0` | `true` | `a79ea5429145c83a7210f0018af6ff76d8c65afa` | changed (Solana BEFORE) |
| `@nec/adapter-x402-svm` | `packages/adapter-x402-svm/package.json` | `0.1.0` | `true` | `784b7bb28af7c0a0b6aca68d4b20d2a39e899a99` | identical |
| `@nec/resolver-zksys` | `packages/resolver-zksys/package.json` | `0.1.0` | `true` | `63bda66bd957cc15ffc1ea228f2614c6031d0fee` | identical |
| `@nec/hub` | `packages/hub/package.json` | `0.1.0` | `true` | `e2ac42f0e2b839483fc18c4ceef36ae5e33e6c86` | new |
| `@nec/lens` | `packages/lens/package.json` | `0.1.0` | `true` | `b38a30c15666f4012fe6efac23b5b0d13aebcf0c` | new |
| `@nec/discovery` | `packages/discovery/package.json` | `0.1.0` | `true` | `00304e4d450ccbd98c9f31f3f5b74bd576453f28` | new |

Package manifest versions are workspace metadata. They are not npm
publications and do not by themselves name a public release; the public
release identity is the Git tag. A package reporting `0.1.0` here is not
asserted to be byte-identical to its content at the `v0.1.0` tag;
`FREEZE_MANIFEST.md` records the package-tree provenance of imported trees.

Third-party runtime dependencies declared by the packages (resolved versions
from `package-lock.json`, lockfile version 3):

| Dependency | Declared by | Range | Locked |
| --- | --- | --- | --- |
| `viem` | `@nec/resolver-evm` | `^2.21.0` | `2.55.19` |
| `@noble/curves` | `@nec/adapter-x402-svm` | `1.9.1` | `1.9.1` |

`@nec/core` has no runtime dependencies. `@nec/hub`, `@nec/lens` and
`@nec/discovery` depend only on workspace-internal `@nec/*` packages, as do
all other `@nec/*` dependencies. Since `v1.0.0` the lockfile only adds the
three new workspace package links; the third-party graph is unchanged.

Root development dependencies (test/typecheck/demo toolchain only):

| Dependency | Range | Locked |
| --- | --- | --- |
| `vite` | `^6.4.3` | `6.4.3` |
| `vitest` | `^4.1.11` | `4.1.11` |
| `typescript` | `^5.5.0` | `5.9.3` |
| `tsx` | `^4.23.0` | `4.23.12` |
| `@types/node` | `^20.14.0` | `20.19.43` |

## Release artifacts

The release artifact of this repository is the **Git source tree** at the
recorded commit. There is no npm tarball, container image, hosted site or
binary.

Explicit artifacts contained in the source tree:

| Artifact | Path | Integrity reference |
| --- | --- | --- |
| Workspace packages (TypeScript source, consumed via workspace `exports`) | `packages/*/` | Git tree SHAs above; imported frozen trees in `FREEZE_MANIFEST.md` |
| Locked dependency graph | `package-lock.json` | Lockfile `integrity` fields |
| Core -> Hub -> Lens F2 demo (frozen `v1.0.0` export) | `examples/core-hub-lens/` | `EXPORT_SHA256SUMS.txt`; CLI output SHA-256 in `EXPECTED_OUTPUT.sha256` |
| F2 public replay fixture | `packages/adapter-erc4337/test/fixtures/base-sepolia-external-v06-userop.json` | SHA-256 `37f7da5719220a16a2841a08360eff4738aab9bbc4873dcbf79307847f4131a3` |
| Synthetic/local integrability proof | `examples/integrability-fixture/` | `data/SHA256SUMS`; checked by `npm run demo:integrability` |
| F1/F2/F3 historical compatibility | `examples/historical-compat/` | `AUTHORITY_SHA256SUMS`; `data/SHA256SUMS`; checked by `npm run demo:historical-compat` |
| NE Maps atlas (static, local only) | `examples/ne-maps/` | `data/CASES.sha256` (frozen legacy export); `data/COLLECTION.sha256` (4-case collection, checked by `npm run maps:collection`) |
| Discovery demo (deterministic, offline) | `examples/discovery/` | CLI stdout SHA-256 in `EXPECTED_STDOUT.sha256` |
| License | `LICENSE` | Apache-2.0 |

Expected digests used for reproduction are listed in
[docs/release/REPRODUCTION.md](docs/release/REPRODUCTION.md).

## Open items

The historical `v1.1.0` source release is published. The separate
NE Suite v1 candidate is **not** published, tagged, registered or deployed
as a new public product. All workspace manifests remain `"private": true`.
Future source publication, npm packaging, cloud deployment and registry update
each require explicit, separately scoped owner authorization.
