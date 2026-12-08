interface FullscreenControls {
  fullscreenButton: HTMLButtonElement;
  fullscreenMessage: HTMLElement;
}
interface TabletDeviceControls extends FullscreenControls {
  wakeMessage: HTMLElement;
}

/** Shared by the tablet and phone. Does not change game state. */
export function setupFullscreen({
  fullscreenButton, fullscreenMessage,
}: FullscreenControls) {
  const fullTarget = document.documentElement;
  const fullscreenHint = 'Lo schermo intero non è disponibile qui. Puoi giocare lo stesso.';

  function say(element: HTMLElement, message = '') {
    element.textContent = message;
    element.hidden = !message;
  }

  function refreshFullscreen() {
    const active = Boolean(document.fullscreenElement);
    fullscreenButton.textContent = active ? 'Esci dallo schermo intero' : 'Schermo intero';
    fullscreenButton.setAttribute('aria-pressed', String(active));
    say(fullscreenMessage);
  }

  let fullscreenPending = false;
  fullscreenButton.addEventListener('click', async () => {
    if (fullscreenPending) return;
    fullscreenPending = true;
    say(fullscreenMessage);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.fullscreenEnabled && typeof fullTarget.requestFullscreen === 'function') {
        await fullTarget.requestFullscreen();
      } else {
        say(fullscreenMessage, fullscreenHint);
      }
    } catch {
      say(fullscreenMessage, fullscreenHint);
    } finally {
      fullscreenPending = false;
    }
  });
  document.addEventListener('fullscreenchange', refreshFullscreen);
  refreshFullscreen();
}

/** Wake Lock remains exclusive to the shared tablet. */
export function setupTabletDevice({ fullscreenButton, fullscreenMessage, wakeMessage }: TabletDeviceControls) {
  setupFullscreen({ fullscreenButton, fullscreenMessage });
  const wakeHint = 'Lo schermo potrebbe spegnersi. Se succede, aumenta il tempo di spegnimento nelle impostazioni del tablet.';
  function say(element: HTMLElement, message = '') {
    element.textContent = message;
    element.hidden = !message;
  }

  let enabled = false;
  let pageAway = false;
  let generation = 0;
  let pending = false;
  let lock: WakeLockSentinel | undefined;
  const shouldHold = () => enabled && !pageAway && document.visibilityState === 'visible';

  async function updateLock() {
    if (!shouldHold() || lock || pending) return;
    const attempt = generation;
    pending = true;
    try {
      if (typeof navigator.wakeLock?.request !== 'function') {
        say(wakeMessage, wakeHint);
        return;
      }
      const obtained = await navigator.wakeLock.request('screen');
      if (!shouldHold() || attempt !== generation) {
        await obtained.release().catch(() => {});
        return;
      }
      if (obtained.released) {
        say(wakeMessage, wakeHint);
        return;
      }
      lock = obtained;
      say(wakeMessage);
      obtained.addEventListener('release', () => {
        if (lock !== obtained) return;
        lock = undefined;
        if (shouldHold()) say(wakeMessage, wakeHint);
      }, { once: true });
    } catch {
      if (shouldHold() && attempt === generation) say(wakeMessage, wakeHint);
    } finally {
      pending = false;
      // Revisit only if the campaign or visibility changed during a pending
      // request. Never spin when the platform is denying requests.
      if (attempt !== generation && shouldHold()) void updateLock();
    }
  }

  function reevaluateLock() {
    generation++;
    if (shouldHold()) {
      void updateLock();
    } else {
      const previous = lock;
      lock = undefined;
      void previous?.release().catch(() => {});
      say(wakeMessage);
    }
  }

  document.addEventListener('visibilitychange', reevaluateLock);
  window.addEventListener('pagehide', () => {
    pageAway = true;
    reevaluateLock();
  });
  window.addEventListener('pageshow', () => {
    if (!pageAway) return;
    pageAway = false;
    reevaluateLock();
  });

  return {
    setKeepAwake(active: boolean) {
      if (enabled === active) return;
      enabled = active;
      reevaluateLock();
    },
  };
}
