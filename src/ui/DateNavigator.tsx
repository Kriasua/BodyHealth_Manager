import { shiftDateKey } from '../domain/nutrition';

interface DateNavigatorProps {
  dateKey: string;
  todayKey: string;
  onChangeDate: (nextDateKey: string) => void;
}

export function DateNavigator({
  dateKey,
  todayKey,
  onChangeDate,
}: DateNavigatorProps) {
  const isToday = dateKey === todayKey;

  return (
    <nav className="date-navigator card" aria-label="日期切换">
      <button
        type="button"
        className="btn btn-secondary date-nav-btn"
        aria-label="前一天"
        onClick={() => onChangeDate(shiftDateKey(dateKey, -1))}
      >
        ‹
      </button>

      <div className="date-nav-center">
        <span className="date-nav-text">{dateKey}</span>
        <div className="date-nav-controls">
          <input
            type="date"
            className="date-nav-input"
            aria-label="选择日期"
            value={dateKey}
            onChange={(event) => {
              if (event.target.value) {
                onChangeDate(event.target.value);
              }
            }}
          />
          {!isToday && (
            <button
              type="button"
              className="btn btn-ghost date-nav-today"
              onClick={() => onChangeDate(todayKey)}
            >
              回到今天
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        className="btn btn-secondary date-nav-btn"
        aria-label="后一天"
        onClick={() => onChangeDate(shiftDateKey(dateKey, 1))}
      >
        ›
      </button>
    </nav>
  );
}
