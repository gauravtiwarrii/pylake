import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OverallTrustScore } from "./OverallTrustScore";
import { describeMetric } from "./metric-text";
import { TrustMethod, TrustMetricCard } from "./TrustMetricCard";
import { TrustRuleEditor, validateRuleConfig } from "./TrustRuleEditor";

describe("Trust Passport components", () => {
  it("does not show a score for a NOT MEASURED metric", () => {
    render(<TrustMetricCard name="freshness" metric={{ status: "NOT_MEASURED", score: null, value: null, detail: "No target configured", basis: "Freshness target required" }} />);
    expect(screen.getByText("Not measured")).toBeInTheDocument();
    expect(screen.getByText("No target configured")).toBeInTheDocument();
    expect(screen.queryByText(/^\d/)).not.toBeInTheDocument();
    expect(screen.queryByText("100.0")).not.toBeInTheDocument();
  });

  it("says what each measure found and keeps the calculation", () => {
    const metric = (value: unknown, score: number | null = 97) => ({ status: score === null ? "NOT_MEASURED" as const : "MEASURED" as const, score, value, detail: "API detail", basis: "API basis" });
    expect(describeMetric("completeness", metric({ column_null_percent: { id: 0, region: 4, note: 12.34 } }))).toBe("2 columns have empty values. Most are in note (12.3%) and region (4%).");
    expect(describeMetric("completeness", metric({ column_null_percent: { id: 0 } }, 100))).toBe("Every value is filled in.");
    expect(describeMetric("uniqueness", metric({ duplicate_rows: 1, sample_rows: 1200 }))).toBe("1 of 1,200 rows repeats another row exactly.");
    expect(describeMetric("validity", metric({ enabled_rules: 0 }, null))).toBe("Add a quality rule below to measure this.");
    expect(describeMetric("freshness", metric({ age_hours: 5.2, target_hours: 24 }))).toBe("5 hours old when measured. Your target is 24 hours.");
    expect(describeMetric("schema_stability", metric({ history_entries: 1 }, null))).toBe("Needs two recorded schemas to compare. One is recorded so far.");
    expect(describeMetric("something_new", metric({ x: 1 }))).toBe("API detail");
    render(<TrustMethod metrics={[["uniqueness", metric(null)]]} />);
    expect(screen.getByText("API basis")).toBeInTheDocument();
  });

  it("renders the overall score with an accessible label", () => {
    render(<OverallTrustScore score={82.5} />);
    expect(screen.getByRole("img", { name: "Overall trust score 82.5 out of 100" })).toBeInTheDocument();
    expect(screen.getByText("83")).toBeInTheDocument();
  });

  it("validates rule configuration before submission", async () => {
    expect(validateRuleConfig("RANGE", "{\"min\":5,\"max\":2}")).toMatch(/Range needs/);
    expect(validateRuleConfig("REGEX", "{\"pattern\":\"[\"}")).toBe("Regex pattern is invalid.");
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TrustRuleEditor rules={[]} canEdit onSave={onSave} onToggle={vi.fn()} onDelete={vi.fn()} freshness={null} onFreshness={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Add rule" })).toBeEnabled();
  });
});
