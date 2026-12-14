/**
 * Narrow programmatic Lens boundary for two forms of HISTORICAL PoDA
 * observation: subjects identified by a BLAKE2s-256 or an Ethereum
 * Keccak-256 digest over DECODED bytes.
 *
 * Three phases are kept strictly separate and never inferred from each other:
 *   1. source-reported index presence (a POST request bound to the subject),
 *   2. retrieved bytes (a GET request bound to the subject). A non-2xx GET is a
 *      failed retrieval ATTEMPT: no bytes were received, none are withheld and
 *      no local check runs; it is represented by a distinct attempt artifact,
 *      never by a (redacted) retrieved-bytes artifact,
 *   3. local integrity: this boundary recomputes the subject digest family over
 *      the decoded retrieved bytes itself, at Lens case construction time
 *      (createdAt). No input-supplied computed digest, match flag or
 *      evaluation time is accepted (closed input shapes reject them).
 *
 * Request binding is to the declared request fields (method, scheme, sourceId,
 * digestFamily, digest). A captured locator, when supplied, must not name any
 * 64+ character hex run other than the exact subject digest; other encodings
 * of a digest inside a locator are not interpreted. "match" means "match under
 * the declared transport decoding".
 *
 * This is a trusted OFFLINE composition boundary: pure, no I/O, no clock, no
 * network. BLAKE2s-256 comes from the runtime crypto provider after a fixed
 * known-answer check. Ethereum Keccak-256 is a caller-supplied primitive that
 * must pass fixed known-answer vectors (and must not be NIST SHA3-256) before
 * use; these vectors are a sanity check against a wrong or substituted
 * primitive, not a proof against a deliberately stateful one. Nothing here
 * establishes publication, current availability, batch linkage, settlement or
 * finality.
 *
 * Privacy: source identifiers, locators, raw response bodies and the subject
 * digest are never projected to a browser and never echoed in error messages.
 * Only a caller-authorized opaque subject reference may be shown. Authorized
 * identifiers are rejected when they contain, or share a run of at least
 * MIN_SHARED_PRIVATE_RUN characters with, a private value; this guard is
 * best-effort and does not detect shorter shared fragments.
 */
import { createHash } from "node:crypto";

import { deepFreeze } from "@nec/core";

import { hubRevisionDigestV01 } from "./canonical.js";
import { validateLensCaseV01 } from "./runtime.js";
import {
  LENS_CASE_SCHEMA_VERSION,
  TARGET_CORE_MUTATIONS,
  type LensArtifactRefV01,
  type LensAssessmentV01,
  type LensCaseV01,
  type LensOpenQuestionV01,
  type LensPropositionV01,
} from "./types.js";

export const LENS_PODA_OBSERVATION_INPUT_VERSION = "lens-poda-observation-input/v0.1" as const;
export const LENS_PODA_OBSERVATION_VERSION = "lens-poda-observation/v0.1" as const;
/** Key under LensCaseV01.extensions; extensions are never copied to a browser projection. */
export const LENS_PODA_OBSERVATION_EXTENSION = "nec.lens.poda-observation/v0.1" as const;

export type LensPodaDigestFamilyV01 = "blake2s-256" | "keccak-256";
export type LensPodaIndexReportValueV01 = "present" | "absent" | "unknown";
export type LensPodaTransportEncodingV01 = "hex" | "base64";

export interface LensPodaSubjectInputV01 {
  readonly digestFamily: LensPodaDigestFamilyV01;
  /** 64 lowercase hex characters, no prefix. Never projected to a browser. */
  readonly digest: string;
  /** Caller-authorized opaque identifier; the only subject reference a browser may see. */
  readonly authorizedSubjectRef?: string;
}

export interface LensPodaSourceInputV01 {
  /** Private source identifier used only for binding; never projected or echoed. */
  readonly sourceId: string;
  readonly scheme: "https";
}

export interface LensPodaRequestBindingInputV01 {
  readonly method: "POST" | "GET";
  readonly scheme: "https";
  readonly sourceId: string;
  readonly digestFamily: LensPodaDigestFamilyV01;
  readonly digest: string;
  /**
   * Private captured locator; validated then discarded. Never projected or
   * echoed. Any 64+ character hex run in it must equal the subject digest.
   */
  readonly locator?: string;
}

export interface LensPodaPresenceInputV01 {
  readonly request: LensPodaRequestBindingInputV01;
  readonly response: {
    readonly httpStatus: number;
    /**
     * Source-reported classification taken from the capture record. "present"
     * requires a 2xx status; "absent" requires a 2xx or 404 status; any other
     * status may only be recorded as "unknown".
     */
    readonly indexReport: LensPodaIndexReportValueV01;
    /** Captured raw body. Never interpreted, never used for subject binding; never projected. */
    readonly bodyText?: string;
  };
  readonly observedAt: string;
}

