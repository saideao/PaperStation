export interface SourceLine {
    file: string;
    line: number;
    text: string;
}

export declare function loadLatexProject(mainPath: string): SourceLine[];
export type Region = "body" | "caption" | "footnote" | "heading";

export interface AuxRefs {
    labels: Map<string, string>;
    cites: Map<string, {
        num: string;
        year?: string;
        short?: string;
    }>;
    
    labelTypes: Map<string, string>;
    
    crefCapitalise: boolean;
    
    numeric: boolean;
    compress: boolean;
}


export declare function loadAux(mainTex: string, auxPath?: string, citeStyle?: {
    numeric: boolean;
    compress: boolean;
}): AuxRefs;

export declare function parseAuxText(preamble: string, text: string, citeStyle?: {
    numeric: boolean;
    compress: boolean;
}): AuxRefs;
export interface PlainText {
    text: string;
    
    lineOf: number[];
    region: Region[];
    
    math: boolean[];
}
export interface PlainTextOptions {
    
    keepBibliography?: boolean;
}
export declare function toPlainText(lines: SourceLine[], refs?: AuxRefs, options?: PlainTextOptions): PlainText;

export declare function plainTextOf(lines: SourceLine[], refs?: AuxRefs): string;
