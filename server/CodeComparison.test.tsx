// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CodeComparison, buildDiffRows } from "../client/src/components/CodeComparison";

describe("CodeComparison", () => {
  it("classifies aligned changes as added, deleted, and modified", () => {
    const rows = buildDiffRows("keep\ndeleted\nkeep two\nmodified before\nremoved only", "keep\nkeep two\nmodified after\nadded\nkeep three");
    expect(rows.some(row => row.kind === "MODIFIED")).toBe(true);
    expect(rows.some(row => row.kind === "DELETED")).toBe(true);
    const modified = rows.find(row => row.kind === "MODIFIED");
    expect(modified?.left.text).toBe("modified before");
    expect(modified?.right.text).toBe("modified after");
    expect(rows.find(row => row.kind === "DELETED")?.left.text).toBe("deleted");
    const addedOnly = buildDiffRows("keep", "keep\nadded");
    const deletedOnly = buildDiffRows("keep\ndeleted", "keep");
    expect(addedOnly.find(row => row.kind === "ADDED")?.right.text).toBe("added");
    expect(deletedOnly.find(row => row.kind === "DELETED")?.left.text).toBe("deleted");
  });

  it("renders a professional two-pane comparison with accessible change legend", () => {
    render(<CodeComparison before={{ path: "main.py", content: "keep\ndeleted\nkeep two\nmodified before\nremoved only" }} after={{ path: "main.py", content: "keep\nkeep two\nmodified after\nadded\nkeep three" }} />);
    expect(screen.getByRole("region", { name: /code comparison/i })).toBeTruthy();
    expect(screen.getByText(/Added \d+/)).toBeTruthy();
    expect(screen.getByText(/Deleted \d+/)).toBeTruthy();
    expect(screen.getByText(/Modified \d+/)).toBeTruthy();
    expect(screen.getAllByText("modified before").length).toBe(1);
    expect(screen.getAllByText("modified after").length).toBe(1);
    expect(screen.getByText("added")).toBeTruthy();
    expect(screen.getByText("deleted")).toBeTruthy();
  });
});