export interface LensPodaRetrievalInputV01 {
  readonly request: LensPodaRequestBindingInputV01;
  readonly response: {
    readonly httpStatus: number;
    /** Required with `body` iff httpStatus is 2xx; the body must decode to at least one byte. */
    readonly transportEncoding?: LensPodaTransportEncodingV01;
    readonly body?: string;
  };
  readonly retrievedAt: string;
}

export interface BuildLensCaseFromPodaObservationInputV01 {
  readonly schemaVersion: typeof LENS_PODA_OBSERVATION_INPUT_VERSION;
  readonly caseId: string;
  readonly namespace: string;
  readonly createdAt: string;
  readonly subject: LensPodaSubjectInputV01;
  readonly source: LensPodaSourceInputV01;
  readonly presence?: LensPodaPresenceInputV01;
  readonly retrieval?: LensPodaRetrievalInputV01;
  // No integrity evaluation time is accepted: the local recomputation runs in
  // this call and is stamped with createdAt (Lens case construction time).
}

export interface LensPodaTrustedPrimitivesV01 {
  /** Ethereum (legacy 0x01 padding) Keccak-256. Verified against fixed vectors before use. */
  readonly ethereumKeccak256: (bytes: Uint8Array) => Uint8Array;
}

/** Programmatic observation carried under extensions[LENS_PODA_OBSERVATION_EXTENSION]. */
export interface LensPodaObservationV01 {
  readonly schemaVersion: typeof LENS_PODA_OBSERVATION_VERSION;
  readonly subject: {
    readonly digestFamily: LensPodaDigestFamilyV01;
    readonly digest: string;
    readonly subjectArtifactId: string;
    readonly authorizedSubjectRef: string | null;
  };
  readonly indexReport: {
    readonly status: "source_reported" | "not_observed";
    readonly value: LensPodaIndexReportValueV01 | null;
    readonly observedAt: string | null;
  };
  readonly bytesObserved: {
    readonly status: "retrieved" | "not_retrieved" | "not_observed";
    readonly retrievedAt: string | null;
    readonly transportEncoding: LensPodaTransportEncodingV01 | null;
    readonly decodedByteLength: number | null;
  };
  readonly localIntegrity: {
    readonly status: "match" | "mismatch" | "not_evaluated";
    readonly digestFamily: LensPodaDigestFamilyV01;
    readonly computedOver: "decoded_bytes" | null;
    readonly evaluatedAt: string | null;
  };
  readonly doesNotEstablish: readonly string[];
}

const DIGEST_FAMILIES: ReadonlySet<string> = new Set(["blake2s-256", "keccak-256"]);
const INDEX_REPORTS: ReadonlySet<string> = new Set(["present", "absent", "unknown"]);
const TRANSPORT_ENCODINGS: ReadonlySet<string> = new Set(["hex", "base64"]);
const DIGEST_HEX = /^[0-9a-f]{64}$/;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const OPAQUE_REF = /^[a-z0-9][a-z0-9._-]{0,63}$/;
// Single-character negated classes: linear scans with no per-iteration
// backtracking state, safe on multi-megabyte transport bodies.
const NON_HEX_CHAR = /[^0-9a-fA-F]/;
const NON_BASE64_CHAR = /[^A-Za-z0-9+/=]/;
const HEX_RUN = /[0-9a-fA-F]+/g;
const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const MAX_DECODED_BYTES = 2_097_152;
const MAX_LOCATOR_LENGTH = 2048;
const MAX_BODY_TEXT_LENGTH = 1_048_576;
/** Shared runs of this length or longer between an identifier and a private value are refused. */
const MIN_SHARED_PRIVATE_RUN = 8;

const DOES_NOT_ESTABLISH: readonly string[] = [
  "matching_digest_from_presence",
  "matching_digest_from_receipt",
  "publication",
  "current_availability",
  "batch_linkage",
  "settlement",
  "finality",
];

const EVALUATOR_TYPE = "lens_poda_observation";
const INDEX_PROPOSITION = "poda.index_report";
const BYTES_PROPOSITION = "poda.bytes_observed";
const INTEGRITY_PROPOSITION = "poda.local_integrity";
const INDEX_ARTIFACT = "poda-index-report";
const BYTES_ARTIFACT = "poda-retrieved-bytes";
/** A non-2xx GET: an attempt record, not received (or withheld) bytes. */
const ATTEMPT_ARTIFACT = "poda-retrieval-attempt";

const CASE_LIMITATIONS: readonly string[] = [
  "Historical PoDA observation only: each phase is bound to its own recorded capture time and is not a current probe.",
  "Source-reported index presence, retrieved bytes and local integrity are separate observations; none is inferred from another.",
  "No phase establishes publication, current availability, batch linkage, settlement or finality.",
  "Missing phases are recorded as unknown or not observed, never as absent or zero.",
  "The subject digest and private source details are withheld from browser projection; only an authorized opaque subject reference may be shown.",
  "Programmatic Lens projection only; this does not by itself establish NE Maps browser rendering coverage.",
];
const INDEX_LIMITATION =
  "Source-reported index presence is the source's own claim at capture time; it does not imply that bytes were retrieved or that any bytes match the subject digest. The classification is taken from the capture record; the raw response body is not interpreted.";
