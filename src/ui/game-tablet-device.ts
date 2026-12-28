interface FullscreenControls {
  fullscreenButton: HTMLButtonElement;
  fullscreenMessage: HTMLElement;
}
interface TabletDeviceControls extends FullscreenControls {
  wakeMessage: HTMLElement;
}

/** Shared by the tablet and phone. Does not change game state. */
export function isStandaloneDisplay(){
  const nav=navigator as Navigator & { standalone?: boolean };
  return nav.standalone===true || window.matchMedia?.('(display-mode: standalone)')?.matches===true;
}

export function setupFullscreen({
  fullscreenButton, fullscreenMessage,
}: FullscreenControls) {
  const fullTarget = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean;
    webkitExitFullscreen?: () => void;
  };
  const onIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const fullscreenHint = onIOS
    ? 'Puoi giocare lo stesso. Per usare più spazio, apri il gioco in Safari: Condividi → Aggiungi alla schermata Home → Apri come app web (se presente). Poi apri l’icona dalla Home. Per una partita online, incolla il link d’invito in «Entra dal telefono». Per giocare sullo stesso Wi-Fi, apri «Partita locale» e scansiona il codice QR.'
    : 'Lo schermo intero non è disponibile qui. Puoi giocare lo stesso.';
  const nativeActive = () => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

  function say(element: HTMLElement, message = '') {
    element.textContent = message;
    element.hidden = !message;
  }

  function refreshFullscreen() {
    const active = nativeActive();
    const installed = !active && isStandaloneDisplay();
    fullscreenButton.disabled = installed;
    fullscreenButton.textContent = active ? 'Esci dallo schermo intero' : installed ? 'Modalità app attiva' : 'Schermo intero';
    fullscreenButton.setAttribute('aria-pressed', String(active || installed));
    say(fullscreenMessage);
  }

  let fullscreenPending = false;
  fullscreenButton.addEventListener('click', async () => {
    if (fullscreenPending) return;
    fullscreenPending = true;
    say(fullscreenMessage);
    try {
      if (doc.fullscreenElement) {
        await doc.exitFullscreen();
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      } else if (doc.fullscreenEnabled && typeof fullTarget.requestFullscreen === 'function') {
        await fullTarget.requestFullscreen();
      } else if (typeof doc.fullscreenEnabled === 'undefined' && doc.webkitFullscreenEnabled !== false && typeof fullTarget.webkitRequestFullscreen === 'function') {
        await fullTarget.webkitRequestFullscreen();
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
  document.addEventListener('webkitfullscreenchange', refreshFullscreen);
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
