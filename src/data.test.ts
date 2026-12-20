import { describe, expect, it } from 'vitest';
import { estimatedTotalKopecks, loadDemoOrder, matchedCount, type OrderItem } from './data';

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

  it('pending-позиция не имеет цены и поставщика', () => {
    const pending = order.items.filter((it) => it.status === 'pending');
    expect(pending).toHaveLength(1);
    for (const it of pending) {
      expect(it.supplierName).toBeNull();
      expect(it.supplierSku).toBeNull();
      expect(it.unitPriceKopecks).toBeNull();
      expect(it.lineTotalKopecks).toBeNull();
      expect(it.shippingEta).toBeNull();
    }
  });

  it('учебные данные помечены как вымышленные', () => {
    // Страховка от «учебное стало настоящим»: в публичный репозиторий не должны
    // попасть реальные реквизиты. Если кто-то подменит данные — тест упадёт.
    expect(order.payer.isFictional).toBe(true);
    expect(order.invoice.isTraining).toBe(true);
  });

  it('у matched-позиций заполнены поставщик, цена и сумма', () => {
    for (const it of order.items.filter((i) => i.status === 'matched')) {
      expect(it.supplierName).toBeTruthy();
      expect(it.supplierSku).toBeTruthy();
      expect(it.unitPriceKopecks).toBeGreaterThan(0);
      expect(it.lineTotalKopecks).toBe(it.quantity * it.unitPriceKopecks!);
    }
  });

  it('estimatedTotal бросает, если у matched-позиции нет цены', () => {
    const broken: OrderItem[] = [{ ...order.items[0], unitPriceKopecks: null, lineTotalKopecks: null }];
    expect(() => estimatedTotalKopecks(broken)).toThrow(/без цены/);
  });
});