const BYTES_LIMITATION =
  "Receipt of bytes does not by itself imply a matching digest; integrity is a separate local recomputation over the decoded bytes.";
const INTEGRITY_LIMITATION =
  "Local integrity was recomputed at Lens case construction time over the decoded bytes retrieved at capture time, under the declared transport decoding; input-supplied computed digests, match flags or evaluation times are never accepted.";
const FAMILY_LIMITATION: Readonly<Record<LensPodaDigestFamilyV01, string>> = {
  "blake2s-256": "Digest family: BLAKE2s-256 over decoded bytes; any local recomputation uses the runtime crypto provider after a fixed known-answer check.",
  "keccak-256": "Digest family: Ethereum Keccak-256 (legacy 0x01 padding, not NIST SHA3-256) over decoded bytes; any local recomputation uses a caller-supplied primitive that passed fixed known-answer vectors.",
};
const FAILED_ATTEMPT_LIMITATION =
  "The GET attempt received a non-2xx HTTP response: no bytes were received, so none are withheld and no local integrity check was performed. This does not establish that the subject is absent, unpublished or unavailable.";
const ATTEMPT_ARTIFACT_LIMITATION =
  "Record of a historical GET attempt bound to the exact subject digest that received a non-2xx HTTP response; it carries no payload bytes.";
const INTEGRITY_NOT_EVALUATED_NO_REQUEST =
  "No retrieval observation was supplied; local integrity was not evaluated and is unknown, neither a match nor a mismatch. Index presence never implies a matching digest.";
const INTEGRITY_NOT_EVALUATED_FAILED_ATTEMPT =
  "The GET attempt received a non-2xx HTTP response and no bytes; local integrity was not evaluated and is unknown, neither a match nor a mismatch. Index presence never implies a matching digest.";

// RFC 7693 Appendix B: BLAKE2s-256("abc").
const BLAKE2S_ABC = "508c5e8c327c14e2e1a72ba34eeb452f37458b209ed63a294d999b4c86675982";

function patternBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (i * 37 + 11) & 0xff;
  return out;
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/**
 * Ethereum Keccak-256 known answers: the published empty/"abc" vectors plus
 * the rate-boundary (135/136/137-byte) vectors pinned in the repository's
 * existing Keccak helper tests (independently generated there).
 */
const KECCAK_VECTORS: readonly { readonly input: Uint8Array; readonly hex: string }[] = [
  { input: new Uint8Array(0), hex: "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470" },
  { input: utf8("abc"), hex: "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45" },
  { input: patternBytes(135), hex: "9b6deb2387c86783862216d0205051ba7d41fa4fa70a30e2abfe18ca94d22b22" },
  { input: patternBytes(136), hex: "b8717c6e7605ca3b5a0a94a147127679778a23a4324e53b910263673d0bfb55c" },
  { input: patternBytes(137), hex: "e2d9f409a6d575e1457f9d3f7436081485d5794bf84db179566eea07a8266e8d" },
];

/** Error messages carry constant text and input paths only; never input values. */
function fail(message: string): never {
  throw new TypeError(`@nec/lens: poda ${message}`);
}

function exactFields(
  value: unknown,
  path: string,
  allowed: readonly string[],
  required: readonly string[],
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(`${path} must be a plain object`);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) fail(`${path} must be a plain object`);
  const out: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !allowed.includes(key)) fail(`${path} has an unsupported field`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
      fail(`${path} fields must be enumerable data properties`);
    }
    out[key] = descriptor.value;
  }
  for (const key of required) if (!Object.hasOwn(out, key)) fail(`${path}.${key} is required`);
  return out;
}

function iso(value: unknown, path: string): string {
  if (typeof value !== "string" || !ISO_MS.test(value)) fail(`${path} must be canonical UTC ISO-8601 with milliseconds`);
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== value) {
    fail(`${path} must be canonical UTC ISO-8601 with milliseconds`);
  }
  return value;
}

function httpStatus(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 100 || value > 599) {
    fail(`${path} must be an integer HTTP status 100..599`);
  }
  return value;
}

function is2xx(status: number): boolean {
  return status >= 200 && status <= 299;
}

function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

type KeccakPrimitive = (bytes: Uint8Array) => Uint8Array;

