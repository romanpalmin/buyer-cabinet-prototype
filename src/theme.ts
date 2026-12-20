// Тема (блок 6а): выбор пользователя важнее системной настройки.
//
// Три слоя приоритета: localStorage → prefers-color-scheme → светлая.
// Один и тот же порядок повторён в инлайн-скрипте index.html — он ставит
// data-theme ДО первой отрисовки, чтобы не мигало светлым в тёмной теме.
// Скрипт и эта функция — два места правды о ПРИОРИТЕТЕ, но не о значении:
// значение каждый вычисляет сам, дублировать код между ними нельзя
// (инлайн-скрипт обязан работать до загрузки бандла).

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

/** Тема при старте: выбор пользователя из localStorage, иначе системная. */
export function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Private mode / запрет site data — молча идём к системной теме.
  }
  return prefersDark() ? 'dark' : 'light';
}

/** Системная настройка. matchMedia нет в старых окружениях и jsdom — guard. */
function prefersDark(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Применяет тему к документу и запоминает выбор. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Не запомнилось (private mode) — тема всё равно применена до перезагрузки.
  }
}

/** Обратное значение — для тумблера. */
export function toggleTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}
