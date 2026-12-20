// Типы учебной заявки и слой загрузки данных.
// Данные приходят из order.json (учебная заявка). Сейчас источник — статический
// импорт; к блоку с бэкендом добавится ApiOrderSource с фоллбэком на мок.
// processingNote из order.json сознательно не включён в Order: это инструкция
// брифа («статусы продумайте сами»), а не данные, которые видит покупатель.

import type { ReactNode } from 'react';
import rawOrder from '../data/order.json';

export type ItemStatus = 'matched' | 'pending';

export interface Payer {
  name: string;
  inn: string;
  kpp: string;
  address: string;
  email: string;
  isFictional: boolean;
  note?: string;
}

export interface Invoice {
  number: string;
  filename: string;
  url: string;
  isTraining: boolean;
  note?: string;
}

export interface OrderItem {
  id: number;
  /** Как позиция названа в заявке покупателя */
  clientName: string;
  /** Подобранный товар поставщика; null, пока подбор не выполнен */
  supplierName: string | null;
  supplierSku: string | null;
  quantity: number;
  unit: string;
  /** Копейки (целые), не рубли — избегаем дробей в деньгах */
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  /** Человекочитаемый срок отгрузки; null, если неизвестен */
  shippingEta: string | null;
  status: ItemStatus;
}

export interface Order {
  number: string;
  paymentStatus: 'unpaid' | 'paid';
  processedCount: number;
  totalCount: number;
  currency: string;
  totalKopecks: number;
  payer: Payer;
  invoice: Invoice;
  items: OrderItem[];
}

/**
 * Источник данных заявки. Сейчас реализован только мок; API-реализация
 * появится вместе с бэкендом, фронт переключится без изменения UI-кода.
 */
export interface OrderSource {
  load(): Promise<Order>;
}

/** Сумма оценённых (matched) позиций в копейках. */
export function estimatedTotalKopecks(items: OrderItem[]): number {
  let sum = 0;
  for (const it of items) {
    if (it.status !== 'matched') continue;
    // У подобранной позиции цена обязана быть: matched без цены — рассинхрон
    // данных, молча пропускать нельзя (получился бы «бесплатный товар»).
    if (it.unitPriceKopecks == null) {
      throw new Error(`Позиция ${it.id} в статусе matched, но без цены — данные заявки некорректны`);
    }
    sum += it.quantity * it.unitPriceKopecks;
  }
  return sum;
}

/** Число подобранных позиций — сверяется с processedCount заявки. */
export function matchedCount(items: OrderItem[]): number {
  return items.filter((it) => it.status === 'matched').length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function requireFiniteNumber(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    // NaN нельзя отдать JSON.stringify (даёт "null", нит 28) — показываем как есть.
    const shown = typeof value === 'number' ? String(value) : (JSON.stringify(value) ?? String(value));
    throw new Error(`${what}: ожидалось положительное число, получено ${shown}`);
  }
  return value;
}

function requireNonEmptyString(value: unknown, what: string): string {
  if (typeof value !== 'string' || !value) {
    throw new Error(`${what}: ожидалась непустая строка, получено ${JSON.stringify(value) ?? String(value)}`);
  }
  return value;
}

/**
 * Валидация сырых данных (решение (А) из docs/decisions.md):
 * «бесплатный товар», пустая заявка и расхождение итогов не проходят guard.
 * Вызывается ВНУТРИ дерева React (ValidateOrder в Root), а не на уровне
 * модуля: throw до монтирования React ErrorBoundary не ловит — на уровне
 * модуля страница оставалась бы пустой (находка ревьюера блока 2, итерация 2).
 */
