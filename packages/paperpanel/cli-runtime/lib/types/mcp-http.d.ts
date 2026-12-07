import { type CallToolResult, type RequestId, type Tool } from '@modelcontextprotocol/sdk/types.js';
import type { CliMcpEndpoint } from './driver.ts';
export interface ReviewMcp extends CliMcpEndpoint {
    close(): Promise<void>;
}
export declare function openReviewMcp(tools: readonly Tool[], call: (name: string, args: Record<string, unknown>, requestId: RequestId, signal: AbortSignal, toolUseId: string | undefined, metadata: Readonly<Record<string, unknown>> | undefined) => Promise<CallToolResult>, onReply: () => void, onList?: () => void): Promise<ReviewMcp>;
