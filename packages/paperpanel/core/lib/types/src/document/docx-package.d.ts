export declare const DOCX_LIMIT: number;

export declare const DOCX_XML_LIMITS: {
    readonly bytes: number;
    readonly nodes: 300000;
};
export declare class InvalidDocxError extends Error {
    readonly code = "invalid_input";
}

export declare function readDocxEntries(input: Uint8Array): Map<string, Uint8Array>;
export interface XmlNode {
    uri: string;
    local: string;
    attrs: Map<string, string>;
    children: (XmlNode | string)[];
}
export declare const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export declare const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";
export declare const W14 = "http://schemas.microsoft.com/office/word/2010/wordml";
export declare const children: (n: XmlNode) => XmlNode[];
export declare const attr: (n: XmlNode, name: string, uri?: string) => string | undefined;
export declare function parseXml(bytes: Uint8Array): XmlNode;
export interface DocxSegment {
    start: number;
    text: string;
    streamStart: number;
}
export interface DocxParagraph {
    ordinal: number;
    id?: string;
    text: string;
    segments: DocxSegment[];
    inTable: boolean;
    style?: string;
    section?: string;
    
    sectionTitle?: string;
    sectionNumber?: string;
    
    heading?: true;
    
    moved?: true;
    
    atoms?: number[];
    fields?: [number, number][];
    
    readOnly?: 'table' | 'object';
    fixed?: 'list' | 'object';
    sectionBreak?: true;
    tracked?: true;
}
export interface DocxText {
    paragraphs: DocxParagraph[];
    stream: string;
}

export declare function readDocxText(input: Uint8Array): DocxText;

export declare function rejectExternalContent(entries: Map<string, Uint8Array>): void;

export interface DocxStyle {
    id: string;
    name: string;
    type: 'paragraph' | 'character' | 'table' | 'numbering';
    qFormat?: true;
    hidden?: true;
    next?: string;
    default?: true;
}

export declare function readDocxStyles(input: Uint8Array): DocxStyle[];

export interface DocxFont {
    name: string;
    eastAsia?: true;
}

export declare function readDocxFonts(input: Uint8Array): DocxFont[];
