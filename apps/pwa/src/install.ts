// Botón "Instalar app" de la PWA.
// - Chrome/Edge/Android: se captura `beforeinstallprompt` y se muestra el diálogo nativo al pulsar.
// - iPhone/iPad (Safari): no existe ese evento; se muestran los pasos para "Agregar a inicio".
// - Si la app ya corre instalada (modo standalone), el botón no aparece.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS se reporta como Mac

export function setupInstall() {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-install]'));
  const iosDialog = document.querySelector<HTMLDialogElement>('#ios-install')!;
  let deferred: BeforeInstallPromptEvent | null = null;

  const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-install-card]'));
  const showButtons = (visible: boolean) => cards.forEach((c) => c.classList.toggle('hidden', !visible));

  if (isStandalone()) {
    showButtons(false);
    return;
  }

  // iOS: el botón abre las instrucciones.
  if (isIOS()) showButtons(true);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // evita el mini-banner del navegador; usamos nuestro botón
    deferred = e as BeforeInstallPromptEvent;
    showButtons(true);
  });

  window.addEventListener('appinstalled', () => {
    deferred = null;
    showButtons(false);
  });

  buttons.forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (deferred) {
        await deferred.prompt();
        const { outcome } = await deferred.userChoice;
        if (outcome === 'accepted') showButtons(false);
        deferred = null;
      } else if (isIOS()) {
        iosDialog.showModal();
      }
    }),
  );

  iosDialog.querySelector('button')!.addEventListener('click', () => iosDialog.close());
}
