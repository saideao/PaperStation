import { type Manuscript } from './manuscript.ts';

export interface PlaceLabel {
    readonly label: string;
    
    readonly section?: string;
    
    readonly paragraph?: number;
    readonly page?: number;
}

export declare function headingShort(title: string): string;

export declare function placeLabel(manuscript: Manuscript, quote: string): PlaceLabel | undefined;
