import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { OrderSummary } from './components';
import { Root, RootTree } from './Root';
import { estimatedTotalKopecks, loadDemoOrder, loadOrder, type Order, type OrderItem } from './data';
import { formatMoney } from './format';

const order = loadDemoOrder();

/** Заявка, у которой все 10 позиций подобраны — сценарий блока 4. */
const allMatchedOrder: Order = {
  ...order,
  processedCount: order.totalCount,
  items: order.items.map((it): OrderItem => {
    if (it.status === 'pending') {
      // Pending «подобрали»: union требует полную форму MatchedItem —
      // цена и поставщик появляются одновременно со статусом.
      return {
        id: it.id,
        clientName: it.clientName,
        supplierName: 'Тройник DN160/110 45° (подобран)',
        supplierSku: 'DEMO-010',
        quantity: it.quantity,
        unit: it.unit,
        unitPriceKopecks: 45_500,
        lineTotalKopecks: it.quantity * 45_500,
        shippingEta: '2-3 рабочих дня после оплаты',
        status: 'matched',
      };
    }
    return it;
  }),
};

describe('App (блок 2: каркас страницы)', () => {
  it('показывает номер заявки и плательщика', () => {
    render(<App order={order} />);
    expect(screen.getByText(/Заявка № 853933/)).toBeInTheDocument();
    // Имя плательщика видно и в шапке, и в реквизитах — проверяем все вхождения.
    expect(screen.getAllByText(/ООО Учебный покупатель/).length).toBeGreaterThanOrEqual(1);
  });

  it('итог показан в рублях и равен сумме из данных (131 786 ₽)', () => {
    render(<App order={order} />);
    expect(screen.getByText(/131[\s\u00a0]786/)).toBeInTheDocument();
  });

  it('итог помечен как предварительный с прогрессом подбора', () => {
    render(<App order={order} />);
    expect(screen.getByText(/Предварительно: подобрано 9 из 10/)).toBeInTheDocument();
  });

  it('реквизиты: ИНН, КПП, адрес, e-mail на месте', () => {
    render(<App order={order} />);
    expect(screen.getByText('ИНН')).toBeInTheDocument();
    expect(screen.getByText('0000000000')).toBeInTheDocument();
    expect(screen.getByText('buyer@example.com')).toBeInTheDocument();
  });

  it('есть бейдж «учебные данные»', () => {
    render(<App order={order} />);
    expect(screen.getByText('учебные данные')).toBeInTheDocument();
  });

  it('оплата показана и отличена от обработки: «не оплачено»', () => {
    render(<App order={order} />);
    expect(screen.getByText(/Оплата: не оплачено/)).toBeInTheDocument();
  });

  it('ошибка валидации данных ловится ErrorBoundary, а не белый экран', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Bomb(): never {
      throw new Error('Позиция 1 в статусе matched, но без цены — данные заявки некорректны');
    }
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/Данные заявки не отображаются/)).toBeInTheDocument();
    expect(screen.getByText(/без цены/)).toBeInTheDocument();
    spy.mockRestore();
  });

  it('прод-дерево Root: валидные данные → страница без экрана ошибки', () => {
    render(<Root />);
    expect(screen.getByText(/Заявка № 853933/)).toBeInTheDocument();
    expect(screen.queryByText(/Данные заявки не отображаются/)).not.toBeInTheDocument();
  });

  it('прод-дерево Root на повреждённых данных показывает экран ошибки (интеграция)', () => {
    // Воспроизводим производственный сценарий находки 13: данные ломаются,
    // ValidateOrder бросает ВНУТРИ дерева (raw — функция-поставщик, как в Root).
    // Рендерим НАСТОЯЩЕЕ прод-дерево RootTree (находка 22), а не копию —
    // иначе удаление ValidateOrder из Root.tsx не роняет тест.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken: unknown = {
      ...order,
      items: [{ ...order.items[0], unitPriceKopecks: null }, ...order.items.slice(1)],
    };
    render(<RootTree raw={() => loadOrder(broken)} />);
    expect(screen.getByText(/Данные заявки не отображаются/)).toBeInTheDocument();
    expect(screen.getByText(/цена: ожидалось положительное число/)).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('OrderSummary: формулировка итога в двух состояниях', () => {
  it('при 9 из 10 — «предварительно, итог может измениться»', () => {
    render(<OrderSummary order={order} />);
    expect(screen.getByText(/Предварительно: подобрано 9 из 10/)).toBeInTheDocument();
    expect(screen.getByText(/итог может измениться/)).toBeInTheDocument();
  });

  it('при 10 из 10 — «все позиции подобраны», без «может измениться»', () => {
    render(<OrderSummary order={allMatchedOrder} />);
    expect(screen.getByText(/Все 10 позиций подобраны/)).toBeInTheDocument();
    expect(screen.queryByText(/может измениться/)).not.toBeInTheDocument();
    // Сумма считается из позиций: после «подбора» 10-й она выросла на её цену.
    expect(screen.getByText(/133[\s\u00a0]606/)).toBeInTheDocument();
  });
});

describe('OrderItems: позиции заявки (блок 3)', () => {
  it('показывает все 10 позиций', () => {
    render(<App order={order} />);
    expect(screen.getByRole('list', { name: 'Список позиций' }).children).toHaveLength(10);
  });

  it('matched-строка: клиент → поставщик, SKU, количество, цена, сумма строки', () => {
    render(<App order={order} />);
    // Позиция 1 из order.json: 8 шт. × 2038 ₽ = 16 304 ₽ (неразрывный пробел).
    expect(screen.getByText('Труба НПВХ для наружной канализации SN4 Ду110, 3 м')).toBeInTheDocument();
    expect(screen.getByText(/Труба ПВХ Sinikon DN110×3,2 SN4, 3000 мм/)).toBeInTheDocument();
    expect(screen.getByText('арт. DEMO-001')).toBeInTheDocument();
    expect(screen.getByText('16 304 ₽')).toBeInTheDocument();
  });

  it('сумма строки считается quantity × unitPriceKopecks, не читается из JSON', () => {
    // Мутационная проверка: lineTotalKopecks JSON отличается от произведения —
    // страница обязана показать ПРОИЗВЕДЕНИЕ (одно место правды), не JSON.
    // (Такие данные не проходят guard при загрузке, поэтому рендерим напрямую
    // через App с вручную собранной заявкой — эта проверка именно UI.)
    const item = order.items[0];
    if (item.status !== 'matched') throw new Error('позиция 1 — matched');
    const spoiled: Order = {
      ...order,
      items: [{ ...item, lineTotalKopecks: 999 }, ...order.items.slice(1)],
    };
    render(<App order={spoiled} />);
    const items = screen.getByRole('list', { name: 'Список позиций' });
    const totals = Array.from(items.querySelectorAll('.item__total')).map((el) => el.textContent);
    expect(totals).toContain('16\u00a0304\u00a0₽'); // произведение, не 999 коп.
    // Отрицательная проверка по реальному formatMoney(999) = «9,99 ₽» (NBSP перед ₽) —
    // иначе not.toContain над строкой, которой в DOM никогда не бывает, мёртвый (находка 30).
    expect(totals).not.toContain(formatMoney(999));
    expect(totals).toHaveLength(9); // только у matched есть сумма
  });

  it('pending-позиция № 10: отдельный вид, «не входит в итог», без цены', () => {
    render(<App order={order} />);
    expect(screen.getByText('Тройник DN160/110 45°')).toBeInTheDocument();
    expect(screen.getByText(/поставщик ещё не подобран, позиция не входит в итог/)).toBeInTheDocument();
    expect(screen.getByText('ожидает подбора')).toBeInTheDocument();
    // У pending нет суммы строки и цены — элементов .item__total/.item--matched ровно 9.
    expect(document.querySelectorAll('.item--matched')).toHaveLength(9);
    expect(document.querySelectorAll('.item--pending')).toHaveLength(1);
  });

  it('ETA показан у matched и отсутствует у pending', () => {
    render(<App order={order} />);
    expect(screen.getAllByText(/Срок: 2-3 рабочих дня/).length).toBe(7);
    expect(screen.getAllByText(/Срок: 5-7 рабочих дней/).length).toBe(2);
    expect(screen.queryByText(/Срок:.*Тройник DN160/)).not.toBeInTheDocument();
  });

  it('сценарий 10/10: все строки matched, pending-вида нет', () => {
    render(<App order={allMatchedOrder} />);
    expect(document.querySelectorAll('.item--matched')).toHaveLength(10);
    expect(document.querySelectorAll('.item--pending')).toHaveLength(0);
    expect(screen.queryByText(/ожидает подбора/)).not.toBeInTheDocument();
  });
});

describe('loadOrder: валидация при загрузке (решение (А) из decisions.md)', () => {
  it('matched без цены — бросает', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.items as Record<string, unknown>[])[0].unitPriceKopecks = null;
    expect(() => loadOrder(broken)).toThrow(/цена: ожидалось положительное число/);
  });

  it('pending с заполненной ценой — бросает', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    const pending = (broken.items as Record<string, unknown>[]).find((i) => i.status === 'pending')!;
    pending.unitPriceKopecks = 100;
    expect(() => loadOrder(broken)).toThrow(/ожидает подбора/);
  });

  it('lineTotal ≠ quantity × price — бросает', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.items as Record<string, unknown>[])[0].lineTotalKopecks = 999;
    expect(() => loadOrder(broken)).toThrow(/сумма не равна/);
  });

  it('processedCount ≠ числу matched — бросает', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    broken.processedCount = 5;
    expect(() => loadOrder(broken)).toThrow(/processedCount/);
  });

  it('totalKopecks ≠ сумме позиций — бросает', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    broken.totalKopecks = 1_000_000;
    expect(() => loadOrder(broken)).toThrow(/итог не совпадает/);
  });

  it('пустой список позиций — бросает (находка 14)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    broken.items = [];
    expect(() => loadOrder(broken)).toThrow(/пуст или отсутствует/);
  });

  it('totalCount ≠ items.length — бросает (находка 14)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    broken.totalCount = 99;
    expect(() => loadOrder(broken)).toThrow(/totalCount/);
  });

  it('quantity строкой — бросает (находка 15)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.items as Record<string, unknown>[])[0].quantity = '8';
    expect(() => loadOrder(broken)).toThrow(/количество/);
  });

  it('quantity ≤ 0 — бросает (находка 15)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.items as Record<string, unknown>[])[0].quantity = 0;
    expect(() => loadOrder(broken)).toThrow(/количество/);
  });

  it('неизвестный paymentStatus — бросает (нит 19)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    broken.paymentStatus = 'garbage';
    expect(() => loadOrder(broken)).toThrow(/статус оплаты/);
  });

  it('дубликат id позиций — бросает (находка 31)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    const items = broken.items as Record<string, unknown>[];
    items[1].id = items[0].id;
    expect(() => loadOrder(broken)).toThrow(/повторяющийся id/);
  });

  it('дробный id — бросает (находка 32)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.items as Record<string, unknown>[])[0].id = 1.5;
    expect(() => loadOrder(broken)).toThrow(/не целое число/);
  });

  it('shippingEta числом у matched — бросает (нит 33)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.items as Record<string, unknown>[])[0].shippingEta = 12345;
    expect(() => loadOrder(broken)).toThrow(/shippingEta/);
  });

  it('invoice без url — бросает (находка 23)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    delete (broken.invoice as Record<string, unknown>).url;
    expect(() => loadOrder(broken)).toThrow(/Счёт: url/);
  });

  it('invoice отсутствует целиком — бросает (находка 23)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    delete broken.invoice;
    expect(() => loadOrder(broken)).toThrow(/нет данных счёта/);
  });

  it('payer без ИНН — бросает (находка 24)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    delete (broken.payer as Record<string, unknown>).inn;
    expect(() => loadOrder(broken)).toThrow(/Реквизиты: inn/);
  });

  it('payer.email = undefined — бросает (находка 24)', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.payer as Record<string, unknown>).email = undefined;
    expect(() => loadOrder(broken)).toThrow(/Реквизиты: email/);
  });

  it('валидные данные проходят и дают исходную заявку', () => {
    expect(loadOrder(structuredClone(order))).toEqual(order);
  });

  it('итог на странице считается из позиций: estimatedTotal совпадает с totalKopecks', () => {
    // Кросс-чек: если кто-то правит JSON-итог мимо позиций, тест падает.
    expect(estimatedTotalKopecks(order.items)).toBe(order.totalKopecks);
  });
});
