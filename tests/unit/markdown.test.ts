import { describe, expect, it, vi } from 'vitest';
import {
  MARKDOWN_MAX_CHARS,
  MarkdownError,
  renderMarkdown,
  type MarkdownErrorCode,
} from '@/lib/markdown/markdown';

function expectMarkdownError(run: () => unknown, code: MarkdownErrorCode): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MarkdownError);
  const markdownError = caught as MarkdownError;
  expect(markdownError.name).toBe('MarkdownError');
  expect(markdownError.code).toBe(code);
  expect(markdownError.message.length).toBeGreaterThan(0);
}

describe('renderMarkdown headings, inline and GFM', () => {
  it('renders headings and inline emphasis', () => {
    const result = renderMarkdown('# Hello **world**\n\n## Sub');
    expect(result.html).toContain('<h1>Hello <strong>world</strong></h1>');
    expect(result.html).toContain('<h2>Sub</h2>');
    expect(result.plainText).toBe('Hello world\n\nSub');
  });

  it('renders unordered, ordered and task lists', () => {
    const result = renderMarkdown('- one\n- two\n\n1. first\n2. second\n\n- [x] done\n- [ ] todo');
    expect(result.html).toContain('<ul>');
    expect(result.html).toContain('<li>one</li>');
    expect(result.html).toContain('<li>two</li>');
    expect(result.html).toContain('<ol>');
    expect(result.html).toContain('<li>first</li>');
    expect(result.html).toContain('<li>second</li>');
    expect(result.html).toContain('type="checkbox"');
    expect(result.html).toContain('checked');
    expect(result.plainText).toContain('one');
    expect(result.plainText).toContain('done');
    expect(result.plainText).toContain('todo');
  });

  it('renders GFM tables, strikethrough and autolinks', () => {
    const result = renderMarkdown('| A | B |\n| - | - |\n| 1 | 2 |\n\n~~old~~ https://example.com');
    expect(result.html).toContain('<table>');
    expect(result.html).toContain('<th>A</th>');
    expect(result.html).toContain('<td>1</td>');
    expect(result.html).toContain('<del>old</del>');
    expect(result.html).toContain('rel="noopener noreferrer"');
    expect(result.html).toContain('href="https://example.com"');
    expect(result.html).toContain('target="_blank"');
  });
});

describe('renderMarkdown code blocks', () => {
  it('renders fenced code with escaped HTML and inline code', () => {
    const result = renderMarkdown('```html\n<script>alert(1)</script>\n```\n\nUse `<b>` tags');
    expect(result.html).toContain('<pre><code class="language-html">');
    expect(result.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result.html).toContain('<code>&lt;b&gt;</code>');
    expect(result.html).not.toMatch(/<script/i);
  });
});

