import { type AssistantSource } from '../review-agent/assistant-tools.ts';
import type { AssistantSession, AssistantServices } from './services.ts';

export declare function paperSource(shared: AssistantServices, folder: string, revisionId: string): Promise<AssistantSource | undefined>;

export declare function assistantSession(shared: AssistantServices, sessionId: string, folder: string): Promise<AssistantSession>;
