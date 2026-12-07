import type { CommentView, ReviewRead } from './paper-views.ts';

export declare function shownText(text: string): string;

export declare function shownReview(review: ReviewRead | null): ReviewRead | null;

export declare function shownComment(comment: CommentView): CommentView;
