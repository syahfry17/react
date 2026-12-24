import { useState } from 'react';
import Modal from '../Modal';
import * as H from '../../lib/helpers';
import { safeBadgeColor, getInitials, roleLabel } from '../../lib/auth';
import {
  PALETTE,
  ACTION_LABELS,
  formatAuditEntity,
  formatAuditFieldLabel,
  formatAuditVal,
  buildAuditDiffRows,
} from '../../lib/adminUtils';

export function AccountModal({ profile, onLogout, onClose }) {
  const color = safeBadgeColor(profile.badge_color);
  return (
    <Modal title="Akun Super Admin" onClose={onClose}>
      <div className="dep-stack">
        <div className="adm-worker-head">
          <div className="adm-avatar" style={{ background: color }}>
            {getInitials(profile.full_name)}
          </div>
          <div className="adm-brand-text">
            <div className="adm-brand-name">{profile.full_name}</div>
            <div className="adm-brand-role">{roleLabel(profile.role)}</div>
          </div>
        </div>
        <div className="dep-hint">
          Akses Super Admin memiliki wewenang koreksi nota, pembatalan, verifikasi setoran, dan pengelolaan profil tim.
        </div>
        <button type="button" className="dep-btn is-danger" onClick={onLogout}>
          Keluar dari Aplikasi
        </button>
      </div>
    </Modal>
  );
}

