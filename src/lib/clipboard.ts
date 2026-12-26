/** Legacy selection copy used when the async Clipboard API is missing or denied. */
function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const previous =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const proxy = document.createElement('textarea');
  proxy.value = text;
  proxy.readOnly = true;
  proxy.tabIndex = -1;
  proxy.setAttribute('aria-hidden', 'true');
  proxy.setAttribute('dir', 'ltr');
  proxy.style.position = 'fixed';
  proxy.style.insetBlockStart = '0';
  proxy.style.insetInlineStart = '-9999px';
  proxy.style.opacity = '0';
  proxy.style.pointerEvents = 'none';
  document.body.append(proxy);
  let copied = false;
  try {
    proxy.focus({ preventScroll: true });
    proxy.select();
    proxy.setSelectionRange(0, text.length);
    copied = document.execCommand('copy');
  } catch {
    // Keep the failure flag when the legacy command is unavailable or throws.
  } finally {
    proxy.remove();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  }
  return copied;
}

/** Copy through the Clipboard API first, with a temporary-textarea fallback and final failure flag. */
export async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied, insecure context, or non-focused document: try the legacy path.
  }
  return legacyCopy(text);
}
