import { describe, expect, it } from "vitest";
import { decodeProjectSnapshot } from "./project";
import { decodeStoredJson } from "./db";

const snapshot = { projectName: "demo", files: [{ path: "main.py", content: "print(1)", language: "python" }], activePath: "main.py" };
const validationScore = { score: 92, maxScore: 100, normalizedScore: 92, categoryBreakdown: [], penalties: [], bonuses: [], missingEvidence: [], blockingEvidence: [], methodologyVersion: "validation-score-v1" };

describe("MariaDB JSON compatibility", () => {
  it("decodes project snapshots returned as JSON strings and preserves objects", () => {
    expect(decodeProjectSnapshot(JSON.stringify(snapshot))).toEqual(snapshot);
    expect(decodeProjectSnapshot(snapshot)).toEqual(snapshot);
  });

  it("decodes persisted validation score values returned as JSON strings", () => {
    expect(decodeStoredJson<typeof validationScore>(JSON.stringify(validationScore))).toEqual(validationScore);
    expect(decodeStoredJson<typeof validationScore>(validationScore)).toEqual(validationScore);
  });
});
