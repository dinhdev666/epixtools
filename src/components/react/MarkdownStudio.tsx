import DOMPurify from 'dompurify';
import { Check, CircleAlert, Copy, Download, Eye, FileText, Info, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { downloadBlob } from '@/lib/download';
import { MARKDOWN_MAX_CHARS, MarkdownError, renderMarkdown } from '@/lib/markdown/markdown';
import type { MarkdownRenderResult, MarkdownSanitizer } from '@/lib/markdown/markdown';
import '@/styles/tool-kit.css';
import '@/styles/tool-markdown.css';

interface MarkdownStudioProps {
  locale: string;
  messages: Messages;
}

type Tab = 'preview' | 'html' | 'plain';
type OutputKind = 'html' | 'markdown' | 'plain';
type RenderFailure = 'too-large' | 'generic';

const COPY_RESET_MS = 2000;
const TITLE_MAX_CHARS = 120;

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const TABS: ReadonlyArray<{ id: Tab; labelKey: TranslationKey }> = [
  { id: 'preview', labelKey: 'markdown.tabPreview' },
  { id: 'html', labelKey: 'markdown.tabHtml' },
  { id: 'plain', labelKey: 'markdown.tabPlain' },
];

const COPY_ACTIONS: ReadonlyArray<{ kind: OutputKind; labelKey: TranslationKey }> = [
  { kind: 'html', labelKey: 'markdown.copyHtml' },
  { kind: 'markdown', labelKey: 'markdown.copyMarkdown' },
  { kind: 'plain', labelKey: 'markdown.copyPlain' },
];

const DOWNLOAD_ACTIONS: ReadonlyArray<{ kind: OutputKind; labelKey: TranslationKey }> = [
  { kind: 'html', labelKey: 'markdown.downloadHtml' },
  { kind: 'markdown', labelKey: 'markdown.downloadMd' },
  { kind: 'plain', labelKey: 'markdown.downloadTxt' },
];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] ?? char);
}

function documentTitle(source: string, fallback: string): string {
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(trimmed);
    return (heading?.[1] ?? trimmed).slice(0, TITLE_MAX_CHARS);
  }
  return fallback;
}

