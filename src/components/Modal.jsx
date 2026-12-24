import { useEffect, useId, useRef } from 'react';

const modalStack = [];
let savedBodyOverflow = '';

export default function Modal({
  title,
  onClose,
  footer,
  children,
  closeDisabled = false,
  className = '',
}) {
  const titleId = useId();
  const instanceIdRef = useRef(Symbol('modal'));
  const closeBtnRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  const mouseDownOnBackdropRef = useRef(false);

  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;

  useEffect(() => {
    const id = instanceIdRef.current;
    const prevFocused = document.activeElement;

    if (modalStack.length === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    modalStack.push(id);

    if (closeBtnRef.current && typeof closeBtnRef.current.focus === 'function') {
      closeBtnRef.current.focus();
    }

    function handleKeyDown(e) {
      if (e.key !== 'Escape') return;
      if (modalStack[modalStack.length - 1] !== id) return;
      if (closeDisabledRef.current) return;
      if (typeof onCloseRef.current === 'function') onCloseRef.current();
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const idx = modalStack.indexOf(id);
      if (idx >= 0) modalStack.splice(idx, 1);
      if (modalStack.length === 0) {
        document.body.style.overflow = savedBodyOverflow;
      }
      if (
        prevFocused &&
        prevFocused.isConnected &&
        typeof prevFocused.focus === 'function'
      ) {
        prevFocused.focus();
      }
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const startedOutside = mouseDownOnBackdropRef.current;
        mouseDownOnBackdropRef.current = false;
        if (startedOutside && e.target === e.currentTarget && !closeDisabled && onClose) {
          onClose();
        }
      }}
    >
      <div className={'modal-sheet' + (className ? ' ' + className : '')}>
        <div className="modal-header">
          <h2 id={titleId} className="modal-title">{title}</h2>
          <button
            ref={closeBtnRef}
            className="modal-close"
            type="button"
            aria-label="Tutup"
            disabled={closeDisabled}
            onClick={() => {
              if (!closeDisabled && onClose) onClose();
            }}
          >
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer-sticky">{footer}</div>}
      </div>
    </div>
  );
}
