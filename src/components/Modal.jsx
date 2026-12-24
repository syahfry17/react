export default function Modal({ title, onClose, footer, children, closeDisabled }) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modalTitle"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !closeDisabled) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 id="modalTitle" className="modal-title">{title}</h2>
          <button
            className="modal-close"
            type="button"
            aria-label="Tutup"
            disabled={closeDisabled}
            onClick={onClose}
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
