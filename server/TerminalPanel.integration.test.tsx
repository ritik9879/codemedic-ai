// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TerminalPanel } from "../client/src/components/TerminalPanel";

const terminalCapture = vi.hoisted(() => ({ current: null as any }));

vi.mock("xterm", () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    options: { scrollback?: number } = {};
    clear = vi.fn();
    write = vi.fn();
    focus = vi.fn();
    dispose = vi.fn();
    getSelection = vi.fn(() => "selected text");
    loadAddon = vi.fn();
    open = vi.fn();
    onData = vi.fn(() => ({ dispose: vi.fn() }));
    scrollToBottom = vi.fn();
    constructor() { terminalCapture.current = this; }
  },
}));
vi.mock("xterm-addon-fit", () => ({ FitAddon: class { fit = vi.fn(); } }));


afterEach(() => cleanup());

describe("TerminalPanel", () => {
  it("supports copy and paste through the clipboard", async () => {
    const writeText = vi.fn(async () => undefined);
    const readText = vi.fn(async () => "pasted input");
    Object.assign(navigator, { clipboard: { writeText, readText } });
    render(<TerminalPanel output="hello" status="running" running onInput={vi.fn()} onClear={vi.fn()} onStop={vi.fn()} onRestart={vi.fn()} onResize={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Copy terminal/i }));
    fireEvent.click(screen.getByRole("button", { name: /Paste into terminal/i }));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(writeText).toHaveBeenCalledWith("selected text");
    expect(readText).toHaveBeenCalled();
  });

  it("supports clear, scrollback, stop, restart, and resize", () => {
    const onClear = vi.fn();
    const onStop = vi.fn();
    const onRestart = vi.fn();
    const onResize = vi.fn();
    render(<TerminalPanel output="hello" status="running" running onInput={vi.fn()} onClear={onClear} onStop={onStop} onRestart={onRestart} onResize={onResize} />);
    fireEvent.click(screen.getByRole("button", { name: /Clear terminal/i }));
    fireEvent.click(screen.getByRole("button", { name: /Scrollback/i }));
    fireEvent.click(screen.getByRole("button", { name: /Stop execution/i }));
    fireEvent.click(screen.getByRole("button", { name: /Restart terminal/i }));
    expect(terminalCapture.current.clear).toHaveBeenCalled();
    expect(terminalCapture.current.options.scrollback).toBe(0);
    expect(onClear).toHaveBeenCalled();
    expect(onStop).toHaveBeenCalled();
    expect(onRestart).toHaveBeenCalled();
    expect(onResize).toHaveBeenCalledWith(80, 24);
  });
});
