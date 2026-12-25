/** @type {import('@commitlint/types').UserConfig} */
module.exports = {
  extends: ['@commitlint/config-conventional'],
  // GitHub and Git create "Merge ..." subjects that commitlint ignores by default.
  // Validate them instead so merge commits follow the same Conventional Commits rules.
  defaultIgnores: false,
  rules: {
    'header-max-length': [2, 'always', 100],
    'body-max-line-length': [1, 'always', 120],
    'footer-max-line-length': [1, 'always', 120],
    'subject-full-stop': [2, 'never', '.'],
    'subject-min-length': [2, 'always', 4],
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'docs',
        'style',
        'refactor',
        'perf',
        'test',
        'build',
        'ci',
        'chore',
        'revert',
      ],
    ],
  },
};