function buildHtmlDocument(fragment: string, title: string, lang: string): string {
  return [
    '<!DOCTYPE html>',
    `<html lang="${escapeHtml(lang)}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    '</head>',
    '<body>',
    fragment,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

export default function MarkdownStudio({ locale, messages }: MarkdownStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [source, setSource] = useState('');
  const [allowRemoteImages, setAllowRemoteImages] = useState(false);
  const [tab, setTab] = useState<Tab>('preview');
  const [copied, setCopied] = useState<OutputKind | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  // DOMPurify only exposes sanitize in a browser; on the server the pure renderer runs alone.
  const sanitizer = useMemo<MarkdownSanitizer | undefined>(
    () => (typeof DOMPurify.sanitize === 'function' ? DOMPurify : undefined),
    [],
  );

  const outcome = useMemo<{ result: MarkdownRenderResult | null; failure: RenderFailure | null }>(
    () => {
      try {
        return {
          result: renderMarkdown(source, {
            maxChars: MARKDOWN_MAX_CHARS,
            allowRemoteImages,
            sanitizer,
          }),
          failure: null,
        };
      } catch (caught) {
        return {
          result: null,
          failure:
            caught instanceof MarkdownError && caught.code === 'too-large' ? 'too-large' : 'generic',
        };
      }
    },
    [source, allowRemoteImages, sanitizer],
  );

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(null);
    setCopyFailed(false);
  }

  function handleSource(next: string) {
    resetCopyFeedback();
    setSource(next);
  }

  function handleRemote(next: boolean) {
    resetCopyFeedback();
    setAllowRemoteImages(next);
  }

  function handleTab(next: Tab) {
    if (next === tab) return;
    resetCopyFeedback();
    setTab(next);
  }

  function handleClear() {
    resetCopyFeedback();
    setSource('');
    setAllowRemoteImages(false);
    setTab('preview');
  }

  const hasSource = source.trim().length > 0;
  const html = outcome.result?.html ?? '';
  const plainText = outcome.result?.plainText ?? '';
  const hasResult = outcome.failure === null && outcome.result !== null && hasSource;
  const errorMessage =
    outcome.failure === 'too-large'
      ? t('markdown.errorTooLarge', { limit: numbers.format(MARKDOWN_MAX_CHARS) })
      : outcome.failure === 'generic'
        ? t('markdown.errorGeneric')
        : null;

  function valueFor(kind: OutputKind): string {
    if (kind === 'html') return html;
    if (kind === 'markdown') return source;
    return plainText;
  }

  async function handleCopy(kind: OutputKind) {
    const value = valueFor(kind);
    if (value.length === 0) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(value);
    if (seq !== copySeqRef.current) return;
    if (!ok) {
      setCopied(null);
      setCopyFailed(true);
      return;
    }
    setCopied(kind);
    setCopyFailed(false);
    copyTimerRef.current = window.setTimeout(() => {
      if (copySeqRef.current !== seq) return;
      setCopied(null);
      copyTimerRef.current = null;
    }, COPY_RESET_MS);
  }

  function handleDownload(kind: OutputKind) {
    if (kind === 'html') {
      if (html.length === 0) return;
      const title = documentTitle(source, t('tool.markdown.name'));
      const lang = locale.replace(/[^a-zA-Z-]/g, '') || 'en';
      const blob = new Blob([buildHtmlDocument(html, title, lang)], {
        type: 'text/html;charset=utf-8',
      });
      downloadBlob(blob, 'markdown.html');
      return;
    }
    if (kind === 'markdown') {
      if (source.length === 0) return;
      const blob = new Blob([source], { type: 'text/markdown;charset=utf-8' });
      downloadBlob(blob, 'markdown.md');
      return;
    }
    if (plainText.length === 0) return;
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, 'markdown.txt');
  }

  return (
    <section
      className="studio glass-strong kit-studio markdown-studio"
      aria-label={t('tool.markdown.name')}
    >
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="markdown-input">
              {t('markdown.inputLabel')}
            </label>
            <textarea
              id="markdown-input"
              className="field-input kit-textarea markdown-input"
              rows={14}
              value={source}
              placeholder={t('markdown.placeholder')}
              dir="auto"
              spellCheck={false}
              aria-invalid={outcome.failure !== null}
              aria-describedby="markdown-count"
              onChange={(event) => handleSource(event.currentTarget.value)}
            />
            <p id="markdown-count" className="kit-status markdown-count">
              {t('markdown.charCount', { count: numbers.format(source.length) })}
            </p>
          </div>

          <div className="markdown-remote">
            <label className="kit-check markdown-remote-check">
              <input
                type="checkbox"
                checked={allowRemoteImages}
                aria-describedby="markdown-remote-hint"
                onChange={(event) => handleRemote(event.currentTarget.checked)}
              />
              <span>{t('markdown.allowRemoteImages')}</span>
            </label>
            <p id="markdown-remote-hint" className="kit-hint markdown-remote-hint">
              {t('markdown.allowRemoteHint')}
            </p>
          </div>

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={source.length === 0 && !allowRemoteImages && tab === 'preview'}
              onClick={handleClear}
            >
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('markdown.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 id="markdown-result-title" className="kit-result-title">
            <Eye size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('markdown.previewLabel')}
          </h2>

          {errorMessage && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          )}

          {!errorMessage && !hasResult && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <FileText size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('markdown.emptyTitle')}</p>
              <p className="kit-empty-body">{t('markdown.emptyBody')}</p>
            </div>
          )}

          {!errorMessage && hasResult && (
            <>
              <div
                className="segmented segmented-fill kit-mode-switch markdown-tabs"
                role="group"
                aria-labelledby="markdown-result-title"
              >
                {TABS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="segmented-option kit-mode-option"
                    aria-pressed={tab === option.id}
                    onClick={() => handleTab(option.id)}
                  >
                    {t(option.labelKey)}
                  </button>
                ))}
              </div>

              {tab === 'preview' && (
                <div className="markdown-preview-panel">
                  <div
                    className="markdown-preview"
                    role="region"
                    aria-label={t('markdown.previewLabel')}
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                  <p className="kit-hint markdown-preview-note">{t('markdown.previewNote')}</p>
                </div>
              )}

              {tab === 'html' && (
                <textarea
                  id="markdown-html-output"
                  className="field-input kit-textarea kit-output markdown-output"
                  rows={12}
                  readOnly
                  value={html}
                  aria-label={t('markdown.htmlLabel')}
                  dir="ltr"
                  spellCheck={false}
                />
              )}

              {tab === 'plain' && (
                <textarea
                  id="markdown-plain-output"
                  className="field-input kit-textarea kit-output markdown-output"
                  rows={12}
                  readOnly
                  value={plainText}
                  aria-label={t('markdown.plainLabel')}
                  dir="auto"
                  spellCheck={false}
                />
              )}

              <div className="markdown-actions">
                <div className="kit-copy-row">
                  {COPY_ACTIONS.map((action) => (
                    <button
                      key={action.kind}
                      type="button"
                      className={'btn btn-secondary' + (copied === action.kind ? ' is-copied' : '')}
                      disabled={valueFor(action.kind).length === 0}
                      onClick={() => void handleCopy(action.kind)}
                    >
                      {copied === action.kind ? (
                        <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                      )}
                      {t(action.labelKey)}
                    </button>
                  ))}
                </div>
                <div className="kit-copy-row">
                  {DOWNLOAD_ACTIONS.map((action) => (
                    <button
                      key={action.kind}
                      type="button"
                      className="btn btn-secondary"
                      disabled={valueFor(action.kind).length === 0}
                      onClick={() => handleDownload(action.kind)}
                    >
                      <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                      {t(action.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('markdown.copyError')}</p>
                </div>
              )}
            </>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('markdown.statusCopied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('markdown.privacyNote')}
      </p>
    </section>
  );
}
