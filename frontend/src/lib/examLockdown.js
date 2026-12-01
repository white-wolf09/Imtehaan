// Browser fullscreen and lockdown helpers for active student exam/quiz sessions.

export function isFullscreenActive() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
  );
}

export async function enterExamFullscreen() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  if (!isFullscreenActive()) {
    const req =
      el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen;
    if (req) {
      try {
        await req.call(el, { navigationUI: 'hide' });
      } catch {
        try {
          await req.call(el);
        } catch {
          return false;
        }
      }
    }
  }
  if (typeof navigator !== 'undefined' && navigator.keyboard?.lock) {
    try {
      await navigator.keyboard.lock();
    } catch {
      // Keyboard Lock API is supported only in Chromium fullscreen contexts.
    }
  }
  return isFullscreenActive();
}

export async function exitExamFullscreen() {
  if (typeof navigator !== 'undefined' && navigator.keyboard?.unlock) {
    try {
      navigator.keyboard.unlock();
    } catch {
      // Ignore unlock errors
    }
  }
  if (typeof document === 'undefined' || !isFullscreenActive()) return;
  const exit =
    document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.mozCancelFullScreen ||
    document.msExitFullscreen;
  if (exit) {
    try {
      await exit.call(document);
    } catch {
      // Ignore exit errors
    }
  }
}

const BLOCKED_CTRL_KEYS = new Set([
  't', 'n', 'w', 'r', 'l', 'u', 'p', 's', 'f', 'g', 'h', 'j', 'k', 'c', 'v', 'x', 'a',
  'tab', 'pageup', 'pagedown', '1', '2', '3', '4', '5', '6', '7', '8', '9',
]);

const BLOCKED_CTRL_SHIFT_KEYS = new Set(['i', 'j', 'c', 'n', 't', 'k', 'm', 'delete']);

export function isBlockedExamKey(e) {
  const key = String(e.key || '').toLowerCase();
  if (['escape', 'f5', 'f6', 'f11', 'f12', 'contextmenu', 'meta', 'os'].includes(key)) {
    return true;
  }
  if (e.altKey && ['tab', 'f4', 'arrowleft', 'arrowright', 'd', 'home'].includes(key)) {
    return true;
  }
  if (e.ctrlKey || e.metaKey) {
    if (BLOCKED_CTRL_KEYS.has(key)) return true;
    if (e.shiftKey && BLOCKED_CTRL_SHIFT_KEYS.has(key)) return true;
  }
  return false;
}
