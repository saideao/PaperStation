import { DocxEditRefusedError, type LocatedNode } from './docx-text-edit.ts';

export type DocxMark = 'b' | 'i' | 'u' | 'sup' | 'sub';
export type DocxStructureRefusal = 'unsupported_structure' | 'in_table' | 'section_break' | 'tracked_paragraph' | 'unknown_style' | 'out_of_range' | 'invalid_text' | 'field_cut' | 'moved_paragraph';
export declare class DocxStructureRefusedError extends DocxEditRefusedError {
    readonly reason: DocxStructureRefusal;
    constructor(reason: DocxStructureRefusal);
}
export declare const refuse: (reason: DocxStructureRefusal) => never;
export declare const startTag: (xml: string, n: LocatedNode) => string;
export declare const nameOf: (xml: string, n: LocatedNode) => string;
export declare const prefixOf: (name: string) => string;
export declare const isW: (n: LocatedNode, ...names: string[]) => boolean;

export interface Props {
    head: string;
    name: string;
    kids: {
        local: string;
        w: boolean;
        xml: string;
    }[];
}
export declare const props: (xml: string, n: LocatedNode) => Props;
export declare const serializeProps: (p: Props | undefined) => string;

export declare function setKid(p: Props, local: string, xml: string | null, order: readonly string[]): void;


export interface Atom {
    xml: string;
    text: string;
    opaque?: true;
    field?: 'begin' | 'separate' | 'end' | 'code';
    t?: {
        tag: string;
        raw: string;
        offsets: number[];
        name: string;
    };
}
export interface Run {
    head: string;
    name: string;
    rPr?: Props;
    atoms: Atom[];
}

export interface Link {
    head: string;
    name: string;
    items: Item[];
}

export interface Field {
    head?: string;
    name?: string;
    items: Item[];
}
export type Item = {
    run: Run;
} | {
    raw: string;
    opaque?: true;
} | {
    link: Link;
} | {
    field: Field;
};

export interface Model {
    head: string;
    name: string;
    pPr?: Props;
    items: Item[];
    parent: LocatedNode;
    markRPr?: Props;
    list?: true;
    section?: true;
}
export declare const runLength: (r: Run) => number;
export declare const itemsLength: (items: Item[]) => number;
export declare function itemLength(i: Item): number;
export declare function countBlocks(items: Item[]): number;
export declare function tAtom(tag: string, name: string, raw: string, text: string, fix?: boolean): Atom;

export declare function model(xml: string, p: LocatedNode): Model;
export declare const serializeRun: (r: Run) => string;
export declare const serializeItems: (items: Item[]) => string;
export declare const serialize: (m: Model) => string;
export declare const textLength: (m: Model) => number;
export declare const withoutIds: (m: Model) => Model;
export declare const copyProps: (p: Props | undefined) => Props | undefined;

export declare function splitAtom(a: Atom, k: number): [Atom, Atom];

export interface Walk {
    pos: number;
    seen: number;
}
export declare function cutItems(items: Item[], at: number, blocks: number | undefined, st: Walk): number | undefined;

export declare function eachRun(items: Item[], visit: (run: Run, start: number, length: number) => void, base?: number): void;
export declare const RPR_ORDER: string[];
export declare const MARKS: Record<DocxMark, {
    element: string;
    on: string;
    off: string;
}>;

export declare const spelled: (xml: string, prefix: string) => string;
