export const CASE_MODES = [
  'upper',
  'lower',
  'title',
  'sentence',
  'camel',
  'pascal',
  'snake',
  'kebab',
] as const;

export type CaseMode = (typeof CASE_MODES)[number];

export const CASE_MAX_CHARS = 200_000;

const TITLE_WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
const LOWER_OR_NUMBER_BEFORE_UPPER = /([\p{Ll}\p{N}])(\p{Lu})/gu;
const ACRONYM_BEFORE_WORD = /(\p{Lu}+)(\p{Lu}\p{Ll})/gu;
const WORD_SEPARATOR = /[^\p{L}\p{M}\p{N}]+/u;
const LETTER = /\p{L}/u;
const DIGIT = /\p{N}/u;
const WHITESPACE = /\s/u;
const SENTENCE_TERMINATOR = /[.!?…]/u;

function capitalizeFirstLetter(word: string): string {
  return word.replace(LETTER, (letter) => letter.toUpperCase());
}

function toTitleCase(text: string): string {
  return text.replace(TITLE_WORD, (word) => capitalizeFirstLetter(word.toLowerCase()));
}

function toSentenceCase(text: string): string {
  let result = '';
  let capitalizeNext = true;
  let afterTerminator = false;

  for (const character of Array.from(text.toLowerCase())) {
    if (afterTerminator) {
      afterTerminator = false;
      if (WHITESPACE.test(character)) {
        capitalizeNext = true;
        result += character;
        continue;
      }
    }

    if (capitalizeNext && LETTER.test(character)) {
      result += character.toUpperCase();
      capitalizeNext = false;
    } else {
      result += character;
      // A sentence that opens with a number has no leading letter to capitalize.
      if (DIGIT.test(character)) capitalizeNext = false;
    }

    if (SENTENCE_TERMINATOR.test(character)) afterTerminator = true;
  }

  return result;
}

function splitCaseWords(text: string): string[] {
  const separated = text
    .replace(LOWER_OR_NUMBER_BEFORE_UPPER, '$1 $2')
    .replace(ACRONYM_BEFORE_WORD, '$1 $2');

  return separated
    .split(WORD_SEPARATOR)
    .filter((word) => word.length > 0)
    .map((word) => word.toLowerCase());
}

function joinCaseWords(
  words: readonly string[],
  mode: 'camel' | 'pascal' | 'snake' | 'kebab',
): string {
  switch (mode) {
    case 'camel':
      return words
        .map((word, index) => (index === 0 ? word : capitalizeFirstLetter(word)))
        .join('');
    case 'pascal':
      return words.map((word) => capitalizeFirstLetter(word)).join('');
    case 'snake':
      return words.join('_');
    case 'kebab':
      return words.join('-');
  }
}

export function convertCase(text: string, mode: CaseMode): string {
  switch (mode) {
    case 'upper':
      return text.toUpperCase();
    case 'lower':
      return text.toLowerCase();
    case 'title':
      return toTitleCase(text);
    case 'sentence':
      return toSentenceCase(text);
    case 'camel':
    case 'pascal':
    case 'snake':
    case 'kebab':
      return joinCaseWords(splitCaseWords(text), mode);
  }
}
