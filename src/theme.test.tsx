// Тесты темы (блок 6а): тумблер в шапке, приоритет localStorage → системная.

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderHeader } from './components';
import { loadDemoOrder, type Order } from './data';
import { applyTheme, getInitialTheme } from './theme';

const order: Order = loadDemoOrder();

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('theme (блок 6а)', () => {
  it('тумблер: клик ставит data-theme на <html> и запоминает выбор', () => {
    render(<OrderHeader number="853933" payer={order.payer} />);
    const btn = screen.getByRole('button', { name: /тёмную тему/ });
    fireEvent.click(btn);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
    // Подпись и иконка перевернулись
    expect(screen.getByRole('button', { name: /светлую тему/ })).toBeInTheDocument();
  });

  it('повторный клик возвращает светлую тему (кнопка читает data-theme, не localStorage)', () => {
    // Фикс 68 сменил источник правды кнопки: data-theme, а не localStorage.
    // Сохранённый 'dark' при отсутствии data-theme — как после отказа
    // Storage: кнопка согласована со СТРАНИЦЕЙ (светлой), не с хранилищем.
    localStorage.setItem('theme', 'dark');
    render(<OrderHeader number="853933" payer={order.payer} />);
    const btn = screen.getByRole('button', { name: /тёмную тему/ });
    fireEvent.click(btn);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(screen.getByRole('button', { name: /светлую тему/ })).toBeInTheDocument();
  });

  it('getInitialTheme: сохранённый выбор важнее системной настройки', () => {
    localStorage.setItem('theme', 'light');
    expect(getInitialTheme()).toBe('light');
    localStorage.setItem('theme', 'dark');
    expect(getInitialTheme()).toBe('dark');
  });

  it('getInitialTheme: мусор в localStorage игнорируется, не падает', () => {
    localStorage.setItem('theme', 'purple');
    expect(['light', 'dark']).toContain(getInitialTheme());
  });

  it('фикс 68: приватный режим — после ремаунта кнопка согласована с data-theme', () => {
    // Simulated private mode: запись Storage бросает. applyTheme применит
    // data-theme, но не сохранит. Ремаунт (polling с новыми данными —
    // key=revision) раньше читал getInitialTheme → системную тему, и кнопка
    // врала странице. Теперь кнопка читает data-theme — источник правды.
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    try {
      applyTheme('dark');
      const { unmount } = render(<OrderHeader number="853933" payer={order.payer} />);
      expect(screen.getByRole('button', { name: /светлую тему/ })).toHaveAttribute('aria-pressed', 'true');
      unmount();
      // Ремаунт с другим ключом: кнопка всё ещё согласована с тёмной страницей.
      render(<OrderHeader number="853933" payer={order.payer} />);
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(screen.getByRole('button', { name: /светлую тему/ })).toBeInTheDocument();
      // И клик в этом состоянии реально меняет тему (не только подпись).
      fireEvent.click(screen.getByRole('button', { name: /светлую тему/ }));
      expect(document.documentElement.dataset.theme).toBe('light');
    } finally {
      Storage.prototype.setItem = setItem;
    }
  });

  it('нит 72: кнопка — переключатель (aria-pressed согласован с темой)', () => {
    render(<OrderHeader number="853933" payer={order.payer} />);
    const btn = screen.getByRole('button', { name: /тёмную тему/ });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(screen.getByRole('button', { name: /светлую тему/ })).toHaveAttribute('aria-pressed', 'true');
  });
});
