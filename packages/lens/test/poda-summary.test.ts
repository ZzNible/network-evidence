import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

// Consumer view: only the public package entry point.
import {
  LENS_PODA_SUMMARY_VERSION,
  serializeLensPodaSummaryV01,
  summarizeLensPodaObservationV01,
} from "@nec/lens";
import type { BuildLensCaseFromPodaObservationInputV01, LensPodaSummaryV01 } from "@nec/lens";
// The pinned, existing dependency-free Ethereum Keccak-256 helper (no new dependency).
import { keccak256 as pinnedKeccak256 } from "../../adapter-x402/src/keccak.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
type Family = "blake2s-256" | "keccak-256";

// Synthetic inputs only. The marker must never reach serialized JSON or error text.
const MARKER = "zz-private-marker-5e7a";
const SOURCE_ID = `poda-src.${MARKER}`;
const LOCATOR_BASE = `https://${MARKER}.invalid`;
const PRESENCE_BODY = '{"indexed":true}';

const BLAKE2S_ABC = "508c5e8c327c14e2e1a72ba34eeb452f37458b209ed63a294d999b4c86675982"; // RFC 7693 Appendix B
const KECCAK_ABC = "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45";
const KECCAK_TRANSFER = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"; // ERC-20 Transfer topic0
const SHA3_ABC = createHash("sha3-256").update("abc").digest("hex");
const SHA256_ABC = createHash("sha256").update("abc").digest("hex");
const ALL_DIGESTS = [BLAKE2S_ABC, KECCAK_ABC, KECCAK_TRANSFER, SHA3_ABC, SHA256_ABC];

const PRIMITIVES = { ethereumKeccak256: pinnedKeccak256 };
const TIMES = {
  observedAt: "2026-12-01T10:00:00.000Z",
  retrievedAt: "2026-12-01T10:05:00.000Z",
  createdAt: "2026-12-08T00:00:00.000Z",
};
const DOES_NOT_ESTABLISH = [
  "matching_digest_from_presence",
  "matching_digest_from_receipt",
  "publication",
  "current_availability",
  "batch_linkage",
  "settlement",
  "finality",
];

const encode = (encoding: "hex" | "base64", bytes: Uint8Array): string =>
  encoding === "hex" ? `0x${Buffer.from(bytes).toString("hex")}` : Buffer.from(bytes).toString("base64");
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

function requestRecord(method: "POST" | "GET", family: Family, digest: string): Loose {
  return {
    method,
    scheme: "https",
    sourceId: SOURCE_ID,
    digestFamily: family,
    digest,
    locator: `${LOCATOR_BASE}/${method === "POST" ? "index" : "blob"}/${digest}`,
  };
}

function podaInput(family: Family, digest: string, encoding: "hex" | "base64", payload: Uint8Array): Loose {
  return {
    schemaVersion: "lens-poda-observation-input/v0.1",
    caseId: `synthetic-summary-${family}`,
    namespace: "nec.lens.poda.synthetic",
    createdAt: TIMES.createdAt,
    subject: { digestFamily: family, digest, authorizedSubjectRef: `synthetic-subject-${family}` },
    source: { sourceId: SOURCE_ID, scheme: "https" },
    presence: {
      request: requestRecord("POST", family, digest),
      response: { httpStatus: 200, indexReport: "present", bodyText: PRESENCE_BODY },
      observedAt: TIMES.observedAt,
    },
    retrieval: {
      request: requestRecord("GET", family, digest),
      response: { httpStatus: 200, transportEncoding: encoding, body: encode(encoding, payload) },
      retrievedAt: TIMES.retrievedAt,
    },
  };
}

// The two synthetic positive Lens vectors (same as poda-observation.test.ts).
const POSITIVE = [
  { family: "blake2s-256" as const, digest: BLAKE2S_ABC, encoding: "base64" as const },
  { family: "keccak-256" as const, digest: KECCAK_ABC, encoding: "hex" as const },
];
const positive = (c: (typeof POSITIVE)[number]): Loose => podaInput(c.family, c.digest, c.encoding, utf8("abc"));

function summarize(input: Loose, primitives: Loose = PRIMITIVES): LensPodaSummaryV01 {
  return summarizeLensPodaObservationV01(input as BuildLensCaseFromPodaObservationInputV01, primitives);
}

