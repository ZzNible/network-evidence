import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  LENS_PODA_OBSERVATION_EXTENSION,
  buildLensCaseFromPodaObservationV01,
  projectLensBrowserSafeV01,
  serializeLensBrowserSafeV01,
  serializeLensCaseV01,
  validateLensBrowserSafeCaseV01,
  validateLensCaseV01,
  verifyEthereumKeccak256PrimitiveV01,
} from "../src/index.js";
import type {
  BuildLensCaseFromPodaObservationInputV01,
  LensCaseV01,
  LensPodaObservationV01,
} from "../src/index.js";
// The pinned, existing dependency-free Ethereum Keccak-256 helper of this tree.
// Imported by path (no new dependency, no manifest/lock change) and verified
// below before it is handed to the boundary as a trusted primitive.
import { keccak256 as pinnedKeccak256, keccak256Hex as pinnedKeccak256Hex } from "../../adapter-x402/src/keccak.js";

// Deliberately loose fixture type: negative tests mutate shapes freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
type Family = "blake2s-256" | "keccak-256";

// Synthetic private marker: must never reach serialized JSON or error text.
const MARKER = "zz-private-marker-91c4";
const SOURCE_ID = `poda-src.${MARKER}`;
const LOCATOR_BASE = `https://${MARKER}.invalid`;
// Byte-identical presence response body for every subject (index APIs may
// answer identically); it must never be used to bind a subject.
const PRESENCE_BODY = '{"indexed":true}';
const ABSENT_BODY = '{"indexed":false}';
const TRANSFER_SIG = "Transfer(address,address,uint256)";

// Fixed independent vectors.
const BLAKE2S_ABC = "508c5e8c327c14e2e1a72ba34eeb452f37458b209ed63a294d999b4c86675982"; // RFC 7693 Appendix B
const KECCAK_ABC = "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45";
const KECCAK_TRANSFER = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"; // ERC-20 Transfer topic0

const PRIMITIVES = { ethereumKeccak256: pinnedKeccak256 };
const DOES_NOT_ESTABLISH = [
  "matching_digest_from_presence",
  "matching_digest_from_receipt",
  "publication",
  "current_availability",
  "batch_linkage",
  "settlement",
  "finality",
];

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const hexOf = (text: string): string => `0x${Buffer.from(text, "utf8").toString("hex")}`;
const b64Of = (text: string): string => Buffer.from(text, "utf8").toString("base64");
const sha3 = (bytes: Uint8Array): Uint8Array => new Uint8Array(createHash("sha3-256").update(bytes).digest());

// Local integrity is recomputed at construction: its time is always createdAt.
interface Times { observedAt: string; retrievedAt: string; createdAt: string }
const TIMES: Record<Family, Times> = {
  "blake2s-256": {
    observedAt: "2026-12-01T10:00:00.000Z",
    retrievedAt: "2026-12-01T10:05:00.000Z",
    createdAt: "2026-12-08T00:00:00.000Z",
  },
  // Retrieval precedes the presence report: phases are independent.
  "keccak-256": {
    observedAt: "2026-12-02T09:00:00.000Z",
    retrievedAt: "2026-12-02T08:30:00.000Z",
    createdAt: "2026-12-08T01:00:00.000Z",
  },
};
const MAX_DECODED_BYTES = 2_097_152;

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

function presenceRecord(family: Family, digest: string): Loose {
  return {
    request: requestRecord("POST", family, digest),
    response: { httpStatus: 200, indexReport: "present", bodyText: PRESENCE_BODY },
    observedAt: TIMES[family].observedAt,
  };
}

function retrievalRecord(family: Family, digest: string, transportEncoding: "hex" | "base64", body: string): Loose {
  return {
    request: requestRecord("GET", family, digest),
    response: { httpStatus: 200, transportEncoding, body },
    retrievedAt: TIMES[family].retrievedAt,
  };
}

function podaInput(family: Family, digest: string, transportEncoding: "hex" | "base64", body: string): Loose {
  return {
    schemaVersion: "lens-poda-observation-input/v0.1",
    caseId: `synthetic-poda-${family}`,
    namespace: "nec.lens.poda.synthetic",
    createdAt: TIMES[family].createdAt,
    subject: { digestFamily: family, digest, authorizedSubjectRef: `synthetic-subject-${family}` },
    source: { sourceId: SOURCE_ID, scheme: "https" },
    presence: presenceRecord(family, digest),
    retrieval: retrievalRecord(family, digest, transportEncoding, body),
  };
}

const blakeAbc = (): Loose => podaInput("blake2s-256", BLAKE2S_ABC, "base64", b64Of("abc"));
const keccakAbc = (): Loose => podaInput("keccak-256", KECCAK_ABC, "hex", hexOf("abc"));
const keccakTransfer = (): Loose => podaInput("keccak-256", KECCAK_TRANSFER, "hex", hexOf(TRANSFER_SIG));

function build(input: Loose, primitives: Loose = PRIMITIVES): LensCaseV01 {
  return buildLensCaseFromPodaObservationV01(input as BuildLensCaseFromPodaObservationInputV01, primitives);
}

function observationOf(lens: LensCaseV01): LensPodaObservationV01 {
  return lens.extensions?.[LENS_PODA_OBSERVATION_EXTENSION] as LensPodaObservationV01;
}

function propositionOf(lens: Loose, id: string): Loose {
  return lens.propositions.find((p: Loose) => p.propositionId === id);
}

