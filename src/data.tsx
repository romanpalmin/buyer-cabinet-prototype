// Типы учебной заявки и слой загрузки данных.
// Данные приходят из order.json (учебная заявка). Источники — блок 6:
// API-ответ или статический мок (orderSource.ts), фронт переключается
// фоллбэком. processingNote из order.json сознательно не включён в Order:
// это инструкция брифа («статусы продумайте сами»), а не данные, которые
// видит покупатель.

import type { ReactNode } from 'react';
import rawOrder from '../data/order.json';
import { deriveProcessingStage } from './orderStatus';
import type { ProcessingStageId } from './orderStatus';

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

/**
 * Дискриминированный union: форма полей
 * зависит от статуса, а не «всё nullable». У MatchedItem цена и поставщик
 * гарантированы — «бесплатный товар» невыполним на уровне типов; у PendingItem
 * полей поставщика нет вовсе, а не «nullable».
 * loadOrder не приводит JSON через as, а строит эти объекты — guard и
 * типизация одним проходом.
 */
export interface MatchedItem {
  id: number;
  /** Как позиция названа в заявке покупателя */
  clientName: string;
  /** Подобранный товар поставщика */
  supplierName: string;
  supplierSku: string;
  quantity: number;
  unit: string;
  /** Копейки (целые), не рубли — избегаем дробей в деньгах */
  unitPriceKopecks: number;
  lineTotalKopecks: number;
  /** Человекочитаемый срок отгрузки; null, если неизвестен */
  shippingEta: string | null;
  status: 'matched';
}

export interface PendingItem {
  id: number;
  clientName: string;
  quantity: number;
  unit: string;
  status: 'pending';
}

export type OrderItem = MatchedItem | PendingItem;

/**
 * Явный этап обработки (блок 4). Необязательный: в учебных данных его нет —
 * тогда этап выводится из позиций (deriveProcessingStage). Демо-сценарии и
 * будущий бэкенд ставят его явно. Живёт в данных, а не в UI-состоянии:
 * статус — часть заявки, а не состояние вкладки браузера.
 *
 * Тип — из orderStatus.ts (фикс 42: один источник, не два независимых union;
 * цикла импортов нет — orderStatus не импортирует data).
 */
export type { ProcessingStageId } from './orderStatus';

export interface Order {
  number: string;
  paymentStatus: 'unpaid' | 'paid';
  processedCount: number;
  totalCount: number;
  currency: string;
  totalKopecks: number;
  /** Этап обработки; отсутствует → выводится из processedCount/totalCount */
  processingStage?: ProcessingStageId;
  payer: Payer;
  invoice: Invoice;
  items: OrderItem[];
}

/**
 * Источник данных заявки. Реализован мок (loadDemoOrder) и API-ответ
 * (fetchOrderWithFallback в orderSource.ts). Интерфейс остаётся точкой
 * расширения: новая реализация (вживую из ERP) встала бы сюда без правки
 * UI-кода.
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

/**
 * Находка 94: копейки — ЦЕЛЫЕ по определению (деньги без дробей). 2038.5
 * проходит requireFiniteNumber, а форматтер молча округляет до «20,39 ₽» —
 * цена на экране расходится с суммой строки (2038.5 × N). Хелпер с
 * Number.isInteger отсекает дробь на границе данных.
 */
function requireKopecks(value: unknown, what: string): number {
  const n = requireFiniteNumber(value, what);
  if (!Number.isInteger(n)) {
    throw new Error(`${what}: ожидались целые копейки, получено ${n}`);
  }
  return n;
}

/**
 * Неотрицательное число (в отличие от requireFiniteNumber — 0 допустим).
 * Находка 93: processedCount/totalKopecks у свежей заявки равны 0 (получена,
 * подбор не начат) — это валидное состояние, а не битые данные; старый guard
 * с «> 0» делал первый этап жизненного цикла недостижимым.
 */
