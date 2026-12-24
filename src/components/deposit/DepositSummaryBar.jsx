import { formatRupiah } from '../../lib/helpers';

export default function DepositSummaryBar({
  isAdmin,
  isMe,
  isAll,
  summary,
  workerInfo,
  workerId,
  labelName,
  formatMoney,
  onOpenModal,
}) {
  const money = typeof formatMoney === 'function' ? formatMoney : formatRupiah;

  const amt = isAll
    ? Number((summary && summary.total) || 0)
    : Number((workerInfo && workerInfo.unremitted_amount) || 0);
  const approvedExp = !isAll && workerInfo ? Number(workerInfo.total_approved_expenses || 0) : 0;
  const pendingCount = isAll && summary ? Number(summary.pendingCount || 0) : 0;
  const pendingReqId = !isAll && workerInfo ? workerInfo.pending_request_id : null;
  const pendingNet = !isAll && workerInfo ? workerInfo.pending_request_net : null;
  const workerCount = isAll && summary && Array.isArray(summary.list) ? summary.list.length : 0;

  let barSubText = '';
  if (approvedExp > 0) {
    barSubText = 'Sudah dikurangi belanja sah: ' + money(approvedExp);
  } else if (isAdmin && isAll && pendingCount === 0) {
    barSubText = 'Belum ada ajuan setoran dari barista.';
  } else if (isAdmin && !isAll && !pendingReqId && amt > 0) {
    barSubText = 'Menunggu barista mengajukan setoran atau catat manual.';
  }

  return (
    <div className="dep-bar">
      <div className="dep-bar-top">
        <div className="dep-bar-left">
          <div className="dep-bar-label">
            {isAll ? 'Belum Disetor (Semua Toko)' : 'Belum Disetor (Akumulasi)'}
          </div>
          <div className="dep-bar-val">{money(amt)}</div>
          {barSubText && <div className="dep-bar-sub">{barSubText}</div>}
        </div>

        <div className="dep-bar-actions">
          <button
            type="button"
            className="dep-pill-btn is-ghost"
            onClick={() =>
              onOpenModal({
                type: 'history',
                workerId: isAll ? 'all' : workerId,
                titleLabel: isAll ? 'Semua Toko' : labelName,
                initialTab: 'deposits',
              })
            }
          >
            Riwayat
          </button>

          {isAdmin && isAll && pendingCount > 0 && (
            <button
              type="button"
              className="dep-pill-btn is-amber"
              onClick={() => onOpenModal({ type: 'pendingList' })}
            >
              Tinjau ({pendingCount})
            </button>
          )}

          {isAdmin && isAll && workerCount > 0 && (
            <button
              type="button"
              className="dep-pill-btn is-solid"
              onClick={() => onOpenModal({ type: 'pickWorker' })}
            >
              Setor Manual
            </button>
          )}

          {isAdmin && !isAll && workerInfo && pendingReqId && (
            <button
              type="button"
              className="dep-pill-btn is-amber"
              onClick={() =>
                onOpenModal({
                  type: 'review',
                  requestId: pendingReqId,
                  workerName: labelName,
                })
              }
            >
              Verifikasi
            </button>
          )}

          {isAdmin && !isAll && workerInfo && !pendingReqId && (
            <button
              type="button"
              className="dep-pill-btn is-solid"
              onClick={() => onOpenModal({ type: 'manual', workerInfo })}
            >
              Setor Manual
            </button>
          )}

          {!isAdmin && isMe && pendingReqId && (
            <button
              type="button"
              className="dep-pill-btn is-amber"
              onClick={() =>
                onOpenModal({
                  type: 'workerPending',
                  requestId: pendingReqId,
                })
              }
            >
              Lihat Ajuan
            </button>
          )}

          {!isAdmin && isMe && !pendingReqId && (
            <button
              type="button"
              className="dep-pill-btn is-solid"
              disabled={amt <= 0}
              onClick={() =>
                onOpenModal({
                  type: 'submit',
                  workerId,
                  workerName: labelName,
                })
              }
            >
              Ajukan Setoran
            </button>
          )}
        </div>
      </div>

      {pendingReqId && !isAll && (
        <div className="dep-pending-banner">
          <span>
            {isAdmin
              ? 'Ada ajuan menunggu · Bersih ' + money(pendingNet || 0)
              : 'Menunggu verifikasi CEO · Bersih ' + money(pendingNet || 0)}
          </span>
        </div>
      )}

      {isAdmin && isAll && pendingCount > 0 && (
        <div className="dep-pending-banner">
          <span>{pendingCount} ajuan setoran barista menunggu verifikasi.</span>
        </div>
      )}
    </div>
  );
}
