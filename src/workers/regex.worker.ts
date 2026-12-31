import { RegexError, findMatches, replaceMatches } from '@/lib/regex/regex';
import type { RegexErrorCode, RegexMatch } from '@/lib/regex/regex';

export interface RegexWorkerRequest {
  pattern: string;
  flags: readonly string[];
  text: string;
  replacement: string;
}

export interface RegexWorkerResult {
  matches: RegexMatch[];
  output: string;
  replacementCount: number;
  error: RegexErrorCode | null;
}

interface RegexWorkerScope {
  onmessage: ((event: MessageEvent<RegexWorkerRequest>) => void) | null;
  postMessage(message: RegexWorkerResult): void;
}

const scope = globalThis as unknown as RegexWorkerScope;

scope.onmessage = (event) => {
  const { pattern, flags, text, replacement } = event.data;
  try {
    const matches = findMatches(pattern, flags, text);
    const { output, replacementCount } = replaceMatches(pattern, flags, text, replacement);
    scope.postMessage({ matches, output, replacementCount, error: null });
  } catch (caught) {
    scope.postMessage({
      matches: [],
      output: '',
      replacementCount: 0,
      error: caught instanceof RegexError ? caught.code : 'invalid-pattern',
    });
  }
};
