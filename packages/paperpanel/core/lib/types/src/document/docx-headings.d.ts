import { type XmlNode } from './docx-package.ts';

export declare const HEADING_STYLE: RegExp;

export declare function splitTypedNumber(text: string): {
    title: string;
    number?: string;
    bare?: true;
};

export declare function headingNumbers(documentRoot: XmlNode, numbering: Uint8Array | undefined, styles: Uint8Array | undefined): Map<number, string>;
