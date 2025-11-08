// from https://github.com/dotnet/aspnetcore
// Licensed to the .NET Foundation under one or more agreements.
// The .NET Foundation licenses this file to you under the MIT license.
import { readInt32LE, readUint64LE, readLEB128, numLEB128Bytes } from './binarydecoder.js';

const updatedComponentsEntryLength = 4;
const referenceFramesEntryLength = 20;
const disposedComponentIdsEntryLength = 4;
const disposedEventHandlerIdsEntryLength = 8;
const editsEntryLength = 16;
const stringTableEntryLength = 4;

export class OutOfProcessRenderBatch {
    diffReader: OutOfProcessRenderTreeDiffReader;
    editReader: OutOfProcessRenderTreeEditReader;
    frameReader: OutOfProcessRenderTreeFrameReader;
    arrayRangeReader: OutOfProcessArrayRangeReader;
    arrayBuilderSegmentReader: OutOfProcessArrayBuilderSegmentReader;
    constructor(private batchData: Uint8Array) {
        const stringReader = new OutOfProcessStringReader(batchData);

        this.arrayRangeReader = new OutOfProcessArrayRangeReader(batchData);
        this.arrayBuilderSegmentReader = new OutOfProcessArrayBuilderSegmentReader(batchData);
        this.diffReader = new OutOfProcessRenderTreeDiffReader(batchData);
        this.editReader = new OutOfProcessRenderTreeEditReader(batchData, stringReader);
        this.frameReader = new OutOfProcessRenderTreeFrameReader(batchData, stringReader);
    }

    updatedComponents(): number { return readInt32LE(this.batchData, this.batchData.length - 20); }
    referenceFrames(): number { return readInt32LE(this.batchData, this.batchData.length - 16); }
    disposedComponentIds(): number { return readInt32LE(this.batchData, this.batchData.length - 12); }
    disposedEventHandlerIds(): number { return readInt32LE(this.batchData, this.batchData.length - 8); }
    updatedComponentsEntry(values: number, index: number): number { return readInt32LE(this.batchData, values + index * updatedComponentsEntryLength); }
    referenceFramesEntry(values: number, index: number): number { return (values + index * referenceFramesEntryLength); }
    disposedComponentIdsEntry(values: number, index: number): number { return readInt32LE(this.batchData, values + index * disposedComponentIdsEntryLength); }
    disposedEventHandlerIdsEntry(values: number, index: number): number { return readUint64LE(this.batchData, values + index * disposedEventHandlerIdsEntryLength); }
}

class OutOfProcessRenderTreeDiffReader {
    constructor(private batchDataUint8: Uint8Array) {}

    componentId(diff: number): number { return readInt32LE(this.batchDataUint8, diff); }
    edits(diff: number): number { return diff + 4; }
    editsEntry(values: number, index: number): number { return values + index * editsEntryLength; }
}

class OutOfProcessRenderTreeEditReader {
    constructor(private batchDataUint8: Uint8Array, private stringReader: OutOfProcessStringReader) {}

    editType(edit: number): number { return readInt32LE(this.batchDataUint8, edit); }
    siblingIndex(edit: number): number { return readInt32LE(this.batchDataUint8, edit + 4); }
    newTreeIndex(edit: number): number { return readInt32LE(this.batchDataUint8, edit + 8); }
    moveToSiblingIndex(edit: number): number { return readInt32LE(this.batchDataUint8, edit + 8); }
    removedAttributeName(edit: number): string | null { return this.stringReader.readString(readInt32LE(this.batchDataUint8, edit + 12)); }
}

class OutOfProcessRenderTreeFrameReader {
    constructor(private batchDataUint8: Uint8Array,  private stringReader: OutOfProcessStringReader) {}

    frameType(frame: number): number { return readInt32LE(this.batchDataUint8, frame); }
    subtreeLength(frame: number): number { return readInt32LE(this.batchDataUint8, frame + 4); }
    elementReferenceCaptureId(frame: number): string | null { return this.stringReader.readString(readInt32LE(this.batchDataUint8, frame + 4)); }
    componentId(frame: number): number { return readInt32LE(this.batchDataUint8, frame + 8); }
    elementName(frame: number): string | null { return this.stringReader.readString(readInt32LE(this.batchDataUint8, frame + 8)); }
    textContent(frame: number): string | null { return this.stringReader.readString(readInt32LE(this.batchDataUint8, frame + 4)); }
    markupContent(frame: number): string { return this.stringReader.readString(readInt32LE(this.batchDataUint8, frame + 4))!; }
    attributeName(frame: number): string | null { return this.stringReader.readString(readInt32LE(this.batchDataUint8, frame + 4)); }
    attributeValue(frame: number): string | null { return this.stringReader.readString(readInt32LE(this.batchDataUint8, frame + 8)); }
    attributeEventHandlerId(frame: number): number { return readUint64LE(this.batchDataUint8, frame + 12); }
}

class OutOfProcessStringReader {
    private stringTableStartIndex: number;
    constructor(private batchDataUint8: Uint8Array) { this.stringTableStartIndex = readInt32LE(batchDataUint8, batchDataUint8.length - 4); }

    readString(index: number): string | null {
        if (index === -1) return null;
        else {
            const stringTableEntryPos = readInt32LE(this.batchDataUint8, this.stringTableStartIndex + index * stringTableEntryLength);
            const numUtf8Bytes = readLEB128(this.batchDataUint8, stringTableEntryPos);
            const charsStart = stringTableEntryPos + numLEB128Bytes(numUtf8Bytes);
            const utf8Data = new Uint8Array(this.batchDataUint8.buffer, this.batchDataUint8.byteOffset + charsStart, numUtf8Bytes);
            return new TextDecoder("utf-8").decode(utf8Data);
        }
    }
}

class OutOfProcessArrayRangeReader {
    constructor(private batchDataUint8: Uint8Array) {}

    count(arrayRange: number): number { return readInt32LE(this.batchDataUint8, arrayRange); }
    values(arrayRange: number): number { return arrayRange + 4; }
}

class OutOfProcessArrayBuilderSegmentReader {
    constructor(private batchDataUint8: Uint8Array) {}

    offset(_arrayBuilderSegment: number): number { return 0; }
    count(arrayBuilderSegment: number): number { return readInt32LE(this.batchDataUint8, arrayBuilderSegment); }
    values(arrayBuilderSegment: number): number { return arrayBuilderSegment + 4; }
}