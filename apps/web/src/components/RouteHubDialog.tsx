import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { followDialogViewport } from '../lib/dialogViewport';

export function RouteHubDialog({ title, description, routeId, mode, opener, onClose, children }: {
  title: string;
  description: string;
  routeId: string;
  mode: string;
  opener: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const capturedOpener = useRef(opener);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    close.current?.focus();
    const detach = followDialogViewport(element);
    return () => {
      detach();
      element.close();
      window.requestAnimationFrame(() => {
        // A handoff or reservation dialog may be replacing this one. Respect its focus.
        if (document.querySelector('dialog[open]')) return;
        const original = capturedOpener.current;
        const routeCard = Array.from(document.querySelectorAll<HTMLElement>('[data-route-hub-return]'))
          .find((target) => target.dataset.routeHubReturn === routeId);
        const target = original?.isConnected && original !== document.body
          ? original : routeCard ?? document.getElementById('transport-page-heading');
        if (target?.isConnected) target.focus({ preventScroll: true });
      });
    };
  }, [routeId]);

  return (
    <dialog
      ref={dialog}
      className="transport-dialog"
      style={{ width: 'min(768px, calc(100% - 28px))' }}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="transport-dialog-inner">
        <header className="transport-dialog-heading">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p>{mode}</p>
            <h2 id={titleId}>Route Hub: {title}</h2>
            <p id={descriptionId}>{description}</p>
          </div>
          <button ref={close} type="button" onClick={onClose}
            className="workspace-icon-button shrink-0" aria-label="Close Route Hub">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
