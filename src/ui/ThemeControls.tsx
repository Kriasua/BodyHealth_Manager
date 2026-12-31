import type { ThemePreference } from '../domain/types';

const choices = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '暗色' },
] as const;

function ThemeIcon({ name }: { name: ThemePreference }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === 'system' && (
        <>
          <rect x="2" y="4" width="20" height="13" rx="2" />
          <path d="M12 17v4m-4 0h8" />
        </>
      )}
      {name === 'light' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
      )}
      {name === 'dark' && (
        <path d="M20.8 13.3A9 9 0 0 1 10.7 3.2a9 9 0 1 0 10.1 10.1Z" />
      )}
    </svg>
  );
}

interface ThemeControlProps {
  value: ThemePreference | null;
  onChange: (value: ThemePreference) => void;
}

export function ThemeToggle({ value, onChange }: ThemeControlProps) {
  const next = value === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? '切换到暗色主题' : '切换到浅色主题';
  return (
    <button
      type="button"
      className="btn theme-toggle"
      aria-label={label}
      title={label}
      disabled={!value}
      onClick={() => onChange(next)}
    >
      <ThemeIcon name={next} />
    </button>
  );
}

export function ThemeSettingsSection({ value, onChange }: ThemeControlProps) {
  return (
    <section className="card settings-section" aria-label="外观主题">
      <h2 className="section-title">外观主题</h2>
      <div className="theme-options" role="radiogroup" aria-label="外观主题">
        {choices.map((choice) => (
          <label key={choice.value}>
            <input
              className="sr-only"
              type="radio"
              name="theme"
              value={choice.value}
              checked={choice.value === value}
              disabled={!value}
              onChange={() => onChange(choice.value)}
            />
            <span className="choice-option">
              <ThemeIcon name={choice.value} />
              {choice.label}
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