describe('renderMarkdown raw HTML', () => {
  it('escapes block and inline raw HTML instead of emitting it', () => {
    const result = renderMarkdown('<script>alert("xss")</script>\n\n<img src="x" onerror="alert(1)">\n\n<b onclick="evil()">bold</b>');
    expect(result.html).not.toMatch(/<script/i);
    expect(result.html).not.toMatch(/<img/i);
    expect(result.html).not.toMatch(/<b onclick/i);
    expect(result.html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(result.html).toContain('&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;');
    expect(result.html).toContain('&lt;b onclick=&quot;evil()&quot;&gt;bold&lt;/b&gt;');
  });
});

describe('renderMarkdown links', () => {
  it('rejects javascript, vbscript and data links and keeps their text', () => {
    const result = renderMarkdown('[click](javascript:alert(1)) [upper](JaVaScRiPt:alert(2)) [vb](vbscript:msgbox(1)) [data](data:text/html;base64,PHNjcmlwdD4=)');
    expect(result.html).not.toMatch(/javascript:/i);
    expect(result.html).not.toMatch(/vbscript:/i);
    expect(result.html).not.toContain('<a ');
    expect(result.html).toContain('click');
    expect(result.html).toContain('upper');
    expect(result.html).toContain('vb');
    expect(result.html).toContain('data');
  });

  it('adds rel and target to safe links and escapes attributes', () => {
    const result = renderMarkdown('[site](https://example.com/path?q=1 \'a "quote"\') [rel](/docs) [mail](mailto:a@example.com)');
    expect(result.html).toContain('<a href="https://example.com/path?q=1" rel="noopener noreferrer" target="_blank" title="a &quot;quote&quot;">site</a>');
    expect(result.html).toContain('<a href="/docs" rel="noopener noreferrer">rel</a>');
    expect(result.html).toContain('<a href="mailto:a@example.com" rel="noopener noreferrer">mail</a>');
  });
});

describe('renderMarkdown images', () => {
  it('blocks remote and protocol-relative images with a safe placeholder link', () => {
    const result = renderMarkdown('![Alt](https://example.com/pic.png) ![Proto](//cdn.example.com/x.png)');
    expect(result.html).not.toContain('<img');
    expect(result.html).toContain('class="markdown-image-blocked"');
    expect(result.html).toContain('href="https://example.com/pic.png"');
    expect(result.html).toContain('href="https://cdn.example.com/x.png"');
    expect(result.html).toContain('rel="noopener noreferrer"');
    expect(result.html).toContain('target="_blank"');
    expect(result.html).toContain('>Alt</a>');
    expect(result.plainText).toContain('Alt');
  });

  it('allows only safe base64 raster data images', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const result = renderMarkdown(`![pixel](${png})`);
    expect(result.html).toContain(`<img src="${png}" alt="pixel">`);
    const svg = renderMarkdown('![svg](data:image/svg+xml;base64,PHN2Zz4=)');
    expect(svg.html).not.toContain('<img');
    expect(svg.html).not.toContain('data:image/svg');
    const script = renderMarkdown('![x](javascript:alert(1))');
    expect(script.html).not.toContain('<img');
    expect(script.html).not.toContain('<a');
    expect(script.html).not.toMatch(/javascript:/i);
    expect(script.html).toContain('>x</span>');
  });

  it('allows remote images only when explicitly opted in', () => {
    const result = renderMarkdown('![Alt](https://example.com/pic.png)', { allowRemoteImages: true });
    expect(result.html).toContain('<img src="https://example.com/pic.png" alt="Alt" loading="lazy" referrerpolicy="no-referrer">');
  });
});

describe('renderMarkdown bounds and empty input', () => {
  it('accepts input up to the limit and rejects oversized input', () => {
    expect(MARKDOWN_MAX_CHARS).toBe(200_000);
    expect(renderMarkdown('a'.repeat(MARKDOWN_MAX_CHARS)).html).toContain('a'.repeat(10));
    expectMarkdownError(() => renderMarkdown('a'.repeat(MARKDOWN_MAX_CHARS + 1)), 'too-large');
    expect(renderMarkdown('abc', { maxChars: 3 }).html).toBe('<p>abc</p>\n');
    expectMarkdownError(() => renderMarkdown('abcd', { maxChars: 3 }), 'too-large');
  });

  it('returns empty output for empty or whitespace input', () => {
    expect(renderMarkdown('')).toEqual({ html: '', plainText: '' });
    expect(renderMarkdown('   \n\t  ')).toEqual({ html: '', plainText: '' });
  });

  it('rejects non-string input and exposes typed errors', () => {
    expectMarkdownError(() => renderMarkdown(null as unknown as string), 'invalid-input');
    const error = new MarkdownError('too-large', 'custom message');
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('custom message');
  });
});

describe('renderMarkdown plain text and sanitizer hook', () => {
  it('flattens rendered markdown to plain text', () => {
    const result = renderMarkdown('# Title\n\nHello **bold** and [link](https://example.com).\n\n- one\n- two\n\n```js\nconst x = 1;\n```');
    expect(result.plainText).toContain('Title');
    expect(result.plainText).toContain('Hello bold and link.');
    expect(result.plainText).toContain('one');
    expect(result.plainText).toContain('two');
    expect(result.plainText).toContain('const x = 1;');
    expect(result.plainText).not.toContain('<');
  });

  it('applies an optional DOM-independent sanitizer after rendering', () => {
    const sanitize = vi.fn((html: string) => html.replaceAll(' class="markdown-image-blocked"', ''));
    const result = renderMarkdown('![alt](https://example.com/p.png)', { sanitizer: { sanitize } });
    expect(sanitize).toHaveBeenCalledTimes(1);
    expect(sanitize.mock.calls[0]?.[0]).toContain('markdown-image-blocked');
    expect(result.html).not.toContain('markdown-image-blocked');
    expect(result.html).toContain('<a href="https://example.com/p.png"');
    expect(result.plainText).toContain('alt');
  });
});
