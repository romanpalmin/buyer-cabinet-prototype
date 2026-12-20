import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { OrderSummary } from './components';
import { Root, RootTree } from './Root';
import { estimatedTotalKopecks, loadDemoOrder, loadOrder, type Order } from './data';

const order = loadDemoOrder();

/** Заявка, у которой все 10 позиций подобраны — сценарий блока 4. */
const allMatchedOrder: Order = {
  ...order,
  processedCount: order.totalCount,
  items: order.items.map((it) => ({
    ...it,
    status: 'matched' as const,
    supplierName: it.supplierName ?? 'Тройник DN160/110 45° (подобран)',
    supplierSku: it.supplierSku ?? 'DEMO-010',
    unitPriceKopecks: it.unitPriceKopecks ?? 45_500,
    lineTotalKopecks: it.lineTotalKopecks ?? (it.unitPriceKopecks ?? 45_500) * it.quantity,
  })),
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
    expect(screen.getByText(/без unitPriceKopecks/)).toBeInTheDocument();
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

describe('loadOrder: валидация при загрузке (решение (А) из decisions.md)', () => {
  it('matched без цены — бросает', () => {
    const broken = structuredClone(order) as unknown as Record<string, unknown>;
    (broken.items as Record<string, unknown>[])[0].unitPriceKopecks = null;
    expect(() => loadOrder(broken)).toThrow(/unitPriceKopecks/);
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
