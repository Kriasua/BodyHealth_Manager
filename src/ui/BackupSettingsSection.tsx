import { useRef, useState } from 'react';
import { getLocalDateKey } from '../domain/nutrition';
import {
  type BackupPayload,
  type BackupRestoreStrategy,
  type BackupSummary,
  parseAndValidateBackup,
  serializeBackupPayload,
} from '../storage/backup';

export interface BackupSettingsSectionProps {
  onExportBackup: () => Promise<BackupPayload>;
  onRestoreBackup: (
    backup: BackupPayload,
    strategy: BackupRestoreStrategy
  ) => Promise<void>;
  now?: () => Date;
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('读取备份文件失败'));
    reader.readAsText(file);
  });
}

function formatDateRange(summary: BackupSummary): string {
  if (!summary.dateRange) {
    return '无餐食日期';
  }
  if (summary.dateRange.earliest === summary.dateRange.latest) {
    return summary.dateRange.earliest;
  }
  return `${summary.dateRange.earliest} 至 ${summary.dateRange.latest}`;
}

export function BackupSettingsSection({
  onExportBackup,
  onRestoreBackup,
  now = () => new Date(),
}: BackupSettingsSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [strategy, setStrategy] = useState<BackupRestoreStrategy>('merge');
  const [pendingImport, setPendingImport] = useState<{
    backup: BackupPayload;
    summary: BackupSummary;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleExport() {
    setIsExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const payload = await onExportBackup();
      const json = serializeBackupPayload(payload);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `calorie-calculator-backup-${getLocalDateKey(now())}.json`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      } finally {
        URL.revokeObjectURL(url);
      }
      setStatusMessage('已导出 JSON 备份（不含 API Key）');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '导出 JSON 备份失败'
      );
    } finally {
      setIsExporting(false);
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setErrorMessage(null);
    setStatusMessage(null);

    if (!file) {
      setPendingImport(null);
      return;
    }

    try {
      const text = await readFileAsText(file);
      const validation = parseAndValidateBackup(text);
      if (!validation.ok) {
        setPendingImport(null);
        setErrorMessage(validation.error);
        return;
      }
      setPendingImport({
        backup: validation.backup,
        summary: validation.summary,
      });
    } catch (err) {
      setPendingImport(null);
      setErrorMessage(
        err instanceof Error ? err.message : '读取备份文件失败'
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  async function handleConfirmRestore() {
    if (!pendingImport) return;
    setIsRestoring(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      await onRestoreBackup(pendingImport.backup, strategy);
      const modeLabel = strategy === 'overwrite' ? '覆盖' : '合并';
      setPendingImport(null);
      setStatusMessage(`已按${modeLabel}方式恢复备份数据`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '恢复备份数据失败'
      );
    } finally {
      setIsRestoring(false);
    }
  }

  function handleCancelImport() {
    setPendingImport(null);
    setErrorMessage(null);
  }

  return (
    <section className="card settings-section" aria-label="数据备份与恢复">
      <div className="settings-section-header">
        <h2 className="section-title">数据备份与恢复</h2>
        <p className="settings-hint">
          所有餐食记录、每日目标与目标快照均保存在本地浏览器中。导出备份默认不包含敏感的
          API Key。
        </p>
      </div>

      <div className="alert-warning" role="note">
        提示：卸载 iOS 主屏幕 PWA 图标会清空本地 IndexedDB
        数据，建议定期导出 JSON 备份妥善保存。
      </div>

      <div className="backup-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleExport}
          disabled={isExporting || isRestoring}
        >
          {isExporting ? '导出中...' : '导出 JSON 备份'}
        </button>

        <label className="btn btn-secondary backup-file-label">
          <span>导入 JSON 备份</span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={handleFileChange}
            disabled={isRestoring}
          />
        </label>
      </div>

      {pendingImport && (
        <div className="backup-preview">
          <div className="backup-summary">
            <h3 className="backup-summary-title">备份摘要</h3>
            <ul className="backup-summary-list">
              <li>餐食记录：{pendingImport.summary.mealCount} 条</li>
              <li>日期范围：{formatDateRange(pendingImport.summary)}</li>
              <li>目标快照：{pendingImport.summary.snapshotCount} 天</li>
            </ul>
          </div>

          <fieldset className="backup-strategy-fieldset">
            <legend className="field-label">导入方式</legend>
            <label className="backup-strategy-option">
              <input
                type="radio"
                name="backup-restore-strategy"
                value="merge"
                checked={strategy === 'merge'}
                onChange={() => setStrategy('merge')}
              />
              <span>
                <strong>按 ID 合并</strong>
                <small>
                  保留现有本地记录，仅导入本地不存在的餐食记录与目标快照
                </small>
              </span>
            </label>
            <label className="backup-strategy-option">
              <input
                type="radio"
                name="backup-restore-strategy"
                value="overwrite"
                checked={strategy === 'overwrite'}
                onChange={() => setStrategy('overwrite')}
              />
              <span>
                <strong>覆盖现有数据</strong>
                <small>
                  清空现有餐食记录与目标快照，并用备份完全替换（保留本地 API
                  Key）
                </small>
              </span>
            </label>
          </fieldset>

          <div className="backup-preview-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmRestore}
              disabled={isRestoring}
            >
              {isRestoring ? '导入中...' : '确认导入'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCancelImport}
              disabled={isRestoring}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="alert-error" role="alert">
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div className="alert-success" role="status">
          {statusMessage}
        </div>
      )}
    </section>
  );
}
