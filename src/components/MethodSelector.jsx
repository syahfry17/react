const OPTIONS = [
  { id: 'cash', label: 'Tunai' },
  { id: 'qris', label: 'QRIS' },
  { id: 'transfer', label: 'Transfer' },
];

export default function MethodSelector({ value, onChange, disabled }) {
  return (
    <div className="pay-method-row" role="group" aria-label="Metode pembayaran">
      {OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          className={'pay-method-btn' + (value === opt.id ? ' is-active' : '')}
          aria-pressed={value === opt.id}
          disabled={disabled}
          onClick={() => onChange(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
