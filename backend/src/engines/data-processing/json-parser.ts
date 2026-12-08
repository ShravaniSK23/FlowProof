import type { ValidationIssue } from '@flowproof/shared';

export type JsonParseResult =
  | { ok: true; data: unknown }
  | { ok: false; error: ValidationIssue };

function extractLineFromSyntaxError(text: string, errMessage: string): number | undefined {
  const lineMatch = /line\s+(\d+)/i.exec(errMessage);
  if (lineMatch?.[1]) {
    const parsed = Number.parseInt(lineMatch[1], 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  const posMatch = /position\s+(\d+)/i.exec(errMessage);
  if (posMatch?.[1]) {
    const pos = Number.parseInt(posMatch[1], 10);
    if (Number.isFinite(pos) && pos >= 0) {
      const prefix = text.slice(0, pos);
      return prefix.split('\n').length;
    }
  }

  return undefined;
}

export function parseJsonBuffer(
  filename: string,
  content: Buffer,
): JsonParseResult {
  if (content.length === 0) {
    return {
      ok: false,
      error: {
        severity: 'error',
        code: 'EMPTY_JSON_FILE',
        file: filename,
        message: `File "${filename}" is empty. Expected valid JSON.`,
      },
    };
  }

  if (content.includes(0)) {
    return {
      ok: false,
      error: {
        severity: 'error',
        code: 'INVALID_JSON_ENCODING',
        file: filename,
        message: `File "${filename}" appears to contain binary data rather than UTF-8 JSON.`,
      },
    };
  }

  let text = content.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  if (text.trim().length === 0) {
    return {
      ok: false,
      error: {
        severity: 'error',
        code: 'EMPTY_JSON_FILE',
        file: filename,
        message: `File "${filename}" contains only whitespace. Expected valid JSON.`,
      },
    };
  }

  try {
    const data: unknown = JSON.parse(text);
    return { ok: true, data };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Syntax error';
    const line = extractLineFromSyntaxError(text, rawMsg);
    return {
      ok: false,
      error: {
        severity: 'error',
        code: 'INVALID_JSON_SYNTAX',
        file: filename,
        ...(line !== undefined ? { line } : {}),
        message: line !== undefined
          ? `Invalid JSON syntax in "${filename}" near line ${line}: ${rawMsg}`
          : `Invalid JSON syntax in "${filename}": ${rawMsg}`,
      },
    };
  }
}
