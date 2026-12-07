/** Write-time check for assistant memory text (ADR 0029 §8), shared by the service, the memory page and proposal cards.
 * Pure: no filesystem or Node globals. Returns the first reason the text must not be stored, or null.
 * This is a guard against storing credentials and personal data by accident, not a security boundary:
 * memory never grants authority, whatever it says. */
import type { AssistantMemoryRejectReason } from './generated/types.ts';

export const ASSISTANT_MEMORY_LIMITS = { textMaxCodePoints: 300, projectEntries: 50, personalEntries: 30 } as const;

const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034F\u115F\u1160\u3164\uFFA0\u{E0100}-\u{E01EF}]/u;
// Well-known key and token shapes, then long opaque runs (hex ≥ 32; base64/url-safe ≥ 32 mixing digits, upper and lower case).
const SECRET_PREFIX = /(?:^|[^A-Za-z0-9])(?:sk-[A-Za-z0-9_-]{8,}|sk_(?:live|test)_[A-Za-z0-9]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|glpat-[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/u;
const HEX_RUN = /[0-9a-f]{32,}/iu;
const OPAQUE_RUN = /[A-Za-z0-9+/_=-]{32,}/u;
const SECRET_WORDS = /(?:api[ _-]?key|secret|password|passwd|token|密钥|密码|口令|令牌)\s*[:=：]\s*\S+/iu;
const URL = /(?:\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.)\S/iu;
const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/iu;
// Absolute or home-relative paths on macOS/Linux/Windows, UNC shares and file names with a directory part.
const PATH = /(?:^|[\s"'(（「])(?:~[\\/]|\/(?:Users|home|var|tmp|etc|opt|Volumes|private|mnt)\b|[A-Za-z]:[\\/]|\\\\[^\\\s]+\\)|(?:[\w.-]+[\\/]){2,}[\w.-]+\.[A-Za-z0-9]{1,8}\b/u;
// Phone numbers: an international number (+ and 8+ digits), a mainland mobile (1[3-9] + 9 digits) or a 3-3/4-4 grouped
// number. Years, year ranges ("2025-2026") and page ranges do not match.
const PHONE = /\+\d[\d\s.-]{6,}\d|(?<!\d)1[3-9]\d{9}(?!\d)|(?<!\d)\(?\d{3}\)?[\s.-]\d{3,4}[\s.-]\d{4}(?!\d)/u;

const looksLikeToken = (s: string) => /\d/u.test(s) && /[A-Z]/u.test(s) && /[a-z]/u.test(s);

export function checkMemoryText(text: string): AssistantMemoryRejectReason | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 'empty';
  if ([...text].length > ASSISTANT_MEMORY_LIMITS.textMaxCodePoints) return 'too_long';
  if (FORBIDDEN.test(text)) return 'control';
  if (SECRET_PREFIX.test(text) || SECRET_WORDS.test(text) || HEX_RUN.test(text)) return 'secret';
  const opaque = text.match(OPAQUE_RUN)?.[0];
  if (opaque && looksLikeToken(opaque)) return 'secret';
  if (URL.test(text)) return 'url';
  if (EMAIL.test(text)) return 'email';
  if (PATH.test(text)) return 'path';
  if (PHONE.test(text)) return 'phone';
  return null;
}