function callKeccak(primitive: KeccakPrimitive, bytes: Uint8Array): string {
  let out: unknown;
  try {
    // A fresh copy: the primitive sees the bytes but cannot mutate the caller's buffer.
    out = primitive(new Uint8Array(bytes));
  } catch {
    fail("trusted Ethereum Keccak-256 primitive threw");
  }
  if (!(out instanceof Uint8Array) || out.length !== 32) fail("trusted Ethereum Keccak-256 primitive must return 32 bytes");
  return toHex(out);
}

function nistSha3Hex(bytes: Uint8Array): string | undefined {
  try {
    return createHash("sha3-256").update(bytes).digest("hex");
  } catch {
    return undefined;
  }
}

/**
 * Verify a caller-supplied Ethereum Keccak-256 primitive against fixed known
 * answers before it is trusted. Rejects NIST SHA3-256 substitutes explicitly.
 */
export function verifyEthereumKeccak256PrimitiveV01(primitive: unknown): KeccakPrimitive {
  if (typeof primitive !== "function") fail("trusted primitives.ethereumKeccak256 must be a function");
  const fn = primitive as KeccakPrimitive;
  const probe = utf8("abc");
  const sha3 = nistSha3Hex(probe);
  if (sha3 !== undefined && callKeccak(fn, probe) === sha3) {
    fail("trusted primitive is NIST SHA3-256, not Ethereum Keccak-256");
  }
  for (const vector of KECCAK_VECTORS) {
    if (callKeccak(fn, vector.input) !== vector.hex) {
      fail("trusted Ethereum Keccak-256 primitive failed a fixed known-answer vector");
    }
  }
  return fn;
}

function blake2s256Hex(bytes: Uint8Array): string {
  try {
    return createHash("blake2s256").update(bytes).digest("hex");
  } catch {
    fail("BLAKE2s-256 is unavailable in this runtime");
  }
}

let blake2sVerified = false;
function assertBlake2sProvider(): void {
  if (blake2sVerified) return;
  if (blake2s256Hex(utf8("abc")) !== BLAKE2S_ABC) fail("runtime BLAKE2s-256 failed its fixed known-answer vector");
  blake2sVerified = true;
}

function decodeTransport(encoding: LensPodaTransportEncodingV01, body: string, path: string): Uint8Array {
  let decoded: Uint8Array;
  if (encoding === "hex") {
    if (body.length > 2 + MAX_DECODED_BYTES * 2 || !body.startsWith("0x") || body.length % 2 !== 0 ||
      NON_HEX_CHAR.test(body.slice(2))) {
      fail(`${path} must be 0x-prefixed even-length hex within the byte limit`);
    }
    decoded = new Uint8Array(Buffer.from(body.slice(2), "hex"));
    if (decoded.length * 2 !== body.length - 2) fail(`${path} must be 0x-prefixed even-length hex within the byte limit`);
  } else {
    if (body.length > Math.ceil(MAX_DECODED_BYTES / 3) * 4 || body.length % 4 !== 0 || NON_BASE64_CHAR.test(body)) {
      fail(`${path} must be canonical base64 within the byte limit`);
    }
    const buffer = Buffer.from(body, "base64");
    // Round-trip equality enforces canonical alphabet, padding and length.
    if (buffer.toString("base64") !== body || buffer.length > MAX_DECODED_BYTES) {
      fail(`${path} must be canonical base64 within the byte limit`);
    }
    decoded = new Uint8Array(buffer);
  }
  // A 2xx response without payload bytes is not a retrieved PoDA payload.
  if (decoded.length === 0) fail(`${path} must decode to at least one byte`);
  return decoded;
}

interface OwnedSubject {
  readonly digestFamily: LensPodaDigestFamilyV01;
  readonly digest: string;
  readonly authorizedSubjectRef: string | null;
}

interface OwnedSource {
  readonly sourceId: string;
  readonly scheme: "https";
}

function readSubject(value: unknown): OwnedSubject {
  const s = exactFields(value, "subject", ["digestFamily", "digest", "authorizedSubjectRef"], ["digestFamily", "digest"]);
  if (typeof s.digestFamily !== "string" || !DIGEST_FAMILIES.has(s.digestFamily)) fail("subject.digestFamily is unsupported");
  if (typeof s.digest !== "string" || !DIGEST_HEX.test(s.digest)) fail("subject.digest must be 64 lowercase hex characters");
  let authorizedSubjectRef: string | null = null;
  if (Object.hasOwn(s, "authorizedSubjectRef")) {
    if (typeof s.authorizedSubjectRef !== "string" || !OPAQUE_REF.test(s.authorizedSubjectRef)) {
      fail("subject.authorizedSubjectRef must be an opaque lowercase identifier");
    }
    authorizedSubjectRef = s.authorizedSubjectRef;
  }
  return { digestFamily: s.digestFamily as LensPodaDigestFamilyV01, digest: s.digest, authorizedSubjectRef };
}

