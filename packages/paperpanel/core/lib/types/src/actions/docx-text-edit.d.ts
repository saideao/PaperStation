import type { DocxRestoreFallback } from './docx-restore-fallback.ts';
import { InvalidDocxError, type XmlNode } from '../document/docx-package.ts';

export interface DocxTextEdit {
    paragraph: number;
    start: number;
    end: number;
    before: string;
    after: string;
    
    restoreEmpty?: boolean;
}

export declare class DocxEditRefusedError extends InvalidDocxError {
}

export interface LocatedNode extends XmlNode {
    parent?: LocatedNode;
    open: number;
    content: number;
    close: number;
    end: number;
    selfClosing: boolean;
    field: boolean;
}
export interface Span {
    node: LocatedNode;
    start: number;
    end: number;
    text: string;
    safe: boolean;
}
export interface Change {
    start: number;
    end: number;
    text: string;
}
export declare const nodes: (n: LocatedNode) => LocatedNode[];
export declare function locatedXml(xml: string): LocatedNode;
export declare function paragraphSpans(p: LocatedNode): {
    text: string;
    spans: Span[];
    boundaries: number[];
};
export declare function validText(text: string): boolean;
export declare function boundary(text: string, at: number): boolean;
export declare const escapeText: (text: string) => string;

export declare function rawBoundaries(raw: string, expected: string): number[];
export declare function splice(text: string, edits: readonly Change[]): string;

export declare function pack(entries: Map<string, Uint8Array>): Uint8Array;

export declare function docxParagraphClearable(input: Uint8Array): (paragraph: number) => boolean | undefined;
export declare function applyDocxTextEdits(input: Uint8Array, inputEdits: readonly DocxTextEdit[], strictFormatting?: boolean): Uint8Array;

export interface DocxRange {
    paragraph: number;
    start: number;
    end: number;
}

export interface DocxRestore {
    pre: Uint8Array;
    removed: DocxRange;
    post: Uint8Array;
    written: DocxRange;
}

export declare function restoreDocxEdit(current: Uint8Array, edit: DocxTextEdit, restore: DocxRestore): {
    bytes: Uint8Array;
    exact: boolean;
    fallback?: DocxRestoreFallback;
};