export function loadOrder(raw: unknown): Order {
  if (!isRecord(raw)) throw new Error('Заявка: ожидается объект');
  if (typeof raw.number !== 'string' || !raw.number) throw new Error('Заявка: нет номера');
  if (raw.paymentStatus !== 'paid' && raw.paymentStatus !== 'unpaid') {
    throw new Error(`Заявка: неизвестный статус оплаты ${String(raw.paymentStatus)}`);
  }
  const items = raw.items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Заявка: список позиций пуст или отсутствует');
  }
  for (const it of items as unknown[]) {
    if (!isRecord(it)) throw new Error('Заявка: позиция не объект');
    const id = typeof it.id === 'number' ? it.id : '?';
    if (typeof it.clientName !== 'string' || !it.clientName) {
      throw new Error(`Позиция ${id}: нет названия`);
    }
    requireFiniteNumber(it.quantity, `Позиция ${id}: количество`);
    if (typeof it.unit !== 'string' || !it.unit) throw new Error(`Позиция ${id}: нет единицы измерения`);
    if (it.status === 'matched') {
      for (const field of ['supplierName', 'supplierSku', 'unitPriceKopecks', 'lineTotalKopecks'] as const) {
        if (it[field] == null) {
          throw new Error(`Позиция ${id} в статусе matched, но без ${field} — данные заявки некорректны`);
        }
      }
      requireFiniteNumber(it.unitPriceKopecks, `Позиция ${id}: цена`);
      requireFiniteNumber(it.lineTotalKopecks, `Позиция ${id}: сумма`);
      const qty = it.quantity as number;
      const price = it.unitPriceKopecks as number;
      if (it.lineTotalKopecks !== qty * price) {
        throw new Error(`Позиция ${id}: сумма не равна количеству × цене — данные заявки некорректны`);
      }
    } else if (it.status === 'pending') {
      for (const field of ['supplierName', 'supplierSku', 'unitPriceKopecks', 'lineTotalKopecks'] as const) {
        if (it[field] != null) {
          throw new Error(`Позиция ${id} ожидает подбора, но заполнено ${field} — данные заявки некорректны`);
        }
      }
    } else {
      throw new Error(`Позиция ${id}: неизвестный статус ${String(it.status)}`);
    }
  }
  const order = raw as unknown as Order;
  if (order.totalCount !== order.items.length) {
    throw new Error('Заявка: totalCount не совпадает с числом позиций');
  }
  if (order.processedCount !== matchedCount(order.items)) {
    throw new Error('Заявка: processedCount не совпадает с числом подобранных позиций');
  }
  requireFiniteNumber(order.totalKopecks, 'Заявка: итог');
  if (order.totalKopecks !== estimatedTotalKopecks(order.items)) {
    throw new Error('Заявка: итог не совпадает с суммой оценённых позиций');
  }
  if (!isRecord(raw.payer) || typeof raw.payer.name !== 'string' || !raw.payer.name) {
    throw new Error('Заявка: нет реквизитов плательщика');
  }
  // Реквизиты целиком (находка 24): PayerDetails показывает каждое поле —
  // undefined молча превратился бы в пустую строку «ИНН: » на экране.
  if (!isRecord(raw.invoice)) throw new Error('Заявка: нет данных счёта');
  for (const field of ['number', 'filename', 'url'] as const) {
    requireNonEmptyString(raw.invoice[field], `Счёт: ${field}`);
  }
  if (typeof raw.invoice.isTraining !== 'boolean') {
    throw new Error('Счёт: isTraining — не boolean');
  }
  for (const field of ['inn', 'kpp', 'address', 'email'] as const) {
    requireNonEmptyString(raw.payer[field], `Реквизиты: ${field}`);
  }
  if (typeof raw.payer.isFictional !== 'boolean') {
    throw new Error('Реквизиты: isFictional — не boolean');
  }
  return order;
}

/**
 * Компонент-ворота: валидирует данные ВНУТРИ дерева React. Throw отсюда
 * ловит ErrorBoundary — экран ошибки вместо пустой страницы.
 *
 * raw — ФУНКЦИЯ-поставщик, а не вычисленное значение: если передать
 * `raw={loadDemoOrder()}`, throw случится при создании элемента Root,
 * до монтирования ErrorBoundary (находка 13, проверено вживую).
 */
export function ValidateOrder({ raw, children }: { raw: () => Order; children: (order: Order) => ReactNode }) {
  return <>{children(raw())}</>;
}

/** Валидированная учебная заявка (сырьё — order.json, guard — loadOrder). */
export function loadDemoOrder(): Order {
  return loadOrder(rawOrder);
}