export function ManageProfileModal({
  client,
  profile,
  currentAdminId,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const isSelf = profile.id === currentAdminId;
  const [fullName, setFullName] = useState(String(profile.full_name || ''));
  const [color, setColor] = useState(safeBadgeColor(profile.badge_color));
  const [isActive, setIsActive] = useState(isSelf ? true : Boolean(profile.is_active));
  const [reason, setReason] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const colorList = Array.isArray(PALETTE) && PALETTE.length > 0
    ? PALETTE.map((c) => (typeof c === 'string' ? c : c.hex || c.color || c.value)).filter(Boolean)
    : ['#4F46E5', '#0D9488', '#D97706', '#0284C7', '#7C3AED', '#059669'];

  async function handleSave() {
    if (busy) return;
    setErrMsg('');
    const cleanName = fullName.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      setErrMsg('Nama lengkap wajib diisi (2–80 karakter).');
      return;
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 3 || cleanReason.length > 300) {
      setErrMsg('Alasan perubahan wajib diisi (3–300 karakter).');
      return;
    }

    setBusy(true);
    try {
      const { error } = await client.rpc('admin_update_profile', {
        p_target_id: profile.id,
        p_full_name: cleanName,
        p_badge_color: safeBadgeColor(color),
        p_is_active: isSelf ? true : Boolean(isActive),
        p_reason: cleanReason,
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      onToast?.('Profil anggota berhasil diperbarui.');
      onClose();
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus saat menyimpan profil.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Kelola Profil" onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <div className="field">
          <label className="dep-label" htmlFor="admProfName">Nama Lengkap</label>
          <input
            id="admProfName"
            type="text"
            className="dep-input"
            maxLength={80}
            disabled={busy}
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        <div>
          <span className="dep-label">Warna Lencana</span>
          <div className="adm-palette">
            {colorList.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`adm-color-dot${color === hex ? ' is-active' : ''}`}
                style={{ background: hex }}
                disabled={busy}
                aria-label={`Pilih warna ${hex}`}
                onClick={() => setColor(hex)}
              />
            ))}
          </div>
        </div>

        <label className="dep-check-row" style={{ cursor: isSelf ? 'not-allowed' : 'pointer' }}>
          <span className="dep-check-left">
            <input
              type="checkbox"
              disabled={busy || isSelf}
              checked={isSelf ? true : isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>{isSelf ? 'Akun Aktif (akun sendiri tidak bisa dinonaktifkan)' : 'Akun Aktif'}</span>
          </span>
        </label>

        <div className="field">
          <label className="dep-label" htmlFor="admProfReason">Alasan Perubahan (Wajib)</label>
          <textarea
            id="admProfReason"
            className="adm-textarea"
            maxLength={300}
            disabled={busy}
            placeholder="Contoh: Update nama panggilan atau nonaktifkan akun resign"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <button type="button" className="dep-btn is-primary" disabled={busy} onClick={handleSave}>
          {busy ? 'Menyimpan...' : 'Simpan Perubahan'}
        </button>
      </div>
    </Modal>
  );
}

export function AuditDetailModal({ log, actorName, onClose }) {
  const actionLabel = (ACTION_LABELS && ACTION_LABELS[log.action]) || log.action || '-';
  const diffRows = typeof buildAuditDiffRows === 'function'
    ? buildAuditDiffRows(log.old_data, log.new_data)
    : [];

  const oldObj = log.old_data && typeof log.old_data === 'object' ? log.old_data : {};
  const newObj = log.new_data && typeof log.new_data === 'object' ? log.new_data : {};
  const fallbackKeys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)]));

  return (
    <Modal title="Rincian Log Audit" onClose={onClose}>
      <div className="dep-stack">
        <div className="adm-kv">
          <div className="adm-kv-row">
            <span className="adm-kv-key">Aksi</span>
            <span className="adm-kv-val">{actionLabel}</span>
          </div>
          <div className="adm-kv-row">
            <span className="adm-kv-key">Entitas</span>
            <span className="adm-kv-val">{formatAuditEntity(log.entity_type)}</span>
          </div>
          <div className="adm-kv-row">
            <span className="adm-kv-key">Pelaku</span>
            <span className="adm-kv-val">{actorName || '-'}</span>
          </div>
          <div className="adm-kv-row">
            <span className="adm-kv-key">Waktu</span>
            <span className="adm-kv-val">{H.formatDateTimeWib(log.created_at)}</span>
          </div>
          {log.reason && (
            <div className="adm-kv-row">
              <span className="adm-kv-key">Alasan</span>
              <span className="adm-kv-val">{log.reason}</span>
            </div>
          )}
        </div>

        <div className="dep-stack">
          <span className="dep-label">Perubahan Data</span>
          {Array.isArray(diffRows) && diffRows.length > 0 ? (
            <div className="adm-audit-diff">
              {diffRows.map((row, idx) => {
                if (typeof row === 'string') {
                  return <div key={idx} className="adm-diff-row">{row}</div>;
                }
                const label = row.label || formatAuditFieldLabel(row.key || row.field || '');
                if ('value' in row && !('oldVal' in row) && !('before' in row)) {
                  return (
                    <div key={idx} className="adm-diff-row">
                      <strong>{label}</strong>
                      <span>{String(row.value ?? '-')}</span>
                    </div>
                  );
                }
                const beforeVal = row.before ?? row.oldVal ?? row.old ?? '-';
                const afterVal = row.after ?? row.newVal ?? row.new ?? row.value ?? '-';
                return (
                  <div key={idx} className="adm-diff-row">
                    <strong>{label}</strong>
                    <span className="adm-subtext">{`Sebelum: ${String(beforeVal)}`}</span>
                    <span className="dep-text-green">{`Sesudah: ${String(afterVal)}`}</span>
                  </div>
                );
              })}
            </div>
          ) : fallbackKeys.length > 0 ? (
            <div className="adm-audit-diff">
              {fallbackKeys.map((k) => (
                <div key={k} className="adm-diff-row">
                  <strong>{formatAuditFieldLabel(k)}</strong>
                  {k in oldObj && (
                    <span className="adm-subtext">{`Sebelum: ${formatAuditVal(k, oldObj[k])}`}</span>
                  )}
                  {k in newObj && (
                    <span className="dep-text-green">{`Sesudah: ${formatAuditVal(k, newObj[k])}`}</span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="dep-hint">Tidak ada rincian perubahan tersimpan.</div>
          )}
        </div>
      </div>
    </Modal>
  );
}
