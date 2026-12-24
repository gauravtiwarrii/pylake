import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Markdown } from "./markdown";

describe("Markdown", () => {
  it("renders tables with headers and missing cells", () => {
    render(<Markdown text={"| Column | Meaning |\n| --- | :---: |\n| region | Sales region |\n| note |"} />);
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Column", "Meaning"]);
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByRole("cell", { name: "Sales region" })).toBeInTheDocument();
  });

  it("nests lists and keeps ordered numbering across a gap", () => {
    const { container } = render(<Markdown text={"1. Load\n   - check types\n   - check nulls\n\n2. Clean"} />);
    const [first, second] = [...container.querySelectorAll("ol")];
    expect(within(first).getAllByRole("listitem")).toHaveLength(3);
    expect(second.start).toBe(2);
  });

  it("offers actions only on finished code and never interprets HTML", () => {
    const actions = (code: string) => <button type="button">Open {code}</button>;
    const { rerender, container } = render(<Markdown text={"```sql\nSELECT 1"} codeActions={actions} />);
    expect(screen.queryByRole("button", { name: /Open/ })).not.toBeInTheDocument();
    expect(container.querySelector("pre")).toHaveTextContent("SELECT 1");
    rerender(<Markdown text={"```sql\nSELECT 1\n```\n<img src=x onerror=alert(1)>"} codeActions={actions} />);
    expect(screen.getByRole("button", { name: "Open SELECT 1" })).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it("links only to web addresses", () => {
    render(<Markdown text={"[docs](https://duckdb.org) and [bad](javascript:alert(1))"} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "docs" })).toHaveAttribute("href", "https://duckdb.org");
  });

  it("does not read multiplication or snake_case names as emphasis", () => {
    const { container } = render(<Markdown text={"order_total_amount is quantity * price * rate"} />);
    expect(container.querySelector("em")).toBeNull();
  });
});
