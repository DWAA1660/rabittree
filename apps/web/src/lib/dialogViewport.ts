// A mobile keyboard can shrink only the visual viewport, leaving 100dvh and
// native dialog centering based on the larger layout viewport.
export function followDialogViewport(dialog: HTMLDialogElement) {
  const viewport = window.visualViewport;
  let frame = 0;

  function measure() {
    frame = 0;
    if (!dialog.open) return;
    const active = document.activeElement;
    const editing = active instanceof HTMLElement && dialog.contains(active) &&
      active.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=hidden]), [contenteditable=true]');
    const shrunk = Boolean(viewport && Math.abs(viewport.scale - 1) < 0.02 &&
      window.innerHeight - viewport.height > 110);
    if (viewport && shrunk) {
      dialog.dataset.visibleViewport = 'true';
      dialog.style.setProperty('--dialog-visible-height', `${viewport.height}px`);
      dialog.style.setProperty('--dialog-visible-top', `${Math.max(0, viewport.offsetTop)}px`);
    } else {
      delete dialog.dataset.visibleViewport;
      dialog.style.removeProperty('--dialog-visible-height');
      dialog.style.removeProperty('--dialog-visible-top');
    }

    // Move only this dialog (and only as much as necessary), not the page
    // behind it. Keeping the existing scroll matters during rotation.
    if (editing && active instanceof HTMLElement) {
      const bounds = dialog.getBoundingClientRect();
      const field = active.getBoundingClientRect();
      const header = dialog.querySelector('.transport-dialog-heading')?.getBoundingClientRect();
      const top = Math.max(bounds.top, header?.bottom ?? bounds.top) + 8;
      const bottom = bounds.bottom - 8;
      if (field.height <= bottom - top) {
        if (field.bottom > bottom) dialog.scrollTop += field.bottom - bottom;
        else if (field.top < top) dialog.scrollTop -= top - field.top;
      }
    }
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(measure);
  }

  window.addEventListener('resize', schedule, { passive: true });
  viewport?.addEventListener('resize', schedule, { passive: true });
  viewport?.addEventListener('scroll', schedule, { passive: true });
  dialog.addEventListener('focusin', schedule);
  schedule();
  return () => {
    window.cancelAnimationFrame(frame);
    window.removeEventListener('resize', schedule);
    viewport?.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
    dialog.removeEventListener('focusin', schedule);
  };
}
