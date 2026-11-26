// Tool selection from the edit bar and the keyboard (SPEC 6.4, D31).
import { useEditorStore } from "../editor/editorStore";
import { isTextMarkupTool, type Tool } from "../editor/tools";
import { useSignatureStore } from "../signatures/signatureStore";
import { hasTextSelection } from "../viewer/textLayer";
import { highlightTextSelection } from "./objectActions";

/**
 * Picks a tool. The signature tool opens the signature library when it is empty, since
 * there is nothing to place yet (D31).
 */
export function chooseTool(tool: Tool): void {
  useEditorStore.getState().setTool(tool);
  if (tool !== "signature") return;
  const lib = useSignatureStore.getState();
  if (lib.loaded && lib.list.length === 0) lib.openDialog();
}

/**
 * A tool button or key. With page text selected, the highlight, underline and strikeout
 * tools also mark that text at once (M13 D48, M16 D51), the same from the edit bar and from
 * H, U and X. The tool is chosen either way, so the next drags go on marking.
 */
export function pickTool(tool: Tool): void {
  if (isTextMarkupTool(tool) && hasTextSelection()) highlightTextSelection(tool);
  chooseTool(tool);
}
