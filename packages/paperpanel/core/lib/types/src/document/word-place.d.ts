import type { WordParagraph } from '@paperpanel/schemas';

export type WordPlace = {
    section?: string;
    title?: string;
    paragraph?: number;
    heading?: true;
    after?: true;
};
type Paragraph = Pick<WordParagraph, 'text' | 'sectionTitle' | 'sectionNumber' | 'heading'>;
export declare function wordPlace(paragraphs: readonly Paragraph[], index: number): WordPlace | undefined;
export {};
