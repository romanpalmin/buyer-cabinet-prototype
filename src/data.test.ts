import { describe, expect, it } from 'vitest';
import {
  estimatedTotalKopecks,
  loadDemoOrder,
  loadOrder,
  matchedCount,
  type MatchedItem,
  type OrderItem,
} from './data';

const order = loadDemoOrder();

// Контрольные числа из брифа задания: итог по оценённым позициям 131 786 ₽,
// 9 из 10 позиций подобраны. Тест падает, если данные изменятся или сломается
// разбор JSON.
describe('учебная заявка', () => {
  it('сумма matched-позиций равна 131 786 ₽ из брифа', () => {
    expect(estimatedTotalKopecks(order.items)).toBe(13_178_600);
  });

  it('подобрано 9 из 10 позиций', () => {
    expect(order.items).toHaveLength(10);
    expect(matchedCount(order.items)).toBe(9);
    expect(order.processedCount).toBe(9);
    expect(order.totalCount).toBe(10);
  });

  it('итог заявки совпадает с суммой matched-позиций', () => {
    expect(order.totalKopecks).toBe(estimatedTotalKopecks(order.items));
  });

  it('pending-позиция — PendingItem без полей поставщика (union, блок 3)', () => {
    const pending = order.items.filter((it) => it.status === 'pending');
    expect(pending).toHaveLength(1);
    for (const it of pending) {
      // Сужение по дискриминанту: у PendingItem этих полей нет вовсе (union),
      // а не «nullable». Ключ `'supplierName' in it` — false, поле отсутствует.
      if (it.status !== 'pending') throw new Error('сужение не сработало');
      expect('supplierName' in it).toBe(false);
      expect('supplierSku' in it).toBe(false);
      expect('unitPriceKopecks' in it).toBe(false);
      expect('lineTotalKopecks' in it).toBe(false);
      expect('shippingEta' in it).toBe(false);
    }
  });

  it('учебные данные помечены как вымышленные', () => {
    // Страховка от «учебное стало настоящим»: в публичный репозиторий не должны
    // попасть реальные реквизиты. Если кто-то подменит данные — тест упадёт.
    expect(order.payer.isFictional).toBe(true);
    expect(order.invoice.isTraining).toBe(true);
  });

  it('у matched-позиций заполнены поставщик, цена и сумма', () => {
    for (const it of order.items.filter((i): i is MatchedItem => i.status === 'matched')) {
      expect(it.supplierName).toBeTruthy();
      expect(it.supplierSku).toBeTruthy();
      expect(it.unitPriceKopecks).toBeGreaterThan(0);
      expect(it.lineTotalKopecks).toBe(it.quantity * it.unitPriceKopecks);
    }
  });

  it('estimatedTotal бросает, если у matched-позиции нет цены', () => {
    const matched = order.items[0] as MatchedItem;
    const broken: OrderItem[] = [{ ...matched, unitPriceKopecks: undefined as unknown as number }];
    expect(() => estimatedTotalKopecks(broken)).toThrow(/без цены/);
  });

  it('валюта валидируется: пустая — бросает (нит 29)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    broken.currency = '';
    expect(() => loadOrder(broken)).toThrow(/валюта/);
  });
});