function requireNonNegativeNumber(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    const shown = typeof value === 'number' ? String(value) : (JSON.stringify(value) ?? String(value));
    throw new Error(`${what}: ожидалось неотрицательное число, получено ${shown}`);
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
 * Копейки: неотрицательное И целое (находки 93+94 вместе). totalKopecks
 * у свежей заявки равен 0 (валидно, 93), но дробным быть не может (94).
 */
function requireNonNegativeKopecks(value: unknown, what: string): number {
  const n = requireNonNegativeNumber(value, what);
  if (!Number.isInteger(n)) {
    throw new Error(`${what}: ожидались целые копейки, получено ${n}`);
  }
  return n;
}

/**
 * Валидация сырых данных (guard строит Order из проверенных значений, не «as»):
 * «бесплатный товар», пустая заявка и расхождение итогов не проходят guard.
 * Вызывается ВНУТРИ дерева React (ValidateOrder в Root), а не на уровне
 * модуля: throw до монтирования React ErrorBoundary не ловит — на уровне
 * модуля страница оставалась бы пустой (находка ревьюера блока 2, итерация 2).
 *
 * Не приводит JSON через as, а СТРОИТ Order из проверенных значений:
 * дискриминированный union (MatchedItem/PendingItem) гарантирован формой,
 * с которой построен, — тип и guard одним проходом.
 */
export function loadOrder(raw: unknown): Order {
  if (!isRecord(raw)) throw new Error('Заявка: ожидается объект');
  const number = requireNonEmptyString(raw.number, 'Заявка: номер');
  if (raw.paymentStatus !== 'paid' && raw.paymentStatus !== 'unpaid') {
    throw new Error(`Заявка: неизвестный статус оплаты ${String(raw.paymentStatus)}`);
  }
  const paymentStatus: Order['paymentStatus'] = raw.paymentStatus;
  const currency = requireNonEmptyString(raw.currency, 'Заявка: валюта'); // нит 29
  // Нит 99: форматтеры (formatMoney/formatMoneyExact) жёстко печатают ₽ —
  // «USD» прошёл бы guard, а на экране выглядел бы рублями. Мультивалютность
  // прототип не заявляет: честное ограничение вместо мёртвой гибкости.
  if (currency !== 'RUB') {
    throw new Error(`Заявка: поддерживается только валюта RUB, получено ${currency}`);
  }
  // Явный этап обработки: если есть — только из известного набора (блок 4).
  // Согласованность с позициями (received⇒0, picking⇒частично, остальное⇒все)
  // проверит deriveProcessingStage ниже, после подсчёта подобранных (фикс 40).
  if (
    raw.processingStage !== undefined &&
    !['received', 'picking', 'offer', 'approval', 'ready'].includes(raw.processingStage as string)
  ) {
    throw new Error(`Заявка: неизвестный этап обработки ${String(raw.processingStage)}`);
  }
  const items = raw.items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Заявка: список позиций пуст или отсутствует');
  }
  const orderItems: OrderItem[] = [];
  const seenIds = new Set<number>();
  for (const it of items as unknown[]) {
    if (!isRecord(it)) throw new Error('Заявка: позиция не объект');
    const id = requireFiniteNumber(it.id, 'Позиция: id');
    // id — целое и уникальное: по нему строится key в списке позиций.
    // Дубликат дал бы React молча схлопнуть строки, дробный — «1.5» в key.
    if (!Number.isInteger(id)) throw new Error(`Позиция ${id}: id — не целое число`);
    if (seenIds.has(id)) throw new Error(`Позиция ${id}: повторяющийся id`);
    seenIds.add(id);
    const clientName = requireNonEmptyString(it.clientName, `Позиция ${id}: название`);
    // Нит 110а: количество — целое. Все единицы в данных прототипа — «шт.»;
    // дробные quantity (1.5 м) — метраж/вес, прототип их не заявляет.
    // Честное ограничение вместо мёртвой гибкости (как RUB в ните 99).
    const quantity = requireFiniteNumber(it.quantity, `Позиция ${id}: количество`);
    if (!Number.isInteger(quantity)) {
      throw new Error(`Позиция ${id}: количество — целое число (единицы прототипа штучные), получено ${quantity}`);
    }
    const unit = requireNonEmptyString(it.unit, `Позиция ${id}: единица измерения`);
    if (it.status === 'matched') {
      const supplierName = requireNonEmptyString(it.supplierName, `Позиция ${id}: поставщик`);
      const supplierSku = requireNonEmptyString(it.supplierSku, `Позиция ${id}: SKU`);
      const unitPriceKopecks = requireKopecks(it.unitPriceKopecks, `Позиция ${id}: цена`);
      const lineTotalKopecks = requireKopecks(it.lineTotalKopecks, `Позиция ${id}: сумма`);
      if (lineTotalKopecks !== quantity * unitPriceKopecks) {
        throw new Error(`Позиция ${id}: сумма не равна количеству × цене — данные заявки некорректны`);
      }
      // shippingEta — необязательное: пустая строка/null → null (не «undefined-дыра»).
      // Не-строка (число и т.п.) — бросает: молча превратить в «срока нет» нельзя (нит 33).
      if (it.shippingEta != null && typeof it.shippingEta !== 'string') {
        throw new Error(`Позиция ${id}: shippingEta — не строка`);
      }
      const eta = typeof it.shippingEta === 'string' && it.shippingEta ? it.shippingEta : null;
      orderItems.push({
        id,
        clientName,
        supplierName,
        supplierSku,
        quantity,
        unit,
        unitPriceKopecks,
        lineTotalKopecks,
        shippingEta: eta,
        status: 'matched',
      });
    } else if (it.status === 'pending') {
      // У pending полей поставщика нет вовсе: лишние данные — тоже рассинхрон,
      // «ожидает подбора, но с ценой» прошедший бы раньше «as Order».
      for (const field of [
        'supplierName',
        'supplierSku',
        'unitPriceKopecks',
        'lineTotalKopecks',
        'shippingEta',
      ] as const) {
        if (it[field] != null) {
          throw new Error(`Позиция ${id} ожидает подбора, но заполнено ${field} — данные заявки некорректны`);
        }
      }
      orderItems.push({ id, clientName, quantity, unit, status: 'pending' });
    } else {
      throw new Error(`Позиция ${id}: неизвестный статус ${String(it.status)}`);
    }
  }
  const totalCount = requireFiniteNumber(raw.totalCount, 'Заявка: totalCount');
  if (totalCount !== orderItems.length) {
    throw new Error('Заявка: totalCount не совпадает с числом позиций');
  }
  const processedCount = requireNonNegativeNumber(raw.processedCount, 'Заявка: processedCount');
  if (processedCount !== matchedCount(orderItems)) {
    throw new Error('Заявка: processedCount не совпадает с числом подобранных позиций');
  }
  // Согласованность явного этапа с позициями (фикс 40): этап, который врёт
  // списку позиций рядом («received» при 9 подобранных), не проходит guard.
  if (raw.processingStage !== undefined) {
    deriveProcessingStage(processedCount, totalCount, raw.processingStage as Order['processingStage']);
  }
  const totalKopecks = requireNonNegativeKopecks(raw.totalKopecks, 'Заявка: итог');
  // Нит 111: сегодня недостижима — «итог не совпадает» (ниже) отказывает
  // раньше при любом расхождении. Оставлена как защита от будущих правок
  // порядка проверок: если кросс-чек уберут, «итог 0 при подобранных»
  // не должен пройти молча.
  if (totalKopecks === 0 && processedCount > 0) {
    throw new Error('Заявка: итог 0 при наличии подобранных позиций — данные некорректны');
  }
  if (totalKopecks !== estimatedTotalKopecks(orderItems)) {
    throw new Error('Заявка: итог не совпадает с суммой оценённых позиций');
  }
  if (!isRecord(raw.payer)) throw new Error('Заявка: нет реквизитов плательщика');
  const payer = raw.payer;
  const payerName = requireNonEmptyString(payer.name, 'Реквизиты: name');
  // Реквизиты целиком (находка 24): PayerDetails показывает каждое поле —
  // undefined молча превратился бы в пустую строку «ИНН: » на экране.
  const inn = requireNonEmptyString(payer.inn, 'Реквизиты: inn');
  const kpp = requireNonEmptyString(payer.kpp, 'Реквизиты: kpp');
  const address = requireNonEmptyString(payer.address, 'Реквизиты: address');
  const email = requireNonEmptyString(payer.email, 'Реквизиты: email');
  // Нит 100: минимальная проверка формы — «X@Y.что-то». Полная валидация
  // email по RFC не нужна прототипу; цель — не показать «Иванов» в поле,
  // куда уходят уведомления о заявке.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`Реквизиты: email не похож на адрес — ${email}`);
  }
  if (typeof payer.isFictional !== 'boolean') throw new Error('Реквизиты: isFictional — не boolean');
  const payerBuilt: Payer = {
    name: payerName,
    inn,
    kpp,
    address,
    email,
    isFictional: payer.isFictional,
    ...(typeof payer.note === 'string' && payer.note ? { note: payer.note } : {}),
  };
  if (!isRecord(raw.invoice)) throw new Error('Заявка: нет данных счёта');
  const invoiceNumber = requireNonEmptyString(raw.invoice.number, 'Счёт: number');
  const invoiceFilename = requireNonEmptyString(raw.invoice.filename, 'Счёт: filename');
  const invoiceUrl = requireNonEmptyString(raw.invoice.url, 'Счёт: url');
  if (typeof raw.invoice.isTraining !== 'boolean') throw new Error('Счёт: isTraining — не boolean');
  const invoiceBuilt: Invoice = {
    number: invoiceNumber,
    filename: invoiceFilename,
    url: invoiceUrl,
    isTraining: raw.invoice.isTraining,
    ...(typeof raw.invoice.note === 'string' && raw.invoice.note ? { note: raw.invoice.note } : {}),
  };
  return {
    number,
    paymentStatus,
    processedCount,
    totalCount,
    currency,
    ...(raw.processingStage !== undefined ? { processingStage: raw.processingStage as Order['processingStage'] } : {}),
    totalKopecks,
    payer: payerBuilt,
    invoice: invoiceBuilt,
    items: orderItems,
  };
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
