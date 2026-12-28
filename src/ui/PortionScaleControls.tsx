const QUICK_MULTIPLIERS = [0.5, 0.75, 1.5] as const;

interface PortionScaleControlsProps {
  customValue: string;
  customPlaceholder: string;
  disabled?: boolean;
  onQuickScale: (factor: number) => void;
  onCustomValueChange: (value: string) => void;
  onApplyCustom: () => void;
}

export function PortionScaleControls({
  customValue,
  customPlaceholder,
  disabled = false,
  onQuickScale,
  onCustomValueChange,
  onApplyCustom,
}: PortionScaleControlsProps) {
  return (
    <div className="portion-scale-controls">
      <div className="portion-quick-buttons">
        {QUICK_MULTIPLIERS.map((factor) => (
          <button
            key={factor}
            type="button"
            className="btn btn-secondary btn-scale"
            onClick={() => onQuickScale(factor)}
            disabled={disabled}
          >
            {factor}x
          </button>
        ))}
      </div>
      <div className="portion-custom-group">
        <input
          type="number"
          min="0.1"
          step="0.1"
          inputMode="decimal"
          aria-label="自定义倍率"
          placeholder={customPlaceholder}
          className="portion-custom-input"
          value={customValue}
          onChange={(e) => onCustomValueChange(e.target.value)}
          disabled={disabled}
        />
        <button
          type="button"
          className="btn btn-secondary btn-scale"
          onClick={onApplyCustom}
          disabled={disabled}
        >
          应用
        </button>
      </div>
    </div>
  );
}
