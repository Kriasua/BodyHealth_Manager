interface DraftRecalcPanelProps {
  instruction: string;
  isRecalculating: boolean;
  isSubmitting: boolean;
  status: string | null;
  error: string | null;
  onInstructionChange: (value: string) => void;
  onRecalculate: () => void;
  onCancel: () => void;
}

export function DraftRecalcPanel({
  instruction,
  isRecalculating,
  isSubmitting,
  status,
  error,
  onInstructionChange,
  onRecalculate,
  onCancel,
}: DraftRecalcPanelProps) {
  return (
    <section className="draft-recalc-section" aria-label="AI 纠偏重算">
      <label className="input-field">
        <span>AI 纠偏说明</span>
        <textarea
          className="ai-note-textarea draft-recalc-textarea"
          rows={2}
          value={instruction}
          onChange={(e) => onInstructionChange(e.target.value)}
          placeholder="例如：把鸡腿换成去皮鸡胸肉、汤没喝"
          disabled={isRecalculating || isSubmitting}
        />
      </label>

      {isRecalculating && (
        <div className="ai-loading-box" role="status">
          <span>正在让 AI 重新估算...</span>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={onCancel}
          >
            取消
          </button>
        </div>
      )}

      {!isRecalculating && status && (
        <div className="ai-status-box" role="status">
          {status}
        </div>
      )}

      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}

      <button
        type="button"
        className="btn btn-secondary"
        onClick={onRecalculate}
        disabled={isRecalculating || isSubmitting}
      >
        {isRecalculating ? '重算中...' : 'AI 重算'}
      </button>
    </section>
  );
}
