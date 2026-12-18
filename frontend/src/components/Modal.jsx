// Oma dialogi (ei window.confirm: PWA:ssa ongelmallinen). Portaalissa, jotta klikit eivät
// kupli korttien läpi ja z-index on alanavigaation yläpuolella.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = e => e.key === 'Escape' && close.current?.();
    document.addEventListener('keydown', onKey);
    const first = ref.current?.querySelector('input:not([hidden]), select, textarea');
    first?.focus({ preventScroll: true });
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmModal({ title, text, confirmLabel = 'Poista', danger = true, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      {text && <p>{text}</p>}
      <div className="actions">
        <button className="btn-quiet" onClick={onClose}>Peruuta</button>
        <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}
