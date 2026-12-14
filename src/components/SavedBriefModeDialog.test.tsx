// @vitest-environment happy-dom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { SavedBriefModeDialog } from "./SavedBriefModeDialog";

afterEach(cleanup);
function PracticeDialog() {
  const [open, setOpen] = useState(true);
  return <SavedBriefModeDialog open={open}>
    <DialogTitle>Marlowe practice mode</DialogTitle>
    <DialogDescription>Choose a mode.</DialogDescription>
    <input aria-label="Practice field" />
    <button onClick={() => setOpen(false)}>Cancel</button>
    <button onClick={() => setOpen(false)}>Save mode and run</button>
  </SavedBriefModeDialog>;
}

describe("saved-brief mode dialog", () => {
  it("keeps the box open during field interaction, Escape and outside clicks", () => {
    render(<PracticeDialog />);
    const field = screen.getByLabelText("Practice field");
    fireEvent.pointerDown(field);
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: "Marlowe practice" } });
    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect((screen.getByLabelText("Practice field") as HTMLInputElement).value).toBe("Marlowe practice");
  });
  for (const action of ["Cancel", "Save mode and run"]) {
    it(`closes only when ${action} explicitly closes it`, () => {
      render(<PracticeDialog />);
      fireEvent.click(screen.getByRole("button", { name: action }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  }
});