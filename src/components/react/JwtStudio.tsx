import {
  Check,
  CircleAlert,
  Copy,
  Eraser,
  Info,
  KeyRound,
  KeySquare,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  JWT_HMAC_ALGORITHMS,
  JWT_TIME_CLAIMS,
  JwtError,
  JwtVerifyError,
  decodeJwt,
  readNumericDate,
  timeClaimStatus,
  verifyJwtSignature,
} from '@/lib/jwt/jwt';
import type {
  DecodedJwt,
  JwtErrorCode,
  JwtHmacAlgorithm,
  JwtTimeClaim,
  JwtTimeClaimState,
} from '@/lib/jwt/jwt';
import { MAX_DATE_MS, formatZonedDateTime } from '@/lib/timestamp/timestamp';
import '@/styles/tool-kit.css';
import '@/styles/tool-data-extra.css';

interface JwtStudioProps {
  locale: string;
  messages: Messages;
}

type CopyTarget = 'header' | 'payload' | 'signature';
type BadgeTone = 'success' | 'danger' | 'warning';

interface StatusBadge {
  labelKey: TranslationKey;
  tone: BadgeTone;
}

type TimeClaimView =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'value'; seconds: number; milliseconds: number };

const COPY_RESET_MS = 2000;
const readClock = () => Date.now();

const JWT_ERROR_KEYS: Record<JwtErrorCode, TranslationKey> = {
  empty: 'jwt.errorEmpty',
  'too-large': 'jwt.errorTooLarge',
  format: 'jwt.errorFormat',
  base64: 'jwt.errorBase64',
  utf8: 'jwt.errorUtf8',
  json: 'jwt.errorJson',
  header: 'jwt.errorHeader',
  payload: 'jwt.errorPayload',
};

const CLAIM_BADGES: Record<JwtTimeClaimState, StatusBadge> = {
  expired: { labelKey: 'jwt.statusExpired', tone: 'danger' },
  valid: { labelKey: 'jwt.statusValid', tone: 'success' },
  notYetValid: { labelKey: 'jwt.statusNotYetValid', tone: 'warning' },
  active: { labelKey: 'jwt.statusActive', tone: 'success' },
};

const TEXT_CLAIMS: ReadonlyArray<{
  claim: 'iss' | 'sub' | 'aud';
  labelKey: TranslationKey;
}> = [
  { claim: 'iss', labelKey: 'jwt.claimIssuer' },
  { claim: 'sub', labelKey: 'jwt.claimSubject' },
  { claim: 'aud', labelKey: 'jwt.claimAudience' },
];

const TIME_CLAIM_LABELS: Record<JwtTimeClaim, TranslationKey> = {
  exp: 'jwt.claimExpires',
  iat: 'jwt.claimIssuedAt',
  nbf: 'jwt.claimNotBefore',
};

function jwtErrorKey(error: unknown): TranslationKey {
  if (error instanceof JwtError) return JWT_ERROR_KEYS[error.code] ?? 'jwt.errorGeneric';
  return 'jwt.errorGeneric';
}

/** Format a registered claim as readable text; arrays become a comma-separated list. */
function formatClaimValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item : JSON.stringify(item) ?? String(item)))
      .join(', ');
  }
  return JSON.stringify(value) ?? String(value);
}

function readTimeClaim(
  payload: Record<string, unknown>,
  claim: JwtTimeClaim,
): TimeClaimView {
  const raw = payload[claim];
  if (raw === undefined || raw === null) return { kind: 'missing' };
  const seconds = readNumericDate(payload, claim);
  if (seconds === null) return { kind: 'invalid' };
  const milliseconds = seconds * 1000;
  if (!Number.isFinite(milliseconds) || Math.abs(milliseconds) > MAX_DATE_MS) {
    return { kind: 'invalid' };
  }
  return { kind: 'value', seconds, milliseconds };
}