function readSource(value: unknown): OwnedSource {
  const s = exactFields(value, "source", ["sourceId", "scheme"], ["sourceId", "scheme"]);
  if (typeof s.sourceId !== "string" || !IDENTIFIER.test(s.sourceId)) fail("source.sourceId must be an identifier");
  if (s.scheme !== "https") fail("source.scheme must be https");
  return { sourceId: s.sourceId, scheme: "https" };
}

/**
 * Each request is bound INDEPENDENTLY to the declared subject and source. Its
 * binding is never inferred from another record or from a response body.
 */
function readRequest(
  value: unknown,
  path: string,
  method: "POST" | "GET",
  subject: OwnedSubject,
  source: OwnedSource,
  privateValues: string[],
): void {
  const r = exactFields(
    value,
    path,
    ["method", "scheme", "sourceId", "digestFamily", "digest", "locator"],
    ["method", "scheme", "sourceId", "digestFamily", "digest"],
  );
  if (r.method !== method) fail(`${path}.method must be ${method}`);
  if (r.scheme !== "https" || r.scheme !== source.scheme) fail(`${path}.scheme must be https and equal the declared source scheme`);
  if (typeof r.sourceId !== "string" || r.sourceId !== source.sourceId) fail(`${path}.sourceId does not match the declared source`);
  if (typeof r.digestFamily !== "string" || !DIGEST_FAMILIES.has(r.digestFamily)) fail(`${path}.digestFamily is unsupported`);
  if (r.digestFamily !== subject.digestFamily) fail(`${path}.digestFamily does not match the subject digest family`);
  if (typeof r.digest !== "string" || !DIGEST_HEX.test(r.digest)) fail(`${path}.digest must be 64 lowercase hex characters`);
  if (r.digest !== subject.digest) fail(`${path}.digest does not match the exact subject digest`);
  if (Object.hasOwn(r, "locator")) {
    if (typeof r.locator !== "string" || r.locator.length > MAX_LOCATOR_LENGTH || !r.locator.startsWith("https://")) {
      fail(`${path}.locator must be an https locator within the length limit`);
    }
    // The locator travels with the captured request: it must not name a
    // different digest than the declared one (case-insensitive, maximal runs).
    for (const run of r.locator.matchAll(HEX_RUN)) {
      const hex = run[0] ?? "";
      if (hex.length >= 64 && hex.toLowerCase() !== subject.digest) {
        fail(`${path}.locator names a digest other than the exact subject digest`);
      }
    }
    privateValues.push(r.locator);
  }
}

interface OwnedPresence {
  readonly value: LensPodaIndexReportValueV01;
  readonly observedAt: string;
}

function readPresence(value: unknown, subject: OwnedSubject, source: OwnedSource, privateValues: string[]): OwnedPresence {
  const p = exactFields(value, "presence", ["request", "response", "observedAt"], ["request", "response", "observedAt"]);
  readRequest(p.request, "presence.request", "POST", subject, source, privateValues);
  const response = exactFields(p.response, "presence.response", ["httpStatus", "indexReport", "bodyText"], ["httpStatus", "indexReport"]);
  const status = httpStatus(response.httpStatus, "presence.response.httpStatus");
  if (typeof response.indexReport !== "string" || !INDEX_REPORTS.has(response.indexReport)) {
    fail("presence.response.indexReport must be present, absent or unknown");
  }
  if (response.indexReport === "present" && !is2xx(status)) {
    fail("presence.response.indexReport present requires a 2xx httpStatus");
  }
  // Missing is not zero: an error or other non-answer may only be "unknown".
  if (response.indexReport === "absent" && !is2xx(status) && status !== 404) {
    fail("presence.response.indexReport absent requires a 2xx or 404 httpStatus; record other statuses as unknown");
  }
  // The body is accepted for capture completeness only. It is never used to
  // bind the subject: equal bodies for different subjects prove nothing.
  if (Object.hasOwn(response, "bodyText") &&
    (typeof response.bodyText !== "string" || response.bodyText.length > MAX_BODY_TEXT_LENGTH)) {
    fail("presence.response.bodyText must be a string within the length limit");
  }
  return {
    value: response.indexReport as LensPodaIndexReportValueV01,
    observedAt: iso(p.observedAt, "presence.observedAt"),
  };
}

interface OwnedRetrieval {
  readonly retrievedAt: string;
  readonly bytes: Uint8Array | null;
  readonly transportEncoding: LensPodaTransportEncodingV01 | null;
}

