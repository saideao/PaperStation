export type CompileCheckPolicyReason = 

'escape_sequence'

 | 'category_code'

 | 'shell_escape'

 | 'file_write'

 | 'file_read'

 | 'package'

 | 'outside_path';

export declare function compileCheckPolicy(window: string): {
    ok: true;
} | {
    ok: false;
    reason: CompileCheckPolicyReason;
};

export declare function policyWindow(text: string, start: number, end: number, after: string): string;
