import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FailureDiagnosisPanel } from "./FailureDiagnosisPanel";

describe("FailureDiagnosisPanel", () => {
  it("shows the classification, recorded evidence, and retryability", () => {
    render(<FailureDiagnosisPanel diagnosis={{
      classification: "MISSING_SOURCE",
      evidence: { error: "Dataset source object is unavailable" },
      explanation: "The recorded failure reports a missing source object.",
      retryable: true,
    }} />);
    expect(screen.getByText("Diagnosis: MISSING SOURCE")).toBeInTheDocument();
    expect(screen.getByText("Dataset source object is unavailable")).toBeInTheDocument();
    expect(screen.getByLabelText("Retryable")).toBeInTheDocument();
  });

  it("renders repair proposals as drafts without an apply action", () => {
    render(<FailureDiagnosisPanel diagnosis={{
      classification: "SCHEMA_DRIFT",
      evidence: { schema_diff: { table: "orders", removed_columns: ["legacy_id"], added_columns: [], type_changes: [] } },
      explanation: "The recorded schema differs from the previous successful run.",
      retryable: false,
      repair_suggestion: { status: "DRAFT", requires_human_approval: true },
    }} />);
    expect(screen.getByText(/removed columns:/)).toBeInTheDocument();
    expect(screen.getByText(/draft only/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Not retryable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /apply/i })).not.toBeInTheDocument();
  });
});
