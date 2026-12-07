import { type PromptPack, type Values } from './prompt-pack.ts';

export declare const COMMON_PROMPTS: PromptPack;

export declare const CHAT_PROMPTS: PromptPack;

export declare const PACKS: Readonly<Record<string, PromptPack>>;
type EnumValue = string | readonly (string | {
    readonly block: string;
})[];
interface WiringTop {
    readonly enums: Readonly<Record<string, Readonly<Record<string, EnumValue>>>>;
    readonly vars: readonly string[];
}

export declare const TOPS: Readonly<Record<string, WiringTop & {
    readonly agent: string;
}>>;

export declare function promptText(pack: PromptPack, id: string): string;

export declare function render(pack: PromptPack, id: string, values?: Values, options?: {
    readonly trim?: boolean;
}): string;

export declare function toolTexts(pack: PromptPack, toolId: string): {
    description: string;
    parameters: Record<string, unknown>;
};

export declare function renderTop(pack: PromptPack, id: string, enums: Readonly<Record<string, string>>, values?: Values): string;

export type PanelSelection = Readonly<Record<string, string>>;

export declare const NO_PANEL: PanelSelection;

export declare function setLegacyNonce(value: string | undefined): void;

export declare function expandPlaceholders(text: string): string;

export declare const expandLegacy: (text: string) => string;
export {};
