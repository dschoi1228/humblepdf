// Asks before a web or mail link of the PDF is opened (M17, D52): the real address is shown,
// since the text on the page may say something else.
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { confirmLink, useLinkPrompt } from "../app/linkActions";
import { useStrings } from "../i18n";

export function LinkDialog() {
  const t = useStrings();
  const url = useLinkPrompt((s) => s.url);
  return (
    <Dialog open={url !== null} onOpenChange={(open) => !open && confirmLink(false)}>
      <DialogContent data-testid="link-dialog">
        <DialogHeader>
          <DialogTitle>{t.links.title}</DialogTitle>
          <DialogDescription>{t.links.question}</DialogDescription>
        </DialogHeader>
        <p className="rounded bg-neutral-100 px-3 py-2 font-mono text-sm break-all text-neutral-800" data-testid="link-url">
          {url}
        </p>
        <DialogFooter>
          <Button variant="ghost" onClick={() => confirmLink(false)} data-testid="link-cancel">
            {t.links.cancel}
          </Button>
          <Button onClick={() => confirmLink(true)} data-testid="link-open">
            {t.links.open}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
