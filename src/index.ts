import { OutOfProcessRenderBatch } from "./oop.js";

const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Build HTML from Blazor RenderBatch frames
 * @param batchBytes Decoded payload of RenderBatch
 */
export const decodeRenderBatchToHtml = (batchBytes: Uint8Array): string => {
    const batch = new OutOfProcessRenderBatch(batchBytes);
    const arrReader = batch.arrayRangeReader;
    const refRange = batch.referenceFrames();
    const refValues = arrReader.values(refRange);
    const refCount = arrReader.count(refRange);
    const fr = batch.frameReader;
    const referenceFramesStart = refValues;
    const referenceFramesEntryLength = 20;

    const frameEntryPtr = (frameIndex: number): number => referenceFramesStart + frameIndex * referenceFramesEntryLength;

    const walk = (frameIndex: number): { html: string; consumedFrames: number } => {
        const entryPtr = frameEntryPtr(frameIndex);
        const ft = fr.frameType(entryPtr);

        switch (ft) {
            case 1: { // element
                const subtree = fr.subtreeLength(entryPtr);
                const tag = fr.elementName(entryPtr) || "div";

                // collect leading attributes
                const attrs: string[] = [];
                let childIdx = frameIndex + 1;
                let consumed = 1;
                while (consumed < subtree) {
                    const childPtr = frameEntryPtr(childIdx);
                    const childType = fr.frameType(childPtr);
                    if (childType !== 3) break; // attribute
                    const name = fr.attributeName(childPtr) || "";
                    const value = fr.attributeValue(childPtr);
                    if (value === null) attrs.push(name);
                    else attrs.push(`${name}="${value.replace(/"/g, "&quot;")}"`);
                    childIdx++;
                    consumed++;
                }

                let inner = "";
                let i = frameIndex + consumed;
                let consumedInChildren = consumed;
                while (consumedInChildren < subtree) {
                    const res = walk(i);
                    inner += res.html;
                    i += res.consumedFrames;
                    consumedInChildren += res.consumedFrames;
                }

                const open = `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>`;
                const close = `</${tag}>`;
                return { html: open + inner + close, consumedFrames: subtree };
            }

            case 2: { // text
                const text = fr.textContent(entryPtr) || "";
                return { html: escapeHtml(text), consumedFrames: 1 };
            }

            case 8: { // markup
                const markup = fr.markupContent(entryPtr) || "";
                return { html: markup, consumedFrames: 1 };
            }

            case 5: { // region
                const subtree = fr.subtreeLength(entryPtr);
                let html = "";
                let i = frameIndex + 1;
                let done = 1;
                while (done < subtree) {
                    const r = walk(i);
                    html += r.html;
                    i += r.consumedFrames;
                    done += r.consumedFrames;
                }
                return { html, consumedFrames: subtree };
            }

            case 4: { // component
                const compId = fr.componentId(entryPtr);
                return { html: `<!-- component:${compId} -->`, consumedFrames: 1 };
            }

            default:
                return { html: "", consumedFrames: 1 };
        }
    }

    let html = "";
    let idx = 0;
    while (idx < refCount) {
        const r = walk(idx);
        html += r.html;
        idx += r.consumedFrames;
    }
    return html;
}
