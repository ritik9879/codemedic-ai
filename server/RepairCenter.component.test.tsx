// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RepairCenter } from "../client/src/components/RepairCenter";

const models = ["openai/gpt-oss-20b", "llama-3.3-70b-versatile"];

describe("RepairCenter", () => {
  it("renders the repair workflow and sends the selected model and error context", () => {
    const onRepair = vi.fn();
    const onModelChange = vi.fn();
    const onErrorChange = vi.fn();
    render(<RepairCenter models={models} selectedModel={models[0]} error="NameError: name is not defined" histories={[{ id: 1, model: models[0], createdAt: new Date("2026-08-17T00:00:00Z") }]} isRepairing={false} onModelChange={onModelChange} onErrorChange={onErrorChange} onRepair={onRepair} onOpenHistory={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Repair Center" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Repair with LLM/i })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /repair model/i })).toBeTruthy();
    expect(screen.getByText(/NameError/)).toBeTruthy();
    expect(screen.getAllByText(models[0]).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /Repair with LLM/i }));
    expect(onRepair).toHaveBeenCalledOnce();
  });

  it("exposes repair history as selectable entries", () => {
    const onOpenHistory = vi.fn();
    const onDeleteHistory = vi.fn();
    const onRestoreHistory = vi.fn();
    render(<RepairCenter models={models} selectedModel={models[0]} error="" histories={[{ id: 7, model: models[1], createdAt: new Date("2026-08-17T00:00:00Z") }]} isRepairing={false} onModelChange={vi.fn()} onErrorChange={vi.fn()} onRepair={vi.fn()} onOpenHistory={onOpenHistory} onDeleteHistory={onDeleteHistory} onRestoreHistory={onRestoreHistory} />);
    fireEvent.click(screen.getByRole("button", { name: /Open repair history llama-3\.3-70b-versatile/i }));
    expect(onOpenHistory).toHaveBeenCalledWith(7);
    fireEvent.click(screen.getByRole("button", { name: /Restore repair history 7/i }));
    expect(onRestoreHistory).toHaveBeenCalledWith(7);
    fireEvent.click(screen.getByRole("button", { name: /Delete repair history 7/i }));
    expect(onDeleteHistory).toHaveBeenCalledWith(7);
  });
});
