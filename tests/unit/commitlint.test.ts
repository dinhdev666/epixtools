import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CLI = fileURLToPath(new URL('../../node_modules/.bin/commitlint', import.meta.url));

function lintCommit(message: string): { status: number | null; output: string } {
  const result = spawnSync(CLI, ['--verbose'], {
    input: message,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  });
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

describe('commitlint configuration', () => {
  it('rejects the default GitHub pull-request merge message even when its body is conventional', () => {
    const result = lintCommit(
      [
        'Merge pull request #3 from dinhdev666/fix/ui-responsive-audit',
        '',
        'fix(ui): repair responsive layouts and tool-state feedback',
        '',
      ].join('\n'),
    );
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toContain('type-empty');
    expect(result.output).toContain('subject-empty');
  });

  it('rejects a default local merge message', () => {
    const result = lintCommit("Merge branch 'feature/ui' into main\n");
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toContain('type-empty');
  });

  it('accepts a merge commit whose subject follows Conventional Commits', () => {
    const result = lintCommit(
      [
        'chore(merge): merge pull request #3 from fix/ui-responsive-audit',
        '',
        'fix(ui): repair responsive layouts and tool-state feedback',
        '',
      ].join('\n'),
    );
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain('found 0 problems, 0 warnings');
  });

  it('keeps accepting ordinary conventional commits used as squash titles', () => {
    for (const subject of [
      'fix(ui): repair responsive layouts and tool-state feedback',
      'test(resize): wait for island hydration before uploading',
      'fix(ci): enforce conventional merge commit messages',
    ]) {
      const result = lintCommit(`${subject}\n`);
      expect(result.status, `${subject}\n${result.output}`).toBe(0);
    }
  });
});