function readRetrieval(value: unknown, subject: OwnedSubject, source: OwnedSource, privateValues: string[]): OwnedRetrieval {
  const r = exactFields(value, "retrieval", ["request", "response", "retrievedAt"], ["request", "response", "retrievedAt"]);
  readRequest(r.request, "retrieval.request", "GET", subject, source, privateValues);
  const retrievedAt = iso(r.retrievedAt, "retrieval.retrievedAt");
  const response = exactFields(r.response, "retrieval.response", ["httpStatus", "transportEncoding", "body"], ["httpStatus"]);
  const status = httpStatus(response.httpStatus, "retrieval.response.httpStatus");
  const hasEncoding = Object.hasOwn(response, "transportEncoding");
  const hasBody = Object.hasOwn(response, "body");
  if (!is2xx(status)) {
    if (hasEncoding || hasBody) fail("retrieval.response without a 2xx httpStatus must not carry a body");
    return { retrievedAt, bytes: null, transportEncoding: null };
  }
  if (!hasEncoding || !hasBody) fail("retrieval.response with a 2xx httpStatus requires transportEncoding and body");
  if (typeof response.transportEncoding !== "string" || !TRANSPORT_ENCODINGS.has(response.transportEncoding)) {
    fail("retrieval.response.transportEncoding must be hex or base64");
  }
  if (typeof response.body !== "string") fail("retrieval.response.body must be a string");
  const encoding = response.transportEncoding as LensPodaTransportEncodingV01;
  return { retrievedAt, bytes: decodeTransport(encoding, response.body, "retrieval.response.body"), transportEncoding: encoding };
}

/**
 * Best-effort guard: refuse an identifier that contains a private value, or
 * shares any run of MIN_SHARED_PRIVATE_RUN or more characters with one
 * (case-insensitive), e.g. a source-id fragment, locator host or digest prefix.
 */
function assertNoPrivateValue(value: string, privateValues: readonly string[], path: string): void {
  const lower = value.toLowerCase();
  for (const item of privateValues) {
    const itemLower = item.toLowerCase();
    let leaks = itemLower.length > 0 && lower.includes(itemLower);
    for (let i = 0; !leaks && i + MIN_SHARED_PRIVATE_RUN <= lower.length; i++) {
      leaks = itemLower.includes(lower.slice(i, i + MIN_SHARED_PRIVATE_RUN));
    }
    if (leaks) fail(`${path} must not contain a private source value or the subject digest`);
  }
}

function assessment(
  propositionId: string,
  vocabulary: string,
  value: string,
  basis: string,
  evidenceRef: string,
  evaluatedAt: string,
  verificationMode: string,
  provenanceClass: string,
  limitations: readonly string[],
): LensAssessmentV01 {
  return {
    assessmentId: `assessment.${propositionId}`,
    propositionId,
    evaluator: { type: EVALUATOR_TYPE, version: LENS_PODA_OBSERVATION_VERSION, verificationMode, provenanceClass },
    vocabulary,
    value,
    basis: [basis],
    evidenceRefs: [evidenceRef],
    evaluatedAt,
    limitations: [...limitations],
  };
}

function proposition(
  propositionId: string,
  kind: string,
  statement: string,
  subjectArtifactId: string,
  assessed: LensAssessmentV01 | null,
  limitations: readonly string[],
): LensPropositionV01 {
  return {
    propositionId,
    domain: "poda",
    statement,
    kind,
    subjectRefs: [subjectArtifactId],
    assessments: assessed === null ? [] : [assessed],
    availability: assessed === null ? "unknown" : "available",
    limitations: [...limitations],
  };
}

/**
 * Trusted offline composition: validate and bind one historical PoDA
 * observation to its exact subject, recompute integrity locally over decoded
 * bytes, and return a frozen, validated generic lens-case/v0.1. Use the
 * unchanged generic projectLensBrowserSafeV01 for the browser-safe projection.
 */
