# @nec/lens

Minimal public Lens runtime for Network Evidence Suite v1.1 integrability.

Public surfaces:

```ts
validateLensCaseV01(value)
buildLensCaseFromHubV01(input)
projectLensBrowserSafeV01(caseValue)
validateLensBrowserSafeCaseV01(browserValue)
serializeLensCaseV01(caseValue)
serializeLensBrowserSafeV01(browserValue)
buildLensCaseFromPodaObservationV01(...)
summarizeLensPodaObservationV01(input, primitives)
serializeLensPodaSummaryV01(summary)
```

`buildLensCaseFromHubV01` is mechanical. It copies a Core Network Evidence
verdict only when Core supplied one, preserves the exact Core evidence bases,
and does not manufacture a verdict for not-applicable/unknown dimensions or
observed effects. There is no global case verdict, confidence/trust score,
policy decision, wallet/signing/submission authority, settlement inference, or
finality inference.

Data-binding statement (presentation only; schema unchanged). Lens never copies
dimension `metadata`. The `network.dataBinding` statement is the verbatim source
proposition `The acquired receipt binds to the requested subject transaction id.`
only when the Core-validated result has `resolver.id = resolver-evm-generic`,
`resolver.version = 0.1.0`, an `eip155:` transaction subject, an applicable
`supported`/`contradicted`/`insufficient` dataBinding verdict, and dimension
metadata exactly `{ proposition: <that text> }` (compared to a Lens constant,
never forwarded). That row carries a narrow-subject caveat (not the full action,
transfer amount, accounts, calldata, authorization, policy, settlement or
finality) and either a one-source caveat (every cited EvidenceRef is `evm_rpc`
with one identical `sourceId` and one explicit identical `independenceGroup`) or
a statement that independent corroboration is not established. Every other
dataBinding row with a verdict (other resolvers, other or extra metadata,
`ambiguous`) keeps the prior generic statement plus an explicit caveat that
source proposition metadata is withheld. Rows without a verdict are unchanged.
Core verdict, basis, evidence and digests are copied unchanged.

The generic runtime stores Core result identity in `coreResultPreservation`.
Its subject is a wire-safe projection: Core `blockNumber: bigint`, when present,
is represented as canonical decimal text so Lens-owned JSON is serializable.
The historical F1 `networkEvidence` field is not repurposed.

Browser projection is an explicit nested allowlist: raw locators and artifact
digests are withheld, source-native `value` payloads and assessment `inputRefs`
are omitted, unknown nested fields are not copied, and full observed effects,
warning bodies and conflict bodies are replaced by identifiers/codes.

Serialization uses `hub-json-sorted-keys/v0.1`, compatible with the reviewed Hub
sorted-key algorithm on its valid domain but with a stricter JSON-safe input
boundary (plain enumerable data only; no bigint, accessors, symbols, sparse
arrays, non-finite/-0 numbers, cycles or unpaired surrogates). The 8 MiB output
budget is enforced incrementally while serializing, before unbounded aggregate
output can accumulate.

PoDA (DA-C) summary. `summarizeLensPodaObservationV01(input, primitives)` runs
the trusted `buildLensCaseFromPodaObservationV01` importer and returns a frozen,
allowlisted summary that keeps three phases separate: `reportedPresence`
(POST, the source's own historical claim), `observedRetrieval` (GET, with
`retrieved`, `not_retrieved` = failed attempt, or `not_observed`) and
`contentBinding` (`match` / `mismatch`, or `not_evaluated`). Only
`contentBinding.status` is computed locally, over the bytes under the declared
transport decoding. Blake2s-256 uses native Node `crypto` `createHash`. The
caller supplies the Ethereum Keccak-256 function, which is checked against fixed
vectors whichever family the input declares. `evaluatedAt` comes from the
caller's `createdAt`. `retrievedAt` is also set for failed attempts, so check the
`observedRetrieval` status before treating it as a successful retrieval time.
The subject digest, source ids, locators, bodies and bytes are never included.
This is not a blanket privacy guarantee. `caseId` and `authorizedSubjectRef` are
caller-approved identifiers passed through unchanged and must be opaque values.
`serializeLensPodaSummaryV01` emits sorted-key JSON and accepts only summaries
returned by the summarizer, never deserialized or hand-built ones. Nothing in it
establishes publication, current availability, settlement or finality, and it
grants no entitlement to replay captures.

```ts
import { serializeLensPodaSummaryV01, summarizeLensPodaObservationV01 } from "@nec/lens";

// `input`: a lens-poda-observation-input/v0.1 record (synthetic in tests);
// `keccak256`: an Ethereum Keccak-256 primitive (checked against fixed vectors).
const summary = summarizeLensPodaObservationV01(input, { ethereumKeccak256: keccak256 });
summary.contentBinding.status; // "match" | "mismatch" | "not_evaluated"
const json = serializeLensPodaSummaryV01(summary); // stable for repeat inputs
```

`TARGET_CORE_MUTATIONS = 0`.