export default function JwtStudio({ messages }: JwtStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [token, setToken] = useState('');
  const [result, setResult] = useState<DecodedJwt | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [now, setNow] = useState(() => readClock());
  const [copiedKey, setCopiedKey] = useState<CopyTarget | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [verifySecret, setVerifySecret] = useState('');
  const [verifyAlgorithm, setVerifyAlgorithm] = useState<JwtHmacAlgorithm>('HS256');
  const [verifying, setVerifying] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<'idle' | 'verified' | 'invalid'>('idle');
  const [verifyError, setVerifyError] = useState<TranslationKey | null>(null);
  const verifySeqRef = useRef(0);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!result) return;
    const tick = () => setNow(readClock());
    const timer = window.setInterval(tick, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [result]);

  function clearVerification() {
    verifySeqRef.current += 1;
    setVerifying(false);
    setVerifyStatus('idle');
    setVerifyError(null);
  }

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopiedKey(null);
    setCopyFailed(false);
  }

  function clearOutcome() {
    resetCopyFeedback();
    clearVerification();
    setResult(null);
    setError(null);
  }

  function handleToken(next: string) {
    clearOutcome();
    setToken(next);
  }

  function handleClear() {
    clearOutcome();
    setNow(readClock());
    setToken('');
    setVerifySecret('');
  }

  function handleVerifySecret(next: string) {
    clearVerification();
    setVerifySecret(next);
  }

  function handleVerifyAlgorithm(next: JwtHmacAlgorithm) {
    if (next === verifyAlgorithm) return;
    clearVerification();
    setVerifyAlgorithm(next);
  }

  async function handleVerify() {
    if (!result || verifying) return;
    clearVerification();
    if (verifySecret.length === 0) {
      setVerifyError('jwt.verifyErrorSecret');
      return;
    }
    const runId = verifySeqRef.current + 1;
    verifySeqRef.current = runId;
    setVerifying(true);
    try {
      const outcome = await verifyJwtSignature(token, verifySecret, {
        algorithm: verifyAlgorithm,
      });
      if (runId !== verifySeqRef.current) return;
      setVerifyStatus(outcome.status);
    } catch (caught) {
      if (runId !== verifySeqRef.current) return;
      if (caught instanceof JwtVerifyError) {
        const keys: Record<string, TranslationKey> = {
          'invalid-algorithm': 'jwt.verifyErrorAlgorithm',
          'algorithm-mismatch': 'jwt.verifyErrorMismatch',
          'invalid-secret': 'jwt.verifyErrorSecret',
          crypto: 'jwt.verifyErrorCrypto',
        };
        setVerifyError(keys[caught.code] ?? 'jwt.verifyErrorGeneric');
      } else if (caught instanceof JwtError) {
        setVerifyError(jwtErrorKey(caught));
      } else {
        setVerifyError('jwt.verifyErrorGeneric');
      }
    } finally {
      if (runId === verifySeqRef.current) setVerifying(false);
    }
  }

  function handleDecode(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    clearOutcome();
    try {
      const decoded = decodeJwt(token);
      setResult(decoded);
      setNow(readClock());
    } catch (caught) {
      setError(jwtErrorKey(caught));
    }
  }

  async function handleCopy(target: CopyTarget, value: string) {
    if (!value && target === 'signature') return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(value);
    if (seq !== copySeqRef.current) return;
    setCopiedKey(ok ? target : null);
    setCopyFailed(!ok);
    if (ok) {
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopiedKey(null);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  const statusText = copiedKey !== null ? t('common.copied') : '';

  return (
    <section
      className="studio glass-strong kit-studio jwt-studio"
      aria-label={t('tool.jwt.name')}
    >
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleDecode} noValidate>
          <div className="kit-field">
            <label className="field-label" htmlFor="jwt-input">
              {t('jwt.inputLabel')}
            </label>
            <textarea
              id="jwt-input"
              className="field-textarea kit-textarea jwt-textarea"
              value={token}
              placeholder={t('jwt.placeholder')}
              aria-describedby="jwt-input-hint"
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(event) => handleToken(event.currentTarget.value)}
            />
            <p id="jwt-input-hint" className="field-hint kit-hint">
              {t('jwt.tokenHint')}
            </p>
          </div>

          <div className="kit-actions">
            <button type="submit" className="btn btn-primary kit-action">
              <KeyRound size={17} strokeWidth={2} aria-hidden="true" />
              {t('jwt.decode')}
            </button>
            <button
              type="button"
              className="btn btn-secondary jwt-clear"
              disabled={token.length === 0}
              onClick={handleClear}
            >
              <Eraser size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('common.clear')}
            </button>
          </div>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <KeySquare size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('jwt.resultTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          {result && (
            <>
              <section className="jwt-section" aria-labelledby="jwt-header-heading">
                <div className="jwt-section-head">
                  <h3 id="jwt-header-heading" className="kit-section-title">
                    {t('jwt.headerLabel')}
                  </h3>
                  <button
                    type="button"
                    className={`btn btn-secondary btn-sm jwt-copy${
                      copiedKey === 'header' ? ' is-copied' : ''
                    }`}
                    onClick={() => void handleCopy('header', result.headerJson)}
                  >
                    {copiedKey === 'header' ? (
                      <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {t('jwt.copyHeader')}
                  </button>
                </div>
                <pre className="jwt-json" dir="ltr">
                  {result.headerJson}
                </pre>
              </section>

              <section className="jwt-section" aria-labelledby="jwt-payload-heading">
                <div className="jwt-section-head">
                  <h3 id="jwt-payload-heading" className="kit-section-title">
                    {t('jwt.payloadLabel')}
                  </h3>
                  <button
                    type="button"
                    className={`btn btn-secondary btn-sm jwt-copy${
                      copiedKey === 'payload' ? ' is-copied' : ''
                    }`}
                    onClick={() => void handleCopy('payload', result.payloadJson)}
                  >
                    {copiedKey === 'payload' ? (
                      <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {t('jwt.copyPayload')}
                  </button>
                </div>
                <pre className="jwt-json" dir="ltr">
                  {result.payloadJson}
                </pre>
              </section>

              <section className="jwt-section" aria-labelledby="jwt-signature-heading">
                <div className="jwt-section-head">
                  <h3 id="jwt-signature-heading" className="kit-section-title">
                    {t('jwt.signatureLabel')}
                  </h3>
                  <button
                    type="button"
                    className={`btn btn-secondary btn-sm jwt-copy${
                      copiedKey === 'signature' ? ' is-copied' : ''
                    }`}
                    disabled={result.signature.length === 0}
                    onClick={() => void handleCopy('signature', result.signature)}
                  >
                    {copiedKey === 'signature' ? (
                      <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {t('jwt.copySignature')}
                  </button>
                </div>
                <code className="jwt-signature" dir="ltr">
                  {result.signature || '—'}
                </code>
              </section>

              <section className="jwt-section" aria-labelledby="jwt-verify-heading">
                <h3 id="jwt-verify-heading" className="kit-section-title">
                  {t('jwt.verifyTitle')}
                </h3>
                <p className="field-hint kit-hint">{t('jwt.verifyHint')}</p>
                <div className="kit-switch">
                  <span id="jwt-verify-alg-label" className="field-label kit-switch-label">
                    {t('jwt.verifyAlgorithmLabel')}
                  </span>
                  <div
                    className="segmented segmented-fill"
                    role="group"
                    aria-labelledby="jwt-verify-alg-label"
                  >
                    {JWT_HMAC_ALGORITHMS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        className="segmented-option"
                        aria-pressed={verifyAlgorithm === option}
                        disabled={verifying}
                        onClick={() => handleVerifyAlgorithm(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="kit-field">
                  <label className="field-label" htmlFor="jwt-verify-secret">
                    {t('jwt.verifySecretLabel')}
                  </label>
                  <input
                    id="jwt-verify-secret"
                    className="field-input"
                    type="password"
                    value={verifySecret}
                    placeholder={t('jwt.verifyPlaceholder')}
                    autoComplete="off"
                    dir="ltr"
                    spellCheck={false}
                    disabled={verifying}
                    onChange={(event) => handleVerifySecret(event.currentTarget.value)}
                  />
                </div>
                <div className="kit-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={verifying}
                    onClick={() => void handleVerify()}
                  >
                    <KeySquare size={17} strokeWidth={2} aria-hidden="true" />
                    {t('jwt.verifyAction')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={verifying || verifySecret.length === 0}
                    onClick={() => {
                      clearVerification();
                      setVerifySecret('');
                    }}
                  >
                    <Eraser size={17} strokeWidth={1.9} aria-hidden="true" />
                    {t('jwt.verifyClear')}
                  </button>
                </div>
                {verifyStatus !== 'idle' && (
                  <div
                    className={`notice ${verifyStatus === 'verified' ? 'notice-success' : 'notice-danger'} jwt-verify-status`}
                    role="status"
                  >
                    <p>
                      {t(
                        verifyStatus === 'verified'
                          ? 'jwt.verifyStatusVerified'
                          : 'jwt.verifyStatusInvalid',
                      )}
                    </p>
                  </div>
                )}
                {verifyError && (
                  <div className="notice notice-danger kit-error-box" role="alert">
                    <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                    <p>{t(verifyError)}</p>
                  </div>
                )}
              </section>

              <section className="jwt-section" aria-labelledby="jwt-claims-heading">
                <h3 id="jwt-claims-heading" className="kit-section-title">
                  {t('jwt.claimsTitle')}
                </h3>
                <dl className="jwt-claims">
                  {TEXT_CLAIMS.map(({ claim, labelKey }) => {
                    const value = formatClaimValue(result.payload[claim]);
                    return (
                      <div key={claim} className="jwt-claim-row">
                        <dt className="jwt-claim-label">{t(labelKey)}</dt>
                        <dd
                          className={`jwt-claim-value${value === null ? ' is-missing' : ''}`}
                        >
                          {value === null ? (
                            t('jwt.claimMissing')
                          ) : (
                            <code dir="ltr">{value}</code>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                  {JWT_TIME_CLAIMS.map((claim) => {
                    const view = readTimeClaim(result.payload, claim);
                    const state =
                      view.kind === 'value' ? timeClaimStatus(claim, view.seconds, now) : null;
                    const status = state ? CLAIM_BADGES[state] : null;
                    return (
                      <div key={claim} className="jwt-claim-row">
                        <dt className="jwt-claim-label">{t(TIME_CLAIM_LABELS[claim])}</dt>
                        {view.kind === 'value' ? (
                          <dd className="jwt-claim-value">
                            <span className="jwt-claim-times">
                              <span className="jwt-time">
                                <span className="jwt-time-zone">
                                  {t('timestamp.utcLabel')}
                                </span>
                                <code className="jwt-time-value" dir="ltr">
                                  {formatZonedDateTime(view.milliseconds, 'UTC')}
                                </code>
                              </span>
                              <span className="jwt-time">
                                <span className="jwt-time-zone">
                                  {t('timestamp.localLabel')}
                                </span>
                                <code className="jwt-time-value" dir="ltr">
                                  {formatZonedDateTime(view.milliseconds)}
                                </code>
                              </span>
                            </span>
                            {status && (
                              <span className={`jwt-badge is-${status.tone}`}>
                                {t(status.labelKey)}
                              </span>
                            )}
                          </dd>
                        ) : (
                          <dd className="jwt-claim-value is-missing">
                            {view.kind === 'invalid'
                              ? t('jwt.claimInvalid')
                              : t('jwt.claimMissing')}
                          </dd>
                        )}
                      </div>
                    );
                  })}
                </dl>
              </section>
            </>
          )}

          {!result && !error && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <KeySquare size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('jwt.emptyTitle')}</p>
              <p className="kit-empty-body">{t('jwt.emptyBody')}</p>
            </div>
          )}

          {copyFailed && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('common.copyError')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('jwt.notice')}
      </p>
    </section>
  );
}
