import type { ReactNode } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";

/** Only the caller's successful save or Cancel action may close this dialog. */
export function SavedBriefModeDialog({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <Dialog open={open}>
      <DialogContent
        className="z-[301] max-h-[85vh] overflow-y-auto sm:max-w-[720px] [&>button]:hidden"
        overlayClassName="z-[300]"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}