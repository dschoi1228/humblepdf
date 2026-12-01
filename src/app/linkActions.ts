// Following a link of the source PDF (M17, SPEC 6.2, D52). Places in the document scroll the
// view there; web and mail addresses open in the system's program after the user confirms
// the address; anything else is refused.
import { toast } from "sonner";
import { create } from "zustand";
import type { Page } from "../bindings/Page";
import { backend } from "../backend";
import { isBackendError } from "../backend/types";
import { errorMessage, strings } from "../i18n";
import { useDocumentStore } from "../state/documentStore";
import { useViewStore } from "../state/viewStore";
import { namedTarget, placePoint, resolveDest, type PageLink } from "../viewer/links";
import { loadSource } from "../viewer/sourceCache";

/** The address waiting for the user's yes in the link dialog. */
export const useLinkPrompt = create<{ url: string | null }>(() => ({ url: null }));

export function confirmLink(open: boolean): void {
  const url = useLinkPrompt.getState().url;
  useLinkPrompt.setState({ url: null });
  if (!open || !url) return;
  backend.openLink(url).catch((e) => {
    toast.error(strings().links.failed, { description: errorMessage(isBackendError(e) ? e.code : "generic") });
  });
}

/** Follows `link`, found on document page `from` (0-based). */
export async function followLink(link: PageLink, from: number): Promise<void> {
  const t = strings().links;
  const { doc, sources } = useDocumentStore.getState();
  const target = link.target;
  switch (target.kind) {
    case "url":
      useLinkPrompt.setState({ url: target.url });
      return;
    case "blocked":
      toast.info(t.blocked);
      return;
    case "named": {
      const to = namedTarget(target.action, from, doc.pages.length);
      if (to !== null) useViewStore.getState().goToPage(to);
      return;
    }
    case "dest": {
      const page = doc.pages[from];
      const meta = page && sources[page.sourceId];
      if (!meta) return;
      const src = await loadSource(meta);
      const place = src.kind === "pdf" ? await resolveDest(src.doc, target.dest) : null;
      // The same page of the same file, wherever it is in the document now.
      const current = useDocumentStore.getState().doc.pages;
      const to = place ? current.findIndex((p: Page) => p.sourceId === page.sourceId && p.pageIndex === place.pageIndex) : -1;
      if (!place || to < 0) {
        toast.info(t.missingPage);
        return;
      }
      useViewStore.getState().goToPage(to, placePoint(place.at, current[to].box));
      return;
    }
  }
}

/** Tooltip of a link: its address, or where it goes. */
export function linkTitle(link: PageLink): string {
  const t = strings().links;
  switch (link.target.kind) {
    case "url":
    case "blocked":
      return link.target.url;
    case "named":
      return t.named[link.target.action];
    case "dest":
      return t.goTo;
  }
}
