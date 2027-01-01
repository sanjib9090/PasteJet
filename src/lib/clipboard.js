function legacyCopy(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.select();
    if (!document.execCommand('copy')) throw new Error('Copy failed');
  } finally {
    textarea.remove();
  }
}

/**
 * Copies text to the clipboard. Uses the async Clipboard API when available
 * and falls back to a hidden textarea when it is blocked (insecure context,
 * lost focus, denied permission).
 */
export async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Permission denied or the document lost focus: try the legacy path.
    }
  }
  legacyCopy(text);
}
