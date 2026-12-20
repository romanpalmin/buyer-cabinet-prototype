// Источник данных с двумя уровнями (блок 6): API → статический мок.
//
// Фоллбэк — не «спрятать ошибку», а заявленная политика прототипа
// (decisions.md «Стек бэкенда»): бэкенд добровольное дополнение, фронт
// обязан работать и без него (открытая статика без процесса). Откуда
// пришли данные — видно пользователю (source в футере).

import { loadDemoOrder, loadOrder, type Order } from './data';

export type OrderSourceKind = 'api' | 'mock';

export interface LoadedOrder {
  /**
   * Сырьё для ValidateOrder — ФУНКЦИЯ, вызовется ВНУТРИ дерева (фикс 56).
   * Вызывать loadDemoOrder() в catch до монтирования boundary нельзя:
   * бросок guard'а оставил бы вечный «Загружаем заявку…» (класс находки 13,
   * только асинхронный — воспроизведено ревьюером).
   */
  raw: () => Order;
  source: OrderSourceKind;
  /** Момент получения данных (для «обновлено в HH:MM»). */
  fetchedAt: Date;
  /**
   * Стабильная ревизия данных (фикс 57): key дерева меняется только когда
   * меняются ДАННЫЕ, а не каждый ответ API — иначе polling каждые 20 сек
   * сбрасывал бы выбранный сценарий, открытый <details> и фокус.
   */
  revision: string;
}

/** API-эндпоинт. На статическом хостинге его нет → fetch упадёт → фоллбэк. */
const API_URL = './api/order';

/**
 * Пытается взять заявку с API; при любой неудаче (нет процесса, 5xx,
 * тело без поля order) — статический импорт. Сам guard здесь не ЗОВЁТСЯ:
 * raw — функция, и loadOrder (для API) / loadDemoOrder (для мока) сработает
 * при обращении к raw внутри дерева (ValidateOrder), где throw ловит
 * ErrorBoundary. Таймаут 3 секунды: мёртвый API не должен держать пустой экран.
 */
export async function fetchOrderWithFallback(opts?: { mock?: () => Order }): Promise<LoadedOrder> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(API_URL, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`API ${res.status}`);
    const body: unknown = await res.json();
    if (!isOrderBody(body)) throw new Error('Ответ API без поля order');
    return {
      // Фикс 63: guard ВЫЗЫВАЕТСЯ при обращении к raw — внутри дерева, где
      // throw ловит boundary (фикс 56). Без loadOrder данные с API шли бы
      // на экран не проверенными вовсе: несогласованные счётчики, сырые
      // TypeError вместо сообщений guard'а.
      raw: () => loadOrder(body.order),
      source: readSource(body),
      fetchedAt: new Date(),
      // JSON.stringify детерминирован: одинаковые данные → одинаковая строка.
      revision: JSON.stringify(body.order),
    };
  } catch {
    // raw — сама функция, НЕ её вызов (фикс 56): бросок guard'а на битой
    // статике случится внутри ValidateOrder и покажет экран ошибки.
    return { raw: opts?.mock ?? loadDemoOrder, source: 'mock', fetchedAt: new Date(), revision: 'mock' };
  }
}

function isOrderBody(body: unknown): body is { order: Order; source?: unknown } {
  return typeof body === 'object' && body !== null && 'order' in body;
}

/** Поле source из тела (61): не декоративное — фронт показывает его в футере. */
function readSource(body: { source?: unknown }): OrderSourceKind {
  return body.source === 'api' || body.source === 'mock' ? body.source : 'api';
}
