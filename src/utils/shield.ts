export function installUiShield(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const isEditableTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest('input, textarea, select, [contenteditable="true"]')
    );
  };

  document.addEventListener('contextmenu', event => {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('.pad, input, textarea, select, [contenteditable="true"]')
    ) {
      return;
    }
    event.preventDefault();
  });

  document.addEventListener('copy', event => {
    if (isEditableTarget(event.target)) return;
    event.preventDefault();
  });

  document.addEventListener('cut', event => {
    if (isEditableTarget(event.target)) return;
    event.preventDefault();
  });

  document.addEventListener('dragstart', event => {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('[draggable="true"]') &&
      !(target instanceof HTMLImageElement)
    ) {
      return;
    }
    event.preventDefault();
  });

  window.addEventListener(
    'keydown',
    event => {
      const key = event.key.toLowerCase();
      const ctrlOrMeta = event.ctrlKey || event.metaKey;

      const isDevToolsKey =
        event.key === 'F12' ||
        (ctrlOrMeta &&
          event.shiftKey &&
          (key === 'i' || key === 'j' || key === 'c' || key === 'k')) ||
        (event.metaKey &&
          event.altKey &&
          (key === 'i' || key === 'j' || key === 'c' || key === 'u'));

      const isViewOrSaveKey =
        ctrlOrMeta && !event.shiftKey && (key === 'u' || key === 's');

      if (isDevToolsKey || isViewOrSaveKey) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true
  );
}
