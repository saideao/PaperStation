import type { WordEdit } from '@paperpanel/schemas';
import { WordEditRefusedError, type WordEditBlockedBy, type WordEditRefusal } from './docx-word-edit-refusal.ts';
export { WordEditRefusedError, type WordEditBlockedBy, type WordEditRefusal };

export declare function applyWordEdit(input: Uint8Array, edit: WordEdit): Uint8Array;
