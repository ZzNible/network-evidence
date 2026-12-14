/**
 * Narrow, typed, deterministic SDK summary of one HISTORICAL PoDA (DA-C)
 * observation. The summary is derived only by running the existing trusted
 * importer (buildLensCaseFromPodaObservationV01) in the same call; it never
 * accepts a Lens case, an observation or any flag deserialized from elsewhere.
 *
 * Three phases stay separate and are never inferred from each other:
 * source-reported index presence, observed retrieval of bytes, and content
 * binding (a local recomputation of the subject digest family over the
 * decoded bytes, performed by the importer).
 *
 * Only an explicit allowlist of fields is copied. The subject digest, source
 * identifiers, locators, response bodies and retrieved bytes are never part
 * of the summary, its serialization or its error messages. Nothing here
 * establishes publication, current availability, batch linkage, settlement
 * or finality.
 */
import { deepFreeze } from "@nec/core";

import { canonicalHubJsonV01 } from "./canonical.js";
import {
  LENS_PODA_OBSERVATION_EXTENSION,
  buildLensCaseFromPodaObservationV01,
  type BuildLensCaseFromPodaObservationInputV01,
  type LensPodaDigestFamilyV01,
  type LensPodaIndexReportValueV01,
  type LensPodaObservationV01,
  type LensPodaTrustedPrimitivesV01,
} from "./poda-observation.js";

export const LENS_PODA_SUMMARY_VERSION = "lens-poda-summary/v0.1" as const;

export interface LensPodaSummaryV01 {
  readonly schemaVersion: typeof LENS_PODA_SUMMARY_VERSION;
  readonly caseId: string;
  readonly digestFamily: LensPodaDigestFamilyV01;
  /** Caller-authorized opaque reference only; never the subject digest. */
  readonly authorizedSubjectRef: string | null;
  /** The source's own historical claim; never implies retrieval or content binding. */
  readonly reportedPresence: {
    readonly status: "source_reported" | "not_observed";
    readonly value: LensPodaIndexReportValueV01 | null;
    readonly observedAt: string | null;
  };
  /** "not_retrieved" is a failed (non-2xx) attempt; "not_observed" means no attempt was supplied. */
  readonly observedRetrieval: {
    readonly status: "retrieved" | "not_retrieved" | "not_observed";
    readonly retrievedAt: string | null;
    readonly decodedByteLength: number | null;
  };
  /** Independently recomputed by the importer over decoded bytes; never taken from input. */
  readonly contentBinding: {
    readonly status: "match" | "mismatch" | "not_evaluated";
    readonly computedOver: "decoded_bytes" | null;
    readonly evaluatedAt: string | null;
  };
  readonly doesNotEstablish: readonly string[];
}

/** Summaries produced by this module; the serializer refuses anything else. */
const ISSUED = new WeakSet<object>();

function fail(message: string): never {
  throw new TypeError(`@nec/lens: poda summary ${message}`);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) fail(`${path} is unsupported`);
  return value as T;
}

function timeOrNull(value: unknown, path: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string") fail(`${path} must be a string or null`);
  return value;
}

/**
 * Run the trusted importer on caller-created synthetic or captured input and
 * return a frozen allowlisted summary of its observation. Importer errors are
 * propagated unchanged (they carry constant text and input paths only).
 */
export function summarizeLensPodaObservationV01(
  input: BuildLensCaseFromPodaObservationInputV01,
  primitives: LensPodaTrustedPrimitivesV01,
): LensPodaSummaryV01 {
  const lens = buildLensCaseFromPodaObservationV01(input, primitives);
  const obs = lens.extensions?.[LENS_PODA_OBSERVATION_EXTENSION] as LensPodaObservationV01 | undefined;
  if (obs === undefined) fail("observation is missing");

  const retrievalStatus = oneOf(obs.bytesObserved.status, ["retrieved", "not_retrieved", "not_observed"], "observedRetrieval.status");
  const bindingStatus = oneOf(obs.localIntegrity.status, ["match", "mismatch", "not_evaluated"], "contentBinding.status");
  // A content binding outcome exists only for bytes that were actually retrieved.
  if ((bindingStatus === "not_evaluated") !== (retrievalStatus !== "retrieved")) fail("phases are inconsistent");

  const summary: LensPodaSummaryV01 = {
    schemaVersion: LENS_PODA_SUMMARY_VERSION,
    caseId: lens.caseId,
    digestFamily: oneOf(obs.subject.digestFamily, ["blake2s-256", "keccak-256"], "digestFamily"),
    authorizedSubjectRef: obs.subject.authorizedSubjectRef,
    reportedPresence: {
      status: oneOf(obs.indexReport.status, ["source_reported", "not_observed"], "reportedPresence.status"),
      value: obs.indexReport.value === null
        ? null
        : oneOf<LensPodaIndexReportValueV01>(obs.indexReport.value, ["present", "absent", "unknown"], "reportedPresence.value"),
      observedAt: timeOrNull(obs.indexReport.observedAt, "reportedPresence.observedAt"),
    },
    observedRetrieval: {
      status: retrievalStatus,
      retrievedAt: timeOrNull(obs.bytesObserved.retrievedAt, "observedRetrieval.retrievedAt"),
      decodedByteLength: retrievalStatus === "retrieved" ? obs.bytesObserved.decodedByteLength : null,
    },
    contentBinding: {
      status: bindingStatus,
      computedOver: bindingStatus === "not_evaluated" ? null : "decoded_bytes",
      evaluatedAt: bindingStatus === "not_evaluated" ? null : timeOrNull(obs.localIntegrity.evaluatedAt, "contentBinding.evaluatedAt"),
    },
    doesNotEstablish: [...obs.doesNotEstablish],
  };
  deepFreeze(summary);
  ISSUED.add(summary);
  return summary;
}

/**
 * Deterministic sorted-key JSON of a summary returned by
 * summarizeLensPodaObservationV01. Deserialized or hand-built objects are
 * refused: a declared flag is never blessed as an evaluated outcome.
 */
export function serializeLensPodaSummaryV01(summary: LensPodaSummaryV01): string {
  if (summary === null || typeof summary !== "object" || !ISSUED.has(summary)) {
    fail("must come from summarizeLensPodaObservationV01");
  }
  return canonicalHubJsonV01(summary);
}
