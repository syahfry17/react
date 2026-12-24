import DepositHistoryModal from './DepositHistoryModal';
import DepositSubmitModal from './DepositSubmitModal';
import DepositWorkerPendingModal from './DepositWorkerPendingModal';
import { DepositPendingListModal, DepositPickWorkerModal } from './DepositListModals';
import DepositReviewModal from './DepositReviewModal';
import DepositManualModal from './DepositManualModal';

export default function DepositModalHost({
  client,
  modal,
  onSwitchModal,
  onClose,
  onDone,
  onToast,
  onAuthError,
  formatMoney,
  getProfileName,
  isAdmin,
  summaryList,
}) {
  if (!modal) return null;

  const instanceKey = [
    modal.type,
    modal.workerId || '',
    modal.requestId || '',
    (modal.workerInfo && modal.workerInfo.worker_id) || '',
    modal.initialTab || '',
  ].join(':');

  switch (modal.type) {
    case 'history':
      return (
        <DepositHistoryModal
          key={instanceKey}
          client={client}
          workerId={modal.workerId}
          titleLabel={modal.titleLabel}
          initialTab={modal.initialTab}
          isAdmin={isAdmin}
          formatMoney={formatMoney}
          getProfileName={getProfileName}
          onSwitchModal={onSwitchModal}
          onClose={onClose}
          onAuthError={onAuthError}
        />
      );
    case 'submit':
      return (
        <DepositSubmitModal
          key={instanceKey}
          client={client}
          workerId={modal.workerId}
          workerName={modal.workerName}
          onSwitchModal={onSwitchModal}
          onClose={onClose}
          onDone={onDone}
          onToast={onToast}
          onAuthError={onAuthError}
        />
      );
    case 'workerPending':
      return (
        <DepositWorkerPendingModal
          key={instanceKey}
          client={client}
          requestId={modal.requestId}
          formatMoney={formatMoney}
          onClose={onClose}
          onDone={onDone}
          onToast={onToast}
          onAuthError={onAuthError}
        />
      );
    case 'pendingList':
      return (
        <DepositPendingListModal
          key={instanceKey}
          client={client}
          getProfileName={getProfileName}
          formatMoney={formatMoney}
          onSwitchModal={onSwitchModal}
          onClose={onClose}
          onAuthError={onAuthError}
        />
      );
    case 'pickWorker':
      return (
        <DepositPickWorkerModal
          key={instanceKey}
          summaryList={summaryList}
          formatMoney={formatMoney}
          getProfileName={getProfileName}
          onSwitchModal={onSwitchModal}
          onClose={onClose}
        />
      );
    case 'review':
      return (
        <DepositReviewModal
          key={instanceKey}
          client={client}
          requestId={modal.requestId}
          workerName={modal.workerName}
          onClose={onClose}
          onDone={onDone}
          onToast={onToast}
          onAuthError={onAuthError}
        />
      );
    case 'manual':
      return (
        <DepositManualModal
          key={instanceKey}
          client={client}
          workerInfo={modal.workerInfo}
          onSwitchModal={onSwitchModal}
          onClose={onClose}
          onDone={onDone}
          onToast={onToast}
          onAuthError={onAuthError}
        />
      );
    default:
      return null;
  }
}