/** Asserts rejection without ever printing the private marker on failure. */
function expectRejected(fn: () => unknown, pattern: RegExp): void {
  let message: string | undefined;
  try {
    fn();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  expect(message === undefined).toBe(false);
  expect((message ?? "").includes(MARKER)).toBe(false);
  expect(pattern.test(message ?? "")).toBe(true);
}

function expectNoMarker(text: string): void {
  expect(text.includes(MARKER)).toBe(false);
}

describe("trusted digest primitives", () => {
  it("verifies the pinned existing Ethereum Keccak-256 helper and cross-checks fixed independent vectors", () => {
    expect(pinnedKeccak256Hex(utf8(TRANSFER_SIG))).toBe(KECCAK_TRANSFER);
    expect(pinnedKeccak256Hex(utf8("transfer(address,uint256)")).slice(0, 8)).toBe("a9059cbb");
    expect(pinnedKeccak256Hex(utf8("abc"))).toBe(KECCAK_ABC);
    expect(verifyEthereumKeccak256PrimitiveV01(pinnedKeccak256)).toBe(pinnedKeccak256);
  });

  it("rejects a NIST SHA3-256 substitute and other untrustworthy primitives", () => {
    expect(createHash("sha3-256").update(utf8("abc")).digest("hex")).not.toBe(KECCAK_ABC);
    expectRejected(() => verifyEthereumKeccak256PrimitiveV01(sha3), /NIST SHA3-256/);
    // A lookup table that only knows the empty vector is caught by the others.
    const partial = (bytes: Uint8Array): Uint8Array => (bytes.length === 0 ? pinnedKeccak256(bytes) : new Uint8Array(32));
    expectRejected(() => verifyEthereumKeccak256PrimitiveV01(partial), /known-answer vector/);
    expectRejected(() => verifyEthereumKeccak256PrimitiveV01(() => new Uint8Array(31)), /32 bytes/);
    expectRejected(() => verifyEthereumKeccak256PrimitiveV01(() => { throw new Error(MARKER); }), /threw/);
    expectRejected(() => verifyEthereumKeccak256PrimitiveV01("keccak"), /must be a function/);
    expectRejected(() => build(keccakAbc(), { ethereumKeccak256: sha3 }), /NIST SHA3-256/);
    // Fail closed for every case, including BLAKE2s subjects.
    expectRejected(() => build(blakeAbc(), { ethereumKeccak256: sha3 }), /NIST SHA3-256/);
    expectRejected(() => build(blakeAbc(), {}), /primitives\.ethereumKeccak256 is required/);
  });

  it("cross-checks the runtime BLAKE2s-256 provider against RFC 7693", () => {
    expect(createHash("blake2s256").update(utf8("abc")).digest("hex")).toBe(BLAKE2S_ABC);
  });
});

const POSITIVE = [
  { family: "blake2s-256" as const, make: blakeAbc, digest: BLAKE2S_ABC, encoding: "base64" as const },
  { family: "keccak-256" as const, make: keccakAbc, digest: KECCAK_ABC, encoding: "hex" as const },
];

describe("positive decoded PoDA observations", () => {
  for (const c of POSITIVE) {
    const t = TIMES[c.family];
    const subjectArtifactId = `poda-subject:synthetic-subject-${c.family}`;

    it(`binds a ${c.family} observation to its exact subject with separate phases and timestamps`, () => {
      const lens = build(c.make());
      expect(() => validateLensCaseV01(lens)).not.toThrow();
      expect(lens.TARGET_CORE_MUTATIONS).toBe(0);
      expect(observationOf(lens)).toEqual({
        schemaVersion: "lens-poda-observation/v0.1",
        subject: {
          digestFamily: c.family,
          digest: c.digest,
          subjectArtifactId,
          authorizedSubjectRef: `synthetic-subject-${c.family}`,
        },
        indexReport: { status: "source_reported", value: "present", observedAt: t.observedAt },
        bytesObserved: { status: "retrieved", retrievedAt: t.retrievedAt, transportEncoding: c.encoding, decodedByteLength: 3 },
        localIntegrity: { status: "match", digestFamily: c.family, computedOver: "decoded_bytes", evaluatedAt: t.createdAt },
        doesNotEstablish: DOES_NOT_ESTABLISH,
      });

      const index = propositionOf(lens, "poda.index_report");
      const bytes = propositionOf(lens, "poda.bytes_observed");
      const integrity = propositionOf(lens, "poda.local_integrity");
      for (const [p, vocabulary, value, at] of [
        [index, "lens_poda_index_report/v0.1", "present", t.observedAt],
        [bytes, "lens_poda_bytes_observed/v0.1", "retrieved", t.retrievedAt],
        [integrity, "lens_poda_local_integrity/v0.1", "match", t.createdAt],
      ] as const) {
        expect(p.availability).toBe("available");
        expect(p.subjectRefs).toEqual([subjectArtifactId]);
        expect(p.assessments).toHaveLength(1);
        expect(p.assessments[0].vocabulary).toBe(vocabulary);
        expect(p.assessments[0].value).toBe(value);
        expect(p.assessments[0].evaluatedAt).toBe(at);
        expect(p.assessments[0].evaluator.type).not.toBe("network_evidence");
      }
      expect(integrity.assessments[0].basis).toEqual(["local_recomputation_over_decoded_bytes"]);
      expect(lens.artifacts.find((a) => a.artifactId === "poda-index-report")?.sourceObservedAt).toBe(t.observedAt);
      expect(lens.artifacts.find((a) => a.artifactId === "poda-retrieved-bytes")?.sourceObservedAt).toBe(t.retrievedAt);
      // Withheld raw material is "redacted", never a DA (un)availability statement.
      expect(lens.artifacts.map((a) => [a.artifactId, a.availability])).toEqual([
        [subjectArtifactId, "unknown"],
        ["poda-index-report", "redacted"],
        ["poda-retrieved-bytes", "redacted"],
      ]);
      expect(lens.openQuestions).toEqual([]);
    });

    it(`round-trips the ${c.family} case through the public entry point and serialized projections`, () => {
      const lens = build(c.make());
      const caseJson = serializeLensCaseV01(lens);
      expect(serializeLensCaseV01(build(c.make()))).toBe(caseJson);
      const parsedCase = JSON.parse(caseJson) as LensCaseV01;
      expect(() => validateLensCaseV01(parsedCase)).not.toThrow();
      expect(serializeLensCaseV01(parsedCase)).toBe(caseJson);
      expect(observationOf(parsedCase)).toEqual(observationOf(lens));
      // Programmatic case keeps the exact subject digest, never private source data.
      expect(caseJson.includes(c.digest)).toBe(true);
      expectNoMarker(caseJson);
      expect(caseJson.includes("https://")).toBe(false);

      const browserJson = serializeLensBrowserSafeV01(projectLensBrowserSafeV01(lens));
      const browser = JSON.parse(browserJson) as Loose;
      expect(() => validateLensBrowserSafeCaseV01(browser)).not.toThrow();
      expect(serializeLensBrowserSafeV01(browser)).toBe(browserJson);
      expect(browser.projectionPolicy).toBe("lens-browser/v0.1");
      expect(browser.revisionDigest).toBeNull();
      expect("extensions" in browser).toBe(false);
      expectNoMarker(browserJson);
      expect(browserJson.includes(c.digest)).toBe(false);
      expect(browserJson.includes("https://")).toBe(false);
      expect(browserJson.includes(PRESENCE_BODY)).toBe(false);

      expect(browser.propositions.map((p: Loose) => p.propositionId)).toEqual([
        "poda.index_report", "poda.bytes_observed", "poda.local_integrity",
      ]);
      expect(propositionOf(browser, "poda.index_report").assessments[0].value).toBe("present");
      expect(propositionOf(browser, "poda.bytes_observed").assessments[0].value).toBe("retrieved");
      expect(propositionOf(browser, "poda.local_integrity").assessments[0].value).toBe("match");
      for (const p of browser.propositions) expect(p.subjectRefs).toEqual([subjectArtifactId]);
      for (const a of browser.artifacts) {
        expect(a.artifactDigest).toBeNull();
        expect(a.locatorRef).toBeNull();
        expect(a.availability).not.toBe("unavailable");
      }
      const limits = browser.limitations.join(" ");
      expect(limits).toMatch(/not a current probe/);
      expect(limits).toMatch(/publication, current availability, batch linkage, settlement or finality/);
      expect(limits).toMatch(/does not by itself establish NE Maps browser rendering coverage/);
    });
  }
});

describe("absence and unknown are explicit", () => {
  it("records missing phases as not observed / unknown, never absent", () => {
    const input = blakeAbc();
    delete input.presence;
    delete input.retrieval;
    const lens = build(input);
    const obs = observationOf(lens);
    expect(obs.indexReport).toEqual({ status: "not_observed", value: null, observedAt: null });
    expect(obs.bytesObserved).toEqual({ status: "not_observed", retrievedAt: null, transportEncoding: null, decodedByteLength: null });
    expect(obs.localIntegrity).toEqual({ status: "not_evaluated", digestFamily: "blake2s-256", computedOver: null, evaluatedAt: null });
    for (const id of ["poda.index_report", "poda.bytes_observed", "poda.local_integrity"]) {
      expect(propositionOf(lens, id).availability).toBe("unknown");
      expect(propositionOf(lens, id).assessments).toEqual([]);
    }
    expect(lens.openQuestions.map((q) => [q.questionId, q.status])).toEqual([
      ["poda.index_report.unobserved", "awaiting_evidence"],
      ["poda.bytes_observed.unobserved", "awaiting_evidence"],
      ["poda.local_integrity.not_evaluated", "awaiting_evidence"],
    ]);
    const browserJson = serializeLensBrowserSafeV01(projectLensBrowserSafeV01(lens));
    expectNoMarker(browserJson);
    expect(browserJson).toMatch(/unknown, not absent/);
  });

  it("presence alone never implies a matching digest", () => {
    const input = keccakAbc();
    delete input.retrieval;
    const lens = build(input);
    const obs = observationOf(lens);
    expect(obs.indexReport.value).toBe("present");
    expect(obs.bytesObserved.status).toBe("not_observed");
    expect(obs.localIntegrity.status).toBe("not_evaluated");
    expect(propositionOf(lens, "poda.local_integrity").assessments).toEqual([]);
  });

  it("records a source-reported absent index and a failed retrieval without inferring integrity", () => {
    const input = keccakAbc();
    input.presence.response = { httpStatus: 404, indexReport: "absent", bodyText: ABSENT_BODY };
    input.retrieval.response = { httpStatus: 404 };
    const lens = build(input);
    const obs = observationOf(lens);
    expect(obs.indexReport.value).toBe("absent");
    expect(obs.bytesObserved).toEqual({
      status: "not_retrieved", retrievedAt: TIMES["keccak-256"].retrievedAt, transportEncoding: null, decodedByteLength: null,
    });
    expect(obs.localIntegrity).toEqual({ status: "not_evaluated", digestFamily: "keccak-256", computedOver: null, evaluatedAt: null });
    expect(propositionOf(lens, "poda.local_integrity").assessments).toEqual([]);

    const failedWithBody = structuredClone(input);
    failedWithBody.retrieval.response = { httpStatus: 404, transportEncoding: "hex", body: hexOf("abc") };
    expectRejected(() => build(failedWithBody), /must not carry a body/);
    const presentOn404 = keccakAbc();
    presentOn404.presence.response.httpStatus = 404;
    expectRejected(() => build(presentOn404), /present requires a 2xx/);
  });

  it("never turns a non-answer into source-reported absence (missing is not zero)", () => {
    for (const httpStatus of [500, 502, 503, 429, 401, 403, 301]) {
      const absentOnError = keccakAbc();
      absentOnError.presence.response = { httpStatus, indexReport: "absent" };
      expectRejected(() => build(absentOnError), /absent requires a 2xx or 404 httpStatus; record other statuses as unknown/);
      const unknownOnError = keccakAbc();
      unknownOnError.presence.response = { httpStatus, indexReport: "unknown" };
      expect(observationOf(build(unknownOnError)).indexReport.value).toBe("unknown");
    }
    const absentOn200 = keccakAbc();
    absentOn200.presence.response = { httpStatus: 200, indexReport: "absent", bodyText: ABSENT_BODY };
    expect(observationOf(build(absentOn200)).indexReport.value).toBe("absent");
    // The classification comes from the capture record; the body is not interpreted.
    expect(propositionOf(build(absentOn200), "poda.index_report").limitations.join(" ")).toMatch(/raw response body is not interpreted/);
  });
});

describe("independent presence (POST) and retrieval (GET) request bindings", () => {
  it("rejects independently crossed POST/GET records in both directions despite equal presence bodies", () => {
    const k1 = keccakAbc();
    const k2 = keccakTransfer();
    expect(k1.presence.response).toEqual(k2.presence.response);

    const k1WithK2Presence = keccakAbc();
    k1WithK2Presence.presence = k2.presence;
    expectRejected(() => build(k1WithK2Presence), /presence\.request\.digest does not match the exact subject digest/);
    const k1WithK2Retrieval = keccakAbc();
    k1WithK2Retrieval.retrieval = k2.retrieval;
    expectRejected(() => build(k1WithK2Retrieval), /retrieval\.request\.digest does not match the exact subject digest/);

    const k2WithK1Presence = keccakTransfer();
    k2WithK1Presence.presence = k1.presence;
    expectRejected(() => build(k2WithK1Presence), /presence\.request\.digest does not match the exact subject digest/);
    const k2WithK1Retrieval = keccakTransfer();
    k2WithK1Retrieval.retrieval = k1.retrieval;
    expectRejected(() => build(k2WithK1Retrieval), /retrieval\.request\.digest does not match the exact subject digest/);

    expect(observationOf(build(k1)).localIntegrity.status).toBe("match");
    expect(observationOf(build(k2)).localIntegrity.status).toBe("match");
  });

  it("rejects a crossed captured locator even when the declared digest field is correct, in both directions", () => {
    // Only the locator is crossed; the declared request digest still equals the subject.
    const k1PostLocator = keccakAbc();
    k1PostLocator.presence.request.locator = `${LOCATOR_BASE}/index/${KECCAK_TRANSFER}`;
    expectRejected(() => build(k1PostLocator), /presence\.request\.locator names a digest other than the exact subject digest/);
    const k1GetLocator = keccakAbc();
    k1GetLocator.retrieval.request.locator = `${LOCATOR_BASE}/blob/${KECCAK_TRANSFER}`;
    expectRejected(() => build(k1GetLocator), /retrieval\.request\.locator names a digest other than the exact subject digest/);
    const k2PostLocator = keccakTransfer();
    k2PostLocator.presence.request.locator = `${LOCATOR_BASE}/index/${KECCAK_ABC}`;
    expectRejected(() => build(k2PostLocator), /presence\.request\.locator names a digest other than the exact subject digest/);
    const k2GetLocator = keccakTransfer();
    k2GetLocator.retrieval.request.locator = `${LOCATOR_BASE}/blob/${KECCAK_ABC}`;
    expectRejected(() => build(k2GetLocator), /retrieval\.request\.locator names a digest other than the exact subject digest/);

    // Upper-case, query-string and 0x-prefixed crossings, and a longer hex run, are caught too.
    for (const locator of [
      `${LOCATOR_BASE}/blob/${KECCAK_TRANSFER.toUpperCase()}`,
      `${LOCATOR_BASE}/blob?commitment=0x${KECCAK_TRANSFER}`,
      `${LOCATOR_BASE}/blob/${KECCAK_ABC}/${KECCAK_TRANSFER}`,
      `${LOCATOR_BASE}/blob/${KECCAK_ABC}00`,
      `${LOCATOR_BASE}/blob/ab${KECCAK_ABC}`,
    ]) {
      const crossed = keccakAbc();
      crossed.retrieval.request.locator = locator;
      expectRejected(() => build(crossed), /retrieval\.request\.locator names a digest other than the exact subject digest/);
    }

    // Locators naming the exact subject digest (any case, 0x-prefixed) or no digest at all are accepted.
    for (const locator of [
      `${LOCATOR_BASE}/blob/${KECCAK_ABC.toUpperCase()}`,
      `${LOCATOR_BASE}/blob?commitment=0x${KECCAK_ABC}`,
      `${LOCATOR_BASE}/index`,
    ]) {
      const bound = keccakAbc();
      bound.retrieval.request.locator = locator;
      bound.presence.request.locator = locator;
      expect(observationOf(build(bound)).localIntegrity.status).toBe("match");
    }
  });

  it("rejects a GET record in the POST slot and a POST record in the GET slot", () => {
    const getAsPresence = keccakAbc();
    getAsPresence.presence.request = requestRecord("GET", "keccak-256", KECCAK_ABC);
    expectRejected(() => build(getAsPresence), /presence\.request\.method must be POST/);
    const postAsRetrieval = keccakAbc();
    postAsRetrieval.retrieval.request = requestRecord("POST", "keccak-256", KECCAK_ABC);
    expectRejected(() => build(postAsRetrieval), /retrieval\.request\.method must be GET/);
  });

  it("does not let one correctly bound record vouch for the other", () => {
    const badRetrievalOnly = blakeAbc();
    badRetrievalOnly.retrieval.request.digest = KECCAK_ABC;
    expectRejected(() => build(badRetrievalOnly), /retrieval\.request\.digest does not match/);
    const badPresenceOnly = blakeAbc();
    badPresenceOnly.presence.request.digest = KECCAK_ABC;
    expectRejected(() => build(badPresenceOnly), /presence\.request\.digest does not match/);
  });

  it("rejects cross-family records and unsupported families", () => {
    const crossFamily = blakeAbc();
    crossFamily.presence = presenceRecord("keccak-256", KECCAK_ABC);
    expectRejected(() => build(crossFamily), /presence\.request\.digestFamily does not match the subject digest family/);
    const unsupportedSubject = blakeAbc();
    unsupportedSubject.subject.digestFamily = "sha3-256";
    expectRejected(() => build(unsupportedSubject), /subject\.digestFamily is unsupported/);
    const unsupportedRequest = blakeAbc();
    unsupportedRequest.retrieval.request.digestFamily = "sha3-256";
    expectRejected(() => build(unsupportedRequest), /retrieval\.request\.digestFamily is unsupported/);
  });

  it("rejects wrong source and wrong scheme", () => {
    const otherPresenceSource = keccakAbc();
    otherPresenceSource.presence.request.sourceId = `poda-src.other-${MARKER}`;
    expectRejected(() => build(otherPresenceSource), /presence\.request\.sourceId does not match the declared source/);
    const otherRetrievalSource = keccakAbc();
    otherRetrievalSource.retrieval.request.sourceId = "poda-src.other";
    expectRejected(() => build(otherRetrievalSource), /retrieval\.request\.sourceId does not match the declared source/);
    const httpPresence = keccakAbc();
    httpPresence.presence.request.scheme = "http";
    expectRejected(() => build(httpPresence), /presence\.request\.scheme must be https/);
    const httpRetrieval = keccakAbc();
    httpRetrieval.retrieval.request.scheme = "http";
    expectRejected(() => build(httpRetrieval), /retrieval\.request\.scheme must be https/);
    const httpSource = keccakAbc();
    httpSource.source.scheme = "http";
    expectRejected(() => build(httpSource), /source\.scheme must be https/);
    const httpLocator = keccakAbc();
    httpLocator.retrieval.request.locator = `http://${MARKER}.invalid/blob`;
    expectRejected(() => build(httpLocator), /retrieval\.request\.locator must be an https locator/);
  });
});

describe("local integrity over decoded bytes", () => {
  it("reports altered bytes as a mismatch while keeping presence and receipt separate", () => {
    for (const input of [
      podaInput("blake2s-256", BLAKE2S_ABC, "base64", b64Of("abd")),
      podaInput("keccak-256", KECCAK_ABC, "hex", hexOf("abd")),
      podaInput("keccak-256", KECCAK_ABC, "hex", "0x616264"),
    ]) {
      const lens = build(input);
      const obs = observationOf(lens);
      expect(obs.indexReport.value).toBe("present");
      expect(obs.bytesObserved.status).toBe("retrieved");
      expect(obs.localIntegrity.status).toBe("mismatch");
      expect(propositionOf(lens, "poda.local_integrity").assessments[0].value).toBe("mismatch");
    }
  });

  it("reports a wrong hash family as a mismatch", () => {
    expect(observationOf(build(podaInput("keccak-256", BLAKE2S_ABC, "hex", hexOf("abc")))).localIntegrity.status).toBe("mismatch");
    expect(observationOf(build(podaInput("blake2s-256", KECCAK_ABC, "base64", b64Of("abc")))).localIntegrity.status).toBe("mismatch");
  });

  it("hashes decoded bytes, never the transport text", () => {
    const keccakOfTransportText = pinnedKeccak256Hex(utf8(hexOf("abc")));
    expect(observationOf(build(podaInput("keccak-256", keccakOfTransportText, "hex", hexOf("abc")))).localIntegrity.status).toBe("mismatch");
    const blakeOfTransportText = createHash("blake2s256").update(utf8(b64Of("abc"))).digest("hex");
    expect(observationOf(build(podaInput("blake2s-256", blakeOfTransportText, "base64", b64Of("abc")))).localIntegrity.status).toBe("mismatch");
    // Double transport encoding decodes to the text "0x616263", not to "abc".
    expect(observationOf(build(podaInput("keccak-256", KECCAK_ABC, "hex", hexOf(hexOf("abc"))))).localIntegrity.status).toBe("mismatch");
    // Upper-case hex digits decode to the same bytes (the payload hex contains a-f letters).
    const upperHex = `0x${hexOf(TRANSFER_SIG).slice(2).toUpperCase()}`;
    expect(upperHex).not.toBe(hexOf(TRANSFER_SIG));
    expect(observationOf(build(podaInput("keccak-256", KECCAK_TRANSFER, "hex", upperHex))).localIntegrity.status).toBe("match");
  });

  it("rejects malformed transport encodings", () => {
    for (const [encoding, body, pattern] of [
      ["hex", "616263", /0x-prefixed even-length hex/],
      ["hex", "0x61626", /0x-prefixed even-length hex/],
      ["hex", "0xzz", /0x-prefixed even-length hex/],
      ["base64", "YWJ=", /canonical base64/],
      ["base64", "YWJj\n", /canonical base64/],
      ["utf8", "abc", /transportEncoding must be hex or base64/],
    ] as const) {
      const input = keccakAbc();
      input.retrieval.response = { httpStatus: 200, transportEncoding: encoding, body };
      expectRejected(() => build(input), pattern);
    }
  });

  it("matches BLAKE2s-256 over hex transport and Keccak-256 over base64 transport", () => {
    const blakeHex = build(podaInput("blake2s-256", BLAKE2S_ABC, "hex", hexOf("abc")));
    expect(observationOf(blakeHex).bytesObserved.transportEncoding).toBe("hex");
    expect(observationOf(blakeHex).localIntegrity.status).toBe("match");
    const keccakB64 = build(podaInput("keccak-256", KECCAK_ABC, "base64", b64Of("abc")));
    expect(observationOf(keccakB64).bytesObserved.transportEncoding).toBe("base64");
    expect(observationOf(keccakB64).localIntegrity.status).toBe("match");
  });

  it("rejects 2xx retrievals whose body decodes to zero bytes, even for an empty-input subject digest", () => {
    const blakeEmpty = createHash("blake2s256").update(new Uint8Array(0)).digest("hex");
    const keccakEmpty = pinnedKeccak256Hex(new Uint8Array(0));
    for (const input of [
      podaInput("keccak-256", keccakEmpty, "hex", "0x"),
      podaInput("keccak-256", keccakEmpty, "base64", ""),
      podaInput("blake2s-256", blakeEmpty, "hex", "0x"),
      podaInput("blake2s-256", blakeEmpty, "base64", ""),
      podaInput("keccak-256", KECCAK_ABC, "hex", "0x"),
    ]) {
      expectRejected(() => build(input), /retrieval\.response\.body must decode to at least one byte/);
    }
  });

  it("accepts transport bodies at the decoded byte limit and rejects one byte more with a controlled error", () => {
    const atLimit = new Uint8Array(MAX_DECODED_BYTES).fill(0xab);
    const overLimit = new Uint8Array(MAX_DECODED_BYTES + 1).fill(0xab);
    const atLimitDigest = createHash("blake2s256").update(atLimit).digest("hex");
    const hexAt = `0x${"ab".repeat(MAX_DECODED_BYTES)}`;
    const hexOver = `0x${"ab".repeat(MAX_DECODED_BYTES + 1)}`;
    const b64At = Buffer.from(atLimit).toString("base64");
    const b64Over = Buffer.from(overLimit).toString("base64");

    for (const [encoding, body] of [["hex", hexAt], ["base64", b64At]] as const) {
      const obs = observationOf(build(podaInput("blake2s-256", atLimitDigest, encoding, body)));
      expect(obs.bytesObserved.decodedByteLength).toBe(MAX_DECODED_BYTES);
      expect(obs.localIntegrity.status).toBe("match");
    }
    expectRejected(() => build(podaInput("blake2s-256", atLimitDigest, "hex", hexOver)), /0x-prefixed even-length hex within the byte limit/);
    expectRejected(() => build(podaInput("blake2s-256", atLimitDigest, "base64", b64Over)), /canonical base64 within the byte limit/);
    // Over-limit bodies are refused before any hashing, for either family.
    expectRejected(() => build(podaInput("keccak-256", KECCAK_ABC, "hex", hexOver)), /within the byte limit/);
    expectRejected(() => build(podaInput("keccak-256", KECCAK_ABC, "base64", b64Over)), /within the byte limit/);
  });

  it("never trusts a supplied computed digest or match flag", () => {
    const withComputed = keccakAbc();
    withComputed.retrieval.response.body = hexOf("abd");
    withComputed.retrieval.response.computedDigest = KECCAK_ABC;
    expectRejected(() => build(withComputed), /retrieval\.response has an unsupported field/);
    const withMatch = keccakAbc();
    withMatch.retrieval.match = true;
    expectRejected(() => build(withMatch), /retrieval has an unsupported field/);
    const withIntegrity = keccakAbc();
    withIntegrity.localIntegrity = { status: "match" };
    expectRejected(() => build(withIntegrity), /input has an unsupported field/);
    const withRootDigest = keccakAbc();
    withRootDigest.computedDigest = KECCAK_ABC;
    expectRejected(() => build(withRootDigest), /input has an unsupported field/);
    const withPresenceMatch = keccakAbc();
    withPresenceMatch.presence.response.match = true;
    expectRejected(() => build(withPresenceMatch), /presence\.response has an unsupported field/);
    const withAccessor = keccakAbc();
    Object.defineProperty(withAccessor.retrieval.response, "body", { get: () => hexOf("abc"), enumerable: true });
    expectRejected(() => build(withAccessor), /enumerable data properties/);
  });
});

describe("privacy of projected identifiers and errors", () => {
  it("never echoes private values in errors", () => {
    const markerKey = blakeAbc();
    markerKey[MARKER] = MARKER;
    expectRejected(() => build(markerKey), /input has an unsupported field/);
    const markerSourceId = blakeAbc();
    markerSourceId.source.sourceId = `${MARKER} with spaces`;
    expectRejected(() => build(markerSourceId), /source\.sourceId must be an identifier/);
    const markerRef = blakeAbc();
    markerRef.subject.authorizedSubjectRef = `${MARKER.toUpperCase()}`;
    expectRejected(() => build(markerRef), /authorizedSubjectRef must be an opaque lowercase identifier/);
  });

  it("refuses authorized identifiers that would carry a private source value or the subject digest", () => {
    const sourceAsRef = blakeAbc();
    sourceAsRef.subject.authorizedSubjectRef = SOURCE_ID;
    expectRejected(() => build(sourceAsRef), /subject\.authorizedSubjectRef must not contain a private source value/);
    const sourceInCaseId = blakeAbc();
    sourceInCaseId.caseId = `case-${SOURCE_ID}`;
    expectRejected(() => build(sourceInCaseId), /input\.caseId must not contain a private source value/);
    const digestInNamespace = blakeAbc();
    digestInNamespace.namespace = `ns.${BLAKE2S_ABC}`;
    expectRejected(() => build(digestInNamespace), /input\.namespace must not contain a private source value or the subject digest/);
  });

  it("refuses authorized identifiers that carry a fragment of a private value (marker, locator host, digest prefix)", () => {
    for (const ref of [
      MARKER, // substring of sourceId and of both locators
      `${MARKER}.invalid`, // locator host
      BLAKE2S_ABC.slice(0, 63), // long digest prefix
      BLAKE2S_ABC.slice(0, 8), // short digest prefix at the guard threshold
      `ref-${BLAKE2S_ABC.slice(20, 30)}`, // inner digest fragment
      "private-marker", // fragment of the marker
    ]) {
      const leaky = blakeAbc();
      leaky.subject.authorizedSubjectRef = ref;
      expectRejected(() => build(leaky), /subject\.authorizedSubjectRef must not contain a private source value or the subject digest/);
    }
    const markerFragmentInCaseId = blakeAbc();
    markerFragmentInCaseId.caseId = "case.zz-private";
    expectRejected(() => build(markerFragmentInCaseId), /input\.caseId must not contain a private source value/);
    const hostInNamespace = blakeAbc();
    hostInNamespace.namespace = `ns.${MARKER.slice(3)}`;
    expectRejected(() => build(hostInNamespace), /input\.namespace must not contain a private source value/);

    // The default synthetic identifiers share no such fragment and still project.
    const browserJson = serializeLensBrowserSafeV01(projectLensBrowserSafeV01(build(blakeAbc())));
    expectNoMarker(browserJson);
    expect(browserJson.includes(BLAKE2S_ABC.slice(0, 8))).toBe(false);
  });

  it("omits the subject reference when none is authorized", () => {
    const input = keccakAbc();
    delete input.subject.authorizedSubjectRef;
    const lens = build(input);
    expect(observationOf(lens).subject.authorizedSubjectRef).toBeNull();
    const browserJson = serializeLensBrowserSafeV01(projectLensBrowserSafeV01(lens));
    const browser = JSON.parse(browserJson) as Loose;
    for (const p of browser.propositions) expect(p.subjectRefs).toEqual(["poda-subject"]);
    expectNoMarker(browserJson);
    expect(browserJson.includes(KECCAK_ABC)).toBe(false);
  });
});

describe("phase timestamps", () => {
  it("stamps local integrity with the construction time and refuses a caller-declared evaluation time", () => {
    for (const c of POSITIVE) {
      const lens = build(c.make());
      expect(observationOf(lens).localIntegrity.evaluatedAt).toBe(TIMES[c.family].createdAt);
      expect(propositionOf(lens, "poda.local_integrity").assessments[0].evaluatedAt).toBe(TIMES[c.family].createdAt);
      expect(propositionOf(lens, "poda.local_integrity").limitations.join(" ")).toMatch(/recomputed at Lens case construction time/);
    }
    for (const at of ["2026-12-01T11:00:00.000Z", TIMES["blake2s-256"].createdAt]) {
      const backdated = blakeAbc();
      backdated.integrityEvaluatedAt = at;
      expectRejected(() => build(backdated), /input has an unsupported field/);
    }
  });

  it("rejects incoherent or non-canonical times", () => {
    const lateRetrieval = blakeAbc();
    lateRetrieval.retrieval.retrievedAt = "2026-12-08T00:00:00.001Z";
    expectRejected(() => build(lateRetrieval), /retrieval\.retrievedAt must not be later than input\.createdAt/);
    const future = blakeAbc();
    future.presence.observedAt = "2026-12-09T00:00:00.000Z";
    expectRejected(() => build(future), /presence\.observedAt must not be later than input\.createdAt/);
    const nonCanonical = blakeAbc();
    nonCanonical.retrieval.retrievedAt = "2026-12-01T10:05:00Z";
    expectRejected(() => build(nonCanonical), /retrieval\.retrievedAt must be canonical UTC ISO-8601/);
  });
});

/** Raw case and lens-browser/v0.1 JSON via the public APIs, each re-validated and stable. */
function roundTrip(lens: LensCaseV01): { caseJson: string; parsedCase: LensCaseV01; browserJson: string; browser: Loose } {
  const caseJson = serializeLensCaseV01(lens);
  const parsedCase = JSON.parse(caseJson) as LensCaseV01;
  expect(() => validateLensCaseV01(parsedCase)).not.toThrow();
  expect(serializeLensCaseV01(parsedCase)).toBe(caseJson);
  const browserJson = serializeLensBrowserSafeV01(projectLensBrowserSafeV01(parsedCase));
  const browser = JSON.parse(browserJson) as Loose;
  expect(browser.projectionPolicy).toBe("lens-browser/v0.1");
  // Declared policy is lens-browser/v0.1, so this runs the generic browser allowlist.
  expect(() => validateLensBrowserSafeCaseV01(browser)).not.toThrow();
  expect(serializeLensBrowserSafeV01(browser)).toBe(browserJson);
  expect("extensions" in browser).toBe(false);
  return { caseJson, parsedCase, browserJson, browser };
}

const FAMILY_CASES = [
  { family: "blake2s-256" as const, make: blakeAbc, digest: BLAKE2S_ABC },
  { family: "keccak-256" as const, make: keccakAbc, digest: KECCAK_ABC },
];

describe("failed PoDA GET attempts (non-2xx) are not received, withheld or locally checked bytes", () => {
  for (const c of FAMILY_CASES) {
    for (const status of [404, 503]) {
      const t = TIMES[c.family];
      const subjectArtifactId = `poda-subject:synthetic-subject-${c.family}`;

      it(`${c.family} GET ${status}: distinct attempt artifact, no retrieved-byte artifact or redaction, no local check`, () => {
        const input = c.make();
        input.retrieval.response = { httpStatus: status };
        const { caseJson, parsedCase, browserJson, browser } = roundTrip(build(input));

        const obs = observationOf(parsedCase);
        expect(obs.indexReport).toEqual({ status: "source_reported", value: "present", observedAt: t.observedAt });
        expect(obs.bytesObserved).toEqual({
          status: "not_retrieved", retrievedAt: t.retrievedAt, transportEncoding: null, decodedByteLength: null,
        });
        expect(obs.localIntegrity).toEqual({ status: "not_evaluated", digestFamily: c.family, computedOver: null, evaluatedAt: null });
        expect(obs.doesNotEstablish).toEqual(DOES_NOT_ESTABLISH);

        for (const view of [parsedCase as Loose, browser]) {
          expect(view.artifacts.map((a: Loose) => [a.artifactId, a.artifactType, a.availability])).toEqual([
            [subjectArtifactId, "poda_subject", "unknown"],
            ["poda-index-report", "poda_index_presence_report", "redacted"],
            ["poda-retrieval-attempt", "poda_retrieval_attempt", "unknown"],
          ]);
          const attempt = view.artifacts.find((a: Loose) => a.artifactId === "poda-retrieval-attempt");
          expect(attempt.sourceObservedAt).toBe(t.retrievedAt);
          expect(attempt.artifactDigest).toBeNull();
          expect(attempt.locatorRef).toBeNull();
          expect(attempt.limitations.join(" ")).toMatch(/no bytes were received, so none are withheld and no local integrity check was performed/);

          const bytes = propositionOf(view, "poda.bytes_observed");
          expect(bytes.availability).toBe("available");
          expect(bytes.assessments).toHaveLength(1);
          expect(bytes.assessments[0].value).toBe("not_retrieved");
          expect(bytes.assessments[0].evidenceRefs).toEqual(["poda-retrieval-attempt"]);
          expect(bytes.assessments[0].basis).toEqual(["historical_non_2xx_retrieval_attempt"]);
          expect(bytes.assessments[0].evaluatedAt).toBe(t.retrievedAt);
          expect(bytes.limitations.join(" ")).toMatch(/does not establish that the subject is absent, unpublished or unavailable/);

          const integrity = propositionOf(view, "poda.local_integrity");
          expect(integrity.availability).toBe("unknown");
          expect(integrity.assessments).toEqual([]);
          expect(integrity.limitations.join(" ")).toMatch(/non-2xx HTTP response and no bytes; local integrity was not evaluated/);

          expect(view.openQuestions.map((q: Loose) => [q.questionId, q.status])).toEqual([
            ["poda.local_integrity.not_evaluated", "awaiting_evidence"],
          ]);

          // Retrieval-related serialized sections carry no redaction / withheld-bytes language.
          const retrievalSections = JSON.stringify([attempt, bytes, integrity, view.openQuestions]);
          expect(/redact/i.test(retrievalSections)).toBe(false);
          expect(/not embedded/i.test(retrievalSections)).toBe(false);
        }

        for (const json of [caseJson, browserJson]) {
          expect(json.includes("poda-retrieved-bytes")).toBe(false);
          expect(json.includes("poda_retrieved_bytes")).toBe(false);
          expect(json.includes("Retrieved bytes are not embedded")).toBe(false);
          expect(json.includes("recomputed at Lens case construction time")).toBe(false);
          expect(json.includes("local_recomputation_over_decoded_bytes")).toBe(false);
          expect(json.includes('"match"')).toBe(false);
          expect(json.includes('"mismatch"')).toBe(false);
          expectNoMarker(json);
          expect(json.includes("https://")).toBe(false);
          expect(json.includes(PRESENCE_BODY)).toBe(false);
        }
        expect(browserJson.includes(c.digest)).toBe(false);
      });
    }
  }

  it("treats every non-2xx GET status as a failed attempt, never as received bytes", () => {
    for (const status of [500, 502, 429, 403, 301, 101]) {
      const input = keccakAbc();
      input.retrieval.response = { httpStatus: status };
      const lens = build(input);
      expect(observationOf(lens).bytesObserved.status).toBe("not_retrieved");
      expect(observationOf(lens).localIntegrity.status).toBe("not_evaluated");
      expect(lens.artifacts.map((a) => a.artifactId)).toEqual([
        "poda-subject:synthetic-subject-keccak-256", "poda-index-report", "poda-retrieval-attempt",
      ]);
    }
  });

  it("keeps an absent retrieval request distinct from a failed retrieval attempt", () => {
    for (const c of FAMILY_CASES) {
      const noRequestInput = c.make();
      delete noRequestInput.retrieval;
      const failedInput = c.make();
      failedInput.retrieval.response = { httpStatus: 404 };
      const noRequest = roundTrip(build(noRequestInput));
      const failed = roundTrip(build(failedInput));

      expect(observationOf(noRequest.parsedCase).bytesObserved.status).toBe("not_observed");
      expect(observationOf(failed.parsedCase).bytesObserved.status).toBe("not_retrieved");
      expect(observationOf(noRequest.parsedCase).localIntegrity).toEqual(observationOf(failed.parsedCase).localIntegrity);

      // No request: no retrieval artifact of any kind, unknown proposition, open question.
      expect(noRequest.browser.artifacts.map((a: Loose) => a.artifactId)).toEqual([
        `poda-subject:synthetic-subject-${c.family}`, "poda-index-report",
      ]);
      expect(propositionOf(noRequest.browser, "poda.bytes_observed").availability).toBe("unknown");
      expect(propositionOf(noRequest.browser, "poda.bytes_observed").assessments).toEqual([]);
      expect(noRequest.browser.openQuestions.map((q: Loose) => q.questionId)).toEqual([
        "poda.bytes_observed.unobserved", "poda.local_integrity.not_evaluated",
      ]);
      expect(propositionOf(noRequest.browser, "poda.local_integrity").limitations.join(" ")).toMatch(/No retrieval observation was supplied/);
      expect(noRequest.browserJson).toMatch(/byte receipt is unknown, not absent/);

      // Failed attempt: an attempt artifact and a not_retrieved assessment, no unobserved question.
      expect(failed.browser.artifacts.map((a: Loose) => a.artifactId)).toContain("poda-retrieval-attempt");
      expect(propositionOf(failed.browser, "poda.bytes_observed").assessments[0].value).toBe("not_retrieved");
      expect(failed.browser.openQuestions.map((q: Loose) => q.questionId)).toEqual(["poda.local_integrity.not_evaluated"]);

      for (const view of [noRequest, failed]) {
        for (const json of [view.caseJson, view.browserJson]) {
          expect(json.includes("poda-retrieved-bytes")).toBe(false);
          expect(json.includes("recomputed at Lens case construction time")).toBe(false);
          expectNoMarker(json);
        }
      }
      expect(noRequest.caseJson.includes("poda-retrieval-attempt")).toBe(false);
    }
  });
});

describe("received-but-redacted bytes with an actual local integrity check", () => {
  const RECEIVED = [
    { family: "blake2s-256" as const, digest: BLAKE2S_ABC, encoding: "base64" as const, encode: b64Of },
    { family: "keccak-256" as const, digest: KECCAK_ABC, encoding: "hex" as const, encode: hexOf },
  ];
  for (const c of RECEIVED) {
    for (const [payload, expected] of [["abc", "match"], ["abd", "mismatch"]] as const) {
      it(`${c.family} received bytes withheld from projection, local integrity exactly ${expected}`, () => {
        const t = TIMES[c.family];
        const subjectArtifactId = `poda-subject:synthetic-subject-${c.family}`;
        const body = c.encode(payload);
        const { caseJson, parsedCase, browserJson, browser } = roundTrip(build(podaInput(c.family, c.digest, c.encoding, body)));

        const obs = observationOf(parsedCase);
        expect(obs.bytesObserved).toEqual({
          status: "retrieved", retrievedAt: t.retrievedAt, transportEncoding: c.encoding, decodedByteLength: 3,
        });
        expect(obs.localIntegrity).toEqual({
          status: expected, digestFamily: c.family, computedOver: "decoded_bytes", evaluatedAt: t.createdAt,
        });

        for (const view of [parsedCase as Loose, browser]) {
          expect(view.artifacts.map((a: Loose) => [a.artifactId, a.artifactType, a.availability])).toEqual([
            [subjectArtifactId, "poda_subject", "unknown"],
            ["poda-index-report", "poda_index_presence_report", "redacted"],
            ["poda-retrieved-bytes", "poda_retrieved_bytes", "redacted"],
          ]);
          const bytes = propositionOf(view, "poda.bytes_observed");
          expect(bytes.assessments[0].value).toBe("retrieved");
          expect(bytes.assessments[0].evidenceRefs).toEqual(["poda-retrieved-bytes"]);
          const integrity = propositionOf(view, "poda.local_integrity");
          expect(integrity.availability).toBe("available");
          expect(integrity.assessments).toHaveLength(1);
          expect(integrity.assessments[0].value).toBe(expected);
          expect(integrity.assessments[0].basis).toEqual(["local_recomputation_over_decoded_bytes"]);
          expect(integrity.assessments[0].evidenceRefs).toEqual(["poda-retrieved-bytes"]);
          expect(integrity.assessments[0].evaluatedAt).toBe(t.createdAt);
          expect(integrity.limitations.join(" ")).toMatch(/recomputed at Lens case construction time/);
          expect(view.openQuestions).toEqual([]);
        }

        // Raw bytes never embedded in either serialized form; browser keeps no private identifiers.
        for (const json of [caseJson, browserJson]) {
          expect(json.includes(body)).toBe(false);
          expect(json.includes("poda-retrieval-attempt")).toBe(false);
          expectNoMarker(json);
          expect(json.includes("https://")).toBe(false);
        }
        expect(browserJson.includes(c.digest)).toBe(false);
      });
    }
  }
});