export function buildLensCaseFromPodaObservationV01(
  input: BuildLensCaseFromPodaObservationInputV01,
  primitives: LensPodaTrustedPrimitivesV01,
): LensCaseV01 {
  const root = exactFields(
    input,
    "input",
    ["schemaVersion", "caseId", "namespace", "createdAt", "subject", "source", "presence", "retrieval"],
    ["schemaVersion", "caseId", "namespace", "createdAt", "subject", "source"],
  );
  if (root.schemaVersion !== LENS_PODA_OBSERVATION_INPUT_VERSION) fail("input.schemaVersion is unsupported");
  const trusted = exactFields(primitives, "primitives", ["ethereumKeccak256"], ["ethereumKeccak256"]);
  const keccak = verifyEthereumKeccak256PrimitiveV01(trusted.ethereumKeccak256);
  assertBlake2sProvider();

  if (typeof root.caseId !== "string" || !IDENTIFIER.test(root.caseId)) fail("input.caseId must be an identifier");
  if (typeof root.namespace !== "string" || !IDENTIFIER.test(root.namespace)) fail("input.namespace must be an identifier");
  const caseId = root.caseId;
  const namespace = root.namespace;
  const createdAt = iso(root.createdAt, "input.createdAt");
  const subject = readSubject(root.subject);
  const source = readSource(root.source);
  const privateValues: string[] = [source.sourceId, subject.digest];
  const presence = Object.hasOwn(root, "presence") ? readPresence(root.presence, subject, source, privateValues) : null;
  const retrieval = Object.hasOwn(root, "retrieval") ? readRetrieval(root.retrieval, subject, source, privateValues) : null;

  const bytes = retrieval === null ? null : retrieval.bytes;
  // The recomputation below runs in THIS call: it is stamped with the Lens
  // construction time, never with a caller-declared (possibly backdated) time.
  const integrityEvaluatedAt = bytes === null ? null : createdAt;

  // Authorized identifiers must not smuggle private values into a browser.
  assertNoPrivateValue(caseId, privateValues, "input.caseId");
  assertNoPrivateValue(namespace, privateValues, "input.namespace");
  if (subject.authorizedSubjectRef !== null) {
    assertNoPrivateValue(subject.authorizedSubjectRef, privateValues, "subject.authorizedSubjectRef");
  }

  const createdMs = Date.parse(createdAt);
  for (const [time, path] of [
    [presence?.observedAt ?? null, "presence.observedAt"],
    [retrieval?.retrievedAt ?? null, "retrieval.retrievedAt"],
  ] as const) {
    if (time !== null && Date.parse(time) > createdMs) fail(`${path} must not be later than input.createdAt`);
  }

  // Local integrity: computed HERE over the decoded bytes, never taken from input.
  let integrity: "match" | "mismatch" | "not_evaluated" = "not_evaluated";
  if (bytes !== null) {
    const computed = subject.digestFamily === "blake2s-256" ? blake2s256Hex(bytes) : callKeccak(keccak, bytes);
    integrity = computed === subject.digest ? "match" : "mismatch";
  }

  const subjectArtifactId = subject.authorizedSubjectRef === null
    ? "poda-subject"
    : `poda-subject:${subject.authorizedSubjectRef}`;
  const familyLimitation = FAMILY_LIMITATION[subject.digestFamily];

  const observation: LensPodaObservationV01 = {
    schemaVersion: LENS_PODA_OBSERVATION_VERSION,
    subject: {
      digestFamily: subject.digestFamily,
      digest: subject.digest,
      subjectArtifactId,
      authorizedSubjectRef: subject.authorizedSubjectRef,
    },
    indexReport: presence === null
      ? { status: "not_observed", value: null, observedAt: null }
      : { status: "source_reported", value: presence.value, observedAt: presence.observedAt },
    bytesObserved: retrieval === null
      ? { status: "not_observed", retrievedAt: null, transportEncoding: null, decodedByteLength: null }
      : {
          status: bytes === null ? "not_retrieved" : "retrieved",
          retrievedAt: retrieval.retrievedAt,
          transportEncoding: retrieval.transportEncoding,
          decodedByteLength: bytes === null ? null : bytes.length,
        },
    localIntegrity: {
      status: integrity,
      digestFamily: subject.digestFamily,
      computedOver: bytes === null ? null : "decoded_bytes",
      evaluatedAt: integrityEvaluatedAt,
    },
    doesNotEstablish: [...DOES_NOT_ESTABLISH],
  };

  const artifacts: LensArtifactRefV01[] = [
    {
      artifactId: subjectArtifactId,
      artifactType: "poda_subject",
      artifactDigest: null,
      locatorClass: "none",
      locatorRef: null,
      availability: "unknown",
      limitations: [
        "The exact subject digest is bound at import and carried only in the programmatic extension; it is never projected to a browser.",
        familyLimitation,
      ],
    },
    ...(presence === null ? [] : [{
      artifactId: INDEX_ARTIFACT,
      artifactType: "poda_index_presence_report",
      artifactDigest: null,
      locatorClass: "none",
      locatorRef: null,
      sourceObservedAt: presence.observedAt,
      availability: "redacted" as const,
      limitations: ["The raw source response is not embedded; only the source-reported classification is retained."],
    }]),
    // Received bytes are withheld ("redacted"). A failed attempt received
    // nothing, so it is a distinct attempt record and never "redacted" bytes.
    ...(retrieval === null ? [] : bytes === null ? [{
      artifactId: ATTEMPT_ARTIFACT,
      artifactType: "poda_retrieval_attempt",
      artifactDigest: null,
      locatorClass: "none",
      locatorRef: null,
      sourceObservedAt: retrieval.retrievedAt,
      availability: "unknown" as const,
      limitations: [ATTEMPT_ARTIFACT_LIMITATION, FAILED_ATTEMPT_LIMITATION],
    }] : [{
      artifactId: BYTES_ARTIFACT,
      artifactType: "poda_retrieved_bytes",
      artifactDigest: null,
      locatorClass: "none",
      locatorRef: null,
      sourceObservedAt: retrieval.retrievedAt,
      availability: "redacted" as const,
      limitations: ["Retrieved bytes are not embedded; only their decoded length and the local integrity outcome are retained."],
    }]),
  ];

  const propositions: LensPropositionV01[] = [
    proposition(
      INDEX_PROPOSITION,
      "poda.source_reported_index_presence",
      "Historical source-reported PoDA index presence for a POST request bound to the exact subject digest.",
      subjectArtifactId,
      presence === null ? null : assessment(
        INDEX_PROPOSITION, "lens_poda_index_report/v0.1", presence.value, "source_report", INDEX_ARTIFACT,
        presence.observedAt, "historical_source_report", "source_reported", [INDEX_LIMITATION],
      ),
      presence === null
        ? [INDEX_LIMITATION, "No index presence observation was supplied; presence is unknown, not absent."]
        : [INDEX_LIMITATION],
    ),
    proposition(
      BYTES_PROPOSITION,
      "poda.retrieved_bytes",
      "Historical retrieval of bytes by a GET request bound to the exact subject digest from the declared PoDA source.",
      subjectArtifactId,
      retrieval === null ? null : bytes === null
        ? assessment(
            BYTES_PROPOSITION, "lens_poda_bytes_observed/v0.1", "not_retrieved",
            "historical_non_2xx_retrieval_attempt", ATTEMPT_ARTIFACT, retrieval.retrievedAt, "historical_retrieval_record",
            "captured_retrieval", [BYTES_LIMITATION, FAILED_ATTEMPT_LIMITATION],
          )
        : assessment(
            BYTES_PROPOSITION, "lens_poda_bytes_observed/v0.1", "retrieved",
            "historical_retrieval", BYTES_ARTIFACT, retrieval.retrievedAt, "historical_retrieval_record",
            "captured_retrieval", [BYTES_LIMITATION],
          ),
      retrieval === null
        ? [BYTES_LIMITATION, "No retrieval observation was supplied; byte receipt is unknown, not absent."]
        : bytes === null
          ? [BYTES_LIMITATION, FAILED_ATTEMPT_LIMITATION]
          : [BYTES_LIMITATION],
    ),
    proposition(
      INTEGRITY_PROPOSITION,
      "poda.local_integrity",
      "Local offline recomputation of the subject digest family over the decoded retrieved bytes, compared with the exact subject digest.",
      subjectArtifactId,
      integrity === "not_evaluated" || integrityEvaluatedAt === null ? null : assessment(
        INTEGRITY_PROPOSITION, "lens_poda_local_integrity/v0.1", integrity,
        "local_recomputation_over_decoded_bytes", BYTES_ARTIFACT, integrityEvaluatedAt,
        "local_offline_recomputation", "lens_trusted_composition", [INTEGRITY_LIMITATION, familyLimitation],
      ),
      // INTEGRITY_LIMITATION describes a recomputation that happened; it is
      // attached only when one did.
      integrity === "not_evaluated"
        ? [retrieval === null ? INTEGRITY_NOT_EVALUATED_NO_REQUEST : INTEGRITY_NOT_EVALUATED_FAILED_ATTEMPT, familyLimitation]
        : [INTEGRITY_LIMITATION, familyLimitation],
    ),
  ];

  const openQuestions: LensOpenQuestionV01[] = [
    ...(presence === null ? [{
      questionId: `${INDEX_PROPOSITION}.unobserved`,
      domain: "poda",
      status: "awaiting_evidence" as const,
      relatedPropositionRefs: [INDEX_PROPOSITION],
      reason: "No historical index presence observation was supplied.",
    }] : []),
    ...(retrieval === null ? [{
      questionId: `${BYTES_PROPOSITION}.unobserved`,
      domain: "poda",
      status: "awaiting_evidence" as const,
      relatedPropositionRefs: [BYTES_PROPOSITION],
      reason: "No historical retrieval observation was supplied.",
    }] : []),
    ...(integrity === "not_evaluated" ? [{
      questionId: `${INTEGRITY_PROPOSITION}.not_evaluated`,
      domain: "poda",
      status: "awaiting_evidence" as const,
      relatedPropositionRefs: [INTEGRITY_PROPOSITION],
      reason: retrieval === null
        ? "No retrieved bytes were available for local integrity recomputation."
        : "The GET attempt received a non-2xx HTTP response and no bytes; local integrity could not be recomputed.",
    }] : []),
  ];

  const body = {
    schemaVersion: LENS_CASE_SCHEMA_VERSION,
    caseId,
    namespace,
    createdAt,
    constructionTimeMeaning: "Lens case construction time only; not source-event time.",
    artifacts,
    sourceClaims: [],
    propositions,
    relations: [],
    openQuestions,
    limitations: [...CASE_LIMITATIONS],
    TARGET_CORE_MUTATIONS,
    extensions: { [LENS_PODA_OBSERVATION_EXTENSION]: observation },
  };
  const revision = { ...body, revisionDigest: hubRevisionDigestV01(body) } satisfies LensCaseV01;
  validateLensCaseV01(revision);
  return deepFreeze(revision) as LensCaseV01;
}