function expectRejected(fn: () => unknown, pattern: RegExp): void {
  let message: string | undefined;
  try {
    fn();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  expect(message === undefined).toBe(false);
  expect((message ?? "").includes(MARKER)).toBe(false);
  for (const digest of ALL_DIGESTS) expect((message ?? "").includes(digest)).toBe(false);
  expect(pattern.test(message ?? "")).toBe(true);
}

function expectPrivateFree(json: string, input: Loose): void {
  expect(json.includes(MARKER)).toBe(false);
  expect(json.includes("https://")).toBe(false);
  expect(json.includes(PRESENCE_BODY)).toBe(false);
  for (const digest of ALL_DIGESTS) expect(json.includes(digest)).toBe(false);
  if (input.retrieval?.response?.body !== undefined) expect(json.includes(input.retrieval.response.body)).toBe(false);
}

function flipOneDecodedByte(input: Loose): Loose {
  const { transportEncoding, body } = input.retrieval.response;
  const bytes = transportEncoding === "hex" ? Buffer.from(body.slice(2), "hex") : Buffer.from(body, "base64");
  bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0x01;
  input.retrieval.response.body = encode(transportEncoding, new Uint8Array(bytes));
  return input;
}

describe("PoDA summary through the public @nec/lens entry point", () => {
  for (const c of POSITIVE) {
    it(`${c.family}: positive vector yields a separate-phase summary with a locally recomputed match`, () => {
      const input = positive(c);
      const summary = summarize(input);
      expect(summary).toEqual({
        schemaVersion: LENS_PODA_SUMMARY_VERSION,
        caseId: `synthetic-summary-${c.family}`,
        digestFamily: c.family,
        authorizedSubjectRef: `synthetic-subject-${c.family}`,
        reportedPresence: { status: "source_reported", value: "present", observedAt: TIMES.observedAt },
        observedRetrieval: { status: "retrieved", retrievedAt: TIMES.retrievedAt, decodedByteLength: 3 },
        contentBinding: { status: "match", computedOver: "decoded_bytes", evaluatedAt: TIMES.createdAt },
        doesNotEstablish: DOES_NOT_ESTABLISH,
      });
      expect(Object.isFrozen(summary)).toBe(true);
      expect(Object.isFrozen(summary.contentBinding)).toBe(true);

      const json = serializeLensPodaSummaryV01(summary);
      expect(serializeLensPodaSummaryV01(summarize(positive(c)))).toBe(json);
      expect(json.startsWith('{"authorizedSubjectRef":')).toBe(true);
      expect(Object.keys(JSON.parse(json))).toEqual([
        "authorizedSubjectRef", "caseId", "contentBinding", "digestFamily",
        "doesNotEstablish", "observedRetrieval", "reportedPresence", "schemaVersion",
      ]);
      expect(JSON.parse(json)).toEqual(summary);
      expectPrivateFree(json, input);
    });

    it(`${c.family}: flipping one decoded byte of a valid observation exposes a mismatch`, () => {
      const input = flipOneDecodedByte(positive(c));
      const summary = summarize(input);
      expect(summary.reportedPresence.value).toBe("present");
      expect(summary.observedRetrieval.status).toBe("retrieved");
      expect(summary.contentBinding).toEqual({ status: "mismatch", computedOver: "decoded_bytes", evaluatedAt: TIMES.createdAt });
      expectPrivateFree(serializeLensPodaSummaryV01(summary), input);
    });

    it(`${c.family}: crossed subject, request and source are each rejected, even with a flipped byte`, () => {
      const crossings: [string, (i: Loose) => void, RegExp][] = [
        ["subject", (i) => { i.subject.digest = KECCAK_TRANSFER; }, /presence\.request\.digest does not match the exact subject digest/],
        ["presence request", (i) => { i.presence.request.digest = KECCAK_TRANSFER; }, /presence\.request\.digest does not match/],
        ["retrieval request", (i) => { i.retrieval.request.digest = KECCAK_TRANSFER; }, /retrieval\.request\.digest does not match/],
        ["retrieval locator", (i) => { i.retrieval.request.locator = `${LOCATOR_BASE}/blob/${KECCAK_TRANSFER}`; },
          /retrieval\.request\.locator names a digest other than the exact subject digest/],
        ["source", (i) => { i.source.sourceId = "poda-src.other"; }, /presence\.request\.sourceId does not match the declared source/],
        ["presence source", (i) => { i.presence.request.sourceId = "poda-src.other"; }, /presence\.request\.sourceId does not match/],
        ["retrieval source", (i) => { i.retrieval.request.sourceId = "poda-src.other"; }, /retrieval\.request\.sourceId does not match/],
      ];
      for (const [, cross, pattern] of crossings) {
        for (const flip of [false, true]) {
          const input = positive(c);
          if (flip) flipOneDecodedByte(input);
          cross(input);
          // A crossed record never surfaces as a mismatch (or anything else).
          expectRejected(() => summarize(input), pattern);
        }
      }
    });
  }
});

describe("a declared digest or a success flag alone cannot establish content binding", () => {
  it("presence alone, a 2xx success with other bytes, or the digest as payload never yields a match", () => {
    const presenceOnly = positive(POSITIVE[1]!);
    delete presenceOnly.retrieval;
    expect(summarize(presenceOnly).contentBinding.status).toBe("not_evaluated");

    const otherBytes = podaInput("keccak-256", KECCAK_ABC, "hex", utf8("abd"));
    expect(summarize(otherBytes).contentBinding.status).toBe("mismatch");

    const digestAsPayload = podaInput("keccak-256", KECCAK_ABC, "hex", new Uint8Array(Buffer.from(KECCAK_ABC, "hex")));
    expect(summarize(digestAsPayload).contentBinding.status).toBe("mismatch");
  });

  it("rejects input-supplied match, success or computed digest flags", () => {
    const withMatch = positive(POSITIVE[0]!);
    withMatch.retrieval.match = true;
    expectRejected(() => summarize(withMatch), /retrieval has an unsupported field/);
    const withSuccess = positive(POSITIVE[0]!);
    withSuccess.retrieval.response.success = true;
    expectRejected(() => summarize(withSuccess), /retrieval\.response has an unsupported field/);
    const withComputed = positive(POSITIVE[1]!);
    withComputed.computedDigest = KECCAK_ABC;
    expectRejected(() => summarize(withComputed), /input has an unsupported field/);
    const withIntegrity = positive(POSITIVE[1]!);
    withIntegrity.localIntegrity = { status: "match" };
    expectRejected(() => summarize(withIntegrity), /input has an unsupported field/);
  });

  it("never serializes a deserialized, copied or hand-built summary", () => {
    const issued = summarize(positive(POSITIVE[0]!));
    const json = serializeLensPodaSummaryV01(issued);
    const forgedMatch = { ...JSON.parse(json), contentBinding: { status: "match", computedOver: "decoded_bytes", evaluatedAt: TIMES.createdAt } };
    for (const candidate of [JSON.parse(json), structuredClone(issued), { ...issued }, forgedMatch, null, "summary"]) {
      expectRejected(() => serializeLensPodaSummaryV01(candidate as Loose), /must come from summarizeLensPodaObservationV01/);
    }
  });
});

describe("Ethereum Keccak-256 is never replaced by SHA3-256 or SHA-256", () => {
  it("rejects SHA3-256 and SHA-256 primitives for every subject family", () => {
    const sha3 = (b: Uint8Array): Uint8Array => new Uint8Array(createHash("sha3-256").update(b).digest());
    const sha256 = (b: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(b).digest());
    for (const c of POSITIVE) {
      expectRejected(() => summarize(positive(c), { ethereumKeccak256: sha3 }), /NIST SHA3-256/);
      expectRejected(() => summarize(positive(c), { ethereumKeccak256: sha256 }), /known-answer vector/);
    }
  });

  it("a keccak-256 subject declared with a SHA3-256 or SHA-256 digest of the same bytes is a mismatch", () => {
    for (const digest of [SHA3_ABC, SHA256_ABC]) {
      const input = podaInput("keccak-256", digest, "hex", utf8("abc"));
      const summary = summarize(input);
      expect(summary.contentBinding.status).toBe("mismatch");
      expectPrivateFree(serializeLensPodaSummaryV01(summary), input);
    }
  });
});

describe("absence, failed retrieval and unevaluated content binding stay distinct", () => {
  it("keeps reported absence, a failed attempt and no retrieval apart without implying anything else", () => {
    const absentAndFailed = positive(POSITIVE[1]!);
    absentAndFailed.presence.response = { httpStatus: 404, indexReport: "absent" };
    absentAndFailed.retrieval.response = { httpStatus: 404 };
    const failedOnly = positive(POSITIVE[1]!);
    failedOnly.retrieval.response = { httpStatus: 503 };
    const nothing = positive(POSITIVE[1]!);
    delete nothing.presence;
    delete nothing.retrieval;

    const a = summarize(absentAndFailed);
    expect(a.reportedPresence).toEqual({ status: "source_reported", value: "absent", observedAt: TIMES.observedAt });
    expect(a.observedRetrieval).toEqual({ status: "not_retrieved", retrievedAt: TIMES.retrievedAt, decodedByteLength: null });
    expect(a.contentBinding).toEqual({ status: "not_evaluated", computedOver: null, evaluatedAt: null });

    const f = summarize(failedOnly);
    expect(f.reportedPresence.value).toBe("present");
    expect(f.observedRetrieval.status).toBe("not_retrieved");
    expect(f.contentBinding.status).toBe("not_evaluated");

    const n = summarize(nothing);
    expect(n.reportedPresence).toEqual({ status: "not_observed", value: null, observedAt: null });
    expect(n.observedRetrieval).toEqual({ status: "not_observed", retrievedAt: null, decodedByteLength: null });
    expect(n.contentBinding).toEqual({ status: "not_evaluated", computedOver: null, evaluatedAt: null });

    const jsons = [a, f, n].map((s) => serializeLensPodaSummaryV01(s));
    expect(new Set(jsons).size).toBe(3);
    for (const [i, json] of jsons.entries()) {
      expectPrivateFree(json, [absentAndFailed, failedOnly, nothing][i]);
      // No implied publication, current availability, settlement or finality.
      expect(/"(published|unpublished|available|unavailable|settled|final|finalized|zero)"/.test(json)).toBe(false);
      expect(JSON.parse(json).doesNotEstablish).toEqual(DOES_NOT_ESTABLISH);
    }
  });
});
