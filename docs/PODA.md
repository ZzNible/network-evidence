# PoDA observation summaries

This guide covers the read-only PoDA observation summary in `@nec/lens`. It
applies only to an extracted, unsigned v1.4.0 source-only candidate tree. That
candidate is not a public release, and public
[v1.3.0](https://github.com/ZzNible/network-evidence/releases/tag/v1.3.0)
remains current. An existing public clone or the v1.3.0 release source does not
contain these exports, so the example below fails there.

## Prerequisites

- Node.js 22.23.2 and npm 10.9.8.
- Run `npm ci` once in the root of the extracted candidate tree. An offline
  `npm ci` works only when the local npm cache already holds every locked
  package.
- Run the example from that same root. It uses workspace packages only. Every
  package keeps `private` set to true and nothing is published to npm.

## Synthetic offline example

```sh
./node_modules/.bin/tsx --eval '
import * as lens from "@nec/lens"
import { keccak256 } from "@nec/adapter-erc4337"
import { createHash } from "node:crypto"
const now = "2026-12-14T00:00:00.000Z"
const bytes = Buffer.from("abc")
const digest = createHash("blake2s256").update(bytes).digest("hex")
const source = { sourceId: "synthetic-source", scheme: "https" }
const subject = { digestFamily: "blake2s-256", digest }
for (const body of [bytes, Buffer.from("different")]) {
  const input = {
    schemaVersion: lens.LENS_PODA_OBSERVATION_INPUT_VERSION,
    caseId: "consumerC",
    namespace: "nec.example",
    createdAt: now,
    subject,
    source,
    retrieval: {
      request: { ...source, ...subject, method: "GET" },
      response: { httpStatus: 200, transportEncoding: "base64", body: body.toString("base64") },
      retrievedAt: now
    }
  }
  console.log(lens.serializeLensPodaSummaryV01(lens.summarizeLensPodaObservationV01(input, { ethereumKeccak256: keccak256 })))
}
'
```

The command prints two serialized summaries, one per body.

| Run | Body | `reportedPresence.status` | `observedRetrieval.status` | `contentBinding.status` |
| --- | --- | --- | --- | --- |
| 1 | `abc` | `not_observed` | `retrieved` | `match` |
| 2 | `different` | `not_observed` | `retrieved` | `mismatch` |

The first body hashes to the requested BLAKE2s-256 digest, so the binding
matches. The second body is a successful retrieval of different bytes, so the
binding is a mismatch. The example supplies no presence report, and
`not_observed` is not evidence of absence.

## What the summary does not establish

- **No network.** The summarizer performs no network I/O. The source, digest,
  request, response and bodies above are synthetic caller input.
- **Separate questions.** A failed retrieval, a content mismatch, missing
  publication, inclusion and finality are distinct outcomes. A failed retrieval
  does not show that data was never published. A retrieved and matching body
  does not show publication, inclusion in a block or batch, or finality.
- **No native receipt.** The summary is not a native PoDA receipt or proof and
  does not verify one.
- **Caller identifiers.** The serialized summary exposes `caseId` and
  `authorizedSubjectRef` unchanged (`null` if absent). They must be
  caller-approved opaque identifiers; the summary gives no blanket privacy
  guarantee for them. `namespace` and `sourceId` are omitted from the
  serialized summary. `retrievedAt` may record a failed retrieval attempt, and
  `evaluatedAt` is taken from `createdAt`.
- **Caller-supplied timestamps.** `createdAt` and `retrievedAt` come from the
  caller. They are not clock readings or attested times.
- **Hashing supplied by the caller.** Keccak-256 is passed in from
  `@nec/adapter-erc4337` and BLAKE2s-256 comes from `node:crypto`.
- **Local workspace only.** There is no npm package and no hosted MCP service
  for this feature.
