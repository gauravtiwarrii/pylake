import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PipelineGraph } from "./pipeline-graph";
import { ResultDistribution } from "./result-distribution";

const source = { step_key: "source", name: "Import", step_type: "SOURCE", dependencies_json: [], configuration_json: {} };
describe("Workspace inspection", () => {
  it("resolves a dependency even when the dependent step is listed first", () => {
    render(<PipelineGraph steps={[{ ...source, step_key: "clean", name: "Clean", dependencies_json: ["source"] }, source]} />);
    fireEvent.click(screen.getByRole("button", { name: /Clean/ }));
    expect(screen.getByText("Depends on source")).toBeInTheDocument();
  });
  it("reports a cycle", () => {
    render(<PipelineGraph steps={[{ ...source, dependencies_json: ["source"] }]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("cycle");
  });
  it("counts only returned rows and updates the selected field", () => {
    render(<ResultDistribution columns={[{name:"status"}, {name:"value"}]} rows={[{status:"ok",value:null},{status:"ok",value:4}]} />);
    expect(screen.getByText("Top 1 values in 2 returned rows")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Column"), {target:{value:"value"}});
    expect(screen.getByText("NULL")).toBeInTheDocument();
    expect(screen.getByText("Top 2 values in 2 returned rows")).toBeInTheDocument();
  });
});
