// Типы учебной заявки и слой загрузки данных.
// Данные приходят из order.json (учебная заявка). Сейчас источник — статический
// импорт; к блоку с бэкендом добавится ApiOrderSource с фоллбэком на мок.
// processingNote из order.json сознательно не включён в Order: это инструкция
// брифа («статусы продумайте сами»), а не данные, которые видит покупатель.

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

/** Загруженная учебная заявка. Пока единственный источник; API появится позже. */
export const order: Order = rawOrder as Order;
