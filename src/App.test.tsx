import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { OrderSummary } from './components';
import { Root, RootTree } from './Root';
import { estimatedTotalKopecks, loadDemoOrder, loadOrder, type Order, type OrderItem } from './data';
import { formatMoney, formatMoneyExact } from './format';
import { deriveProcessingStage } from './orderStatus';
import { SCENARIOS } from './scenarios';
import { broken } from './testHelpers';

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
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByText(/Заявка № 853933/)).toBeInTheDocument();
    // Имя плательщика видно и в шапке, и в реквизитах — проверяем все вхождения.
    expect(screen.getAllByText(/ООО Учебный покупатель/).length).toBeGreaterThanOrEqual(1);
  });

  it('итог показан в рублях и равен сумме из данных (131 786 ₽)', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    // Сумма видна дважды: в сводке (formatMoney) и в счёте (formatMoneyExact,
    // блок 5) — проверяем обе.
    expect(screen.getAllByText(/131[\s\u00a0]786/).length).toBe(2);
  });

  it('итог помечен как предварительный с прогрессом подбора', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByText(/Предварительно: подобрано 9 из 10/)).toBeInTheDocument();
  });

  it('реквизиты: ИНН, КПП, адрес, e-mail на месте', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByText('ИНН')).toBeInTheDocument();
    expect(screen.getByText('0000000000')).toBeInTheDocument();
    expect(screen.getByText('buyer@example.com')).toBeInTheDocument();
  });

  it('есть бейдж «учебные данные»', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByText('учебные данные')).toBeInTheDocument();
  });

  it('оплата показана и отличена от обработки: «не оплачено»', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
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

  it('прод-дерево Root: валидные данные → страница без экрана ошибки (после загрузки)', async () => {
    // Root теперь асинхронный (блок 6): сперва экран загрузки, потом страница.
    // findElement ждёт, пока fetchOrderWithFallback отдаст мок-фоллбэк.
    render(<Root />);
    expect(await screen.findByText(/Заявка № 853933/)).toBeInTheDocument();
    expect(screen.queryByText(/Данные заявки не отображаются/)).not.toBeInTheDocument();
    // Фоллбэк честно помечен в футере.
    expect(screen.getByText(/встроенный учебный мок/)).toBeInTheDocument();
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
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByRole('list', { name: 'Список позиций' }).children).toHaveLength(10);
  });

  it('matched-строка: клиент → поставщик, SKU, количество, цена, сумма строки', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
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
    render(<App order={spoiled} source="mock" fetchedAt={new Date()} />);
    const items = screen.getByRole('list', { name: 'Список позиций' });
    const totals = Array.from(items.querySelectorAll('.item__total')).map((el) => el.textContent);
    expect(totals).toContain('16\u00a0304\u00a0₽'); // произведение, не 999 коп.
    // Отрицательная проверка по реальному formatMoney(999) = «9,99 ₽» (NBSP перед ₽) —
    // иначе not.toContain над строкой, которой в DOM никогда не бывает, мёртвый (находка 30).
    expect(totals).not.toContain(formatMoney(999));
    expect(totals).toHaveLength(9); // только у matched есть сумма
  });

  it('pending-позиция № 10: отдельный вид, «не входит в итог», без цены', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByText('Тройник DN160/110 45°')).toBeInTheDocument();
    expect(screen.getByText(/поставщик ещё не подобран, позиция не входит в итог/)).toBeInTheDocument();
    expect(screen.getByText('ожидает подбора')).toBeInTheDocument();
    // У pending нет суммы строки и цены — элементов .item__total/.item--matched ровно 9.
    expect(document.querySelectorAll('.item--matched')).toHaveLength(9);
    expect(document.querySelectorAll('.item--pending')).toHaveLength(1);
  });

  it('ETA показан у matched и отсутствует у pending', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getAllByText(/Срок: 2-3 рабочих дня/).length).toBe(7);
    expect(screen.getAllByText(/Срок: 5-7 рабочих дней/).length).toBe(2);
    expect(screen.queryByText(/Срок:.*Тройник DN160/)).not.toBeInTheDocument();
  });

  it('сценарий 10/10: все строки matched, pending-вида нет', () => {
    render(<App order={allMatchedOrder} source="mock" fetchedAt={new Date()} />);
    expect(document.querySelectorAll('.item--matched')).toHaveLength(10);
    expect(document.querySelectorAll('.item--pending')).toHaveLength(0);
    expect(screen.queryByText(/ожидает подбора/)).not.toBeInTheDocument();
  });
});

describe('loadOrder: валидация при загрузке (guard строит Order, не «as»)', () => {
  it('matched без цены — бросает', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.items as Record<string, unknown>[])[0].unitPriceKopecks = null;
        }),
      ),
    ).toThrow(/цена: ожидалось положительное число/);
  });

  it('pending с заполненной ценой — бросает', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (
            (o.items as Record<string, unknown>[]).find((i) => i.status === 'pending')! as Record<string, unknown>
          ).unitPriceKopecks = 100;
        }),
      ),
    ).toThrow(/ожидает подбора/);
  });

  it('lineTotal ≠ quantity × price — бросает', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.items as Record<string, unknown>[])[0].lineTotalKopecks = 999;
        }),
      ),
    ).toThrow(/сумма не равна/);
  });

  it('processedCount ≠ числу matched — бросает', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          o.processedCount = 5;
        }),
      ),
    ).toThrow(/processedCount/);
  });

  it('totalKopecks ≠ сумме позиций — бросает', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          o.totalKopecks = 1_000_000;
        }),
      ),
    ).toThrow(/итог не совпадает/);
  });

  it('пустой список позиций — бросает (находка 14)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          o.items = [];
        }),
      ),
    ).toThrow(/пуст или отсутствует/);
  });

  it('totalCount ≠ items.length — бросает (находка 14)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          o.totalCount = 99;
        }),
      ),
    ).toThrow(/totalCount/);
  });

  it('quantity строкой — бросает (находка 15)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.items as Record<string, unknown>[])[0].quantity = '8';
        }),
      ),
    ).toThrow(/количество/);
  });

  it('quantity ≤ 0 — бросает (находка 15)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.items as Record<string, unknown>[])[0].quantity = 0;
        }),
      ),
    ).toThrow(/количество/);
  });

  it('неизвестный paymentStatus — бросает (нит 19)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          o.paymentStatus = 'garbage';
        }),
      ),
    ).toThrow(/статус оплаты/);
  });

  it('дубликат id позиций — бросает (находка 31)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          const items = o.items as Record<string, unknown>[];
          items[1].id = items[0].id;
        }),
      ),
    ).toThrow(/повторяющийся id/);
  });

  it('дробный id — бросает (находка 32)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.items as Record<string, unknown>[])[0].id = 1.5;
        }),
      ),
    ).toThrow(/не целое число/);
  });

  it('shippingEta числом у matched — бросает (нит 33)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.items as Record<string, unknown>[])[0].shippingEta = 12345;
        }),
      ),
    ).toThrow(/shippingEta/);
  });

  it('invoice без url — бросает (находка 23)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          delete (o.invoice as Record<string, unknown>).url;
        }),
      ),
    ).toThrow(/Счёт: url/);
  });

  it('invoice отсутствует целиком — бросает (находка 23)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          delete o.invoice;
        }),
      ),
    ).toThrow(/нет данных счёта/);
  });

  it('payer без ИНН — бросает (находка 24)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          delete (o.payer as Record<string, unknown>).inn;
        }),
      ),
    ).toThrow(/Реквизиты: inn/);
  });

  it('payer.email = undefined — бросает (находка 24)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.payer as Record<string, unknown>).email = undefined;
        }),
      ),
    ).toThrow(/Реквизиты: email/);
  });

  it('валидные данные проходят и дают исходную заявку', () => {
    expect(loadOrder(structuredClone(order))).toEqual(order);
  });

  it('итог на странице считается из позиций: estimatedTotal совпадает с totalKopecks', () => {
    // Кросс-чек: если кто-то правит JSON-итог мимо позиций, тест падает.
    expect(estimatedTotalKopecks(order.items)).toBe(order.totalKopecks);
  });
});

describe('Блок 4: статусы', () => {
  it('таймлайн показывает все 5 этапов обработки', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    const timeline = screen.getByRole('list', { name: 'Этапы обработки заявки' });
    expect(timeline.children).toHaveLength(5);
    // Названия из PROCESSING_STAGES видны. После находки 93 «Заявка получена»
    // есть и в кнопке сценария — проверяем таймлайн по его scope, не getByText.
    expect(timeline.textContent).toContain('Заявка получена');
    expect(timeline.textContent).toContain('Подбор товаров');
    expect(timeline.textContent).toContain('Готов к оплате');
  });

  it('при 9 из 10 текущий этап — «Подбор товаров», этап «сейчас» на нём', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    const steps = screen.getByRole('list', { name: 'Этапы обработки заявки' }).children;
    const current = Array.from(steps).find((li) => li.className.includes('--current'));
    expect(current).not.toBeUndefined();
    expect(current!.textContent).toContain('Подбор товаров');
    expect(screen.getByText('сейчас')).toBeInTheDocument();
  });

  it('обработка и оплата различены: «Оплата: не оплачено» вне таймлайна', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    // Оплата — отдельная строка сводки, не этап таймлайна.
    expect(screen.getByText(/Оплата: не оплачено/)).toBeInTheDocument();
    const timeline = screen.getByRole('list', { name: 'Этапы обработки заявки' });
    expect(timeline.textContent).not.toContain('Оплата');
    // Ни один этап не называется про оплату.
    expect(timeline.textContent).not.toContain('оплачено');
  });

  it('сценарий «Оплачено»: оплата «оплачено», ready завершён без «сейчас» (фикс 39)', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    // Открыть details, нажать кнопку сценария.
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Оплачено' }));
    expect(screen.getByText(/Оплата: оплачено/)).toBeInTheDocument();
    // Противоречия «оплачено → можно скачать и оплатить» нет (фикс 39):
    // описание ready переопределено, «сейчас» на нём не стоит.
    const steps = screen.getByRole('list', { name: 'Этапы обработки заявки' }).children;
    const ready = Array.from(steps).find((li) => li.textContent?.includes('Готов к оплате'));
    expect(ready!.textContent).toContain('Счёт оплачен — заявка закрыта');
    expect(ready!.textContent).not.toContain('можно скачать и оплатить');
    expect(ready!.className).toContain('--done');
    expect(ready!.textContent).not.toContain('сейчас');
    expect(screen.queryByText('сейчас')).toBeNull(); // все этапы завершены
  });

  it('сценарий «Согласование»: этап из явного processingStage, не из позиций', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Согласование' }));
    const steps = screen.getByRole('list', { name: 'Этапы обработки заявки' }).children;
    const current = Array.from(steps).find((li) => li.className.includes('--current'));
    expect(current!.textContent).toContain('Согласование');
    // Бейдж демо-режима виден при не-текущем сценарии.
    expect(screen.getByText('демо-режим')).toBeInTheDocument();
  });

  it('сценарий «Всё подобрано»: 10/10, pending-вида нет, итог вырос', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Всё подобрано' }));
    expect(screen.getByText(/Все 10 позиций подобраны/)).toBeInTheDocument();
    // Сумма выросла только в сводке: карточка счёта всегда по исходной
    // заявке (фикс 49 — PDF статический), 133 606 в счёте не появляется.
    expect(screen.getAllByText(/133[\s\u00a0]606/).length).toBe(1);
    expect(document.querySelectorAll('.item--pending')).toHaveLength(0);
  });

  it('сценарии проходят guard: каждая сборка валидна и согласована (фикс 40)', () => {
    for (const s of SCENARIOS) {
      const built = structuredClone(s.build(order));
      // Валидна (guard не бросает)…
      const loaded = loadOrder(built);
      // …и согласована: этап из данных совпадает с ожиданием сценария
      // (expectedStage — один источник правды, нит 48).
      const stage = deriveProcessingStage(loaded.processedCount, loaded.totalCount, loaded.processingStage);
      expect(stage.current).toBe(s.expectedStage);
    }
  });

  it('явный этап, противоречащий позициям, — throw (фикс 40)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          o.processingStage = 'received';
        }),
      ),
    ).toThrow(/противоречит подбору/); // а подобрано 9 из 10
    expect(() =>
      loadOrder(
        broken((o) => {
          o.processingStage = 'ready';
        }),
      ),
    ).toThrow(/противоречит подбору/); // тоже при 9/10
  });
});

describe('orderStatus: deriveProcessingStage (блок 4)', () => {
  it('0 из N → received', () => {
    expect(deriveProcessingStage(0, 10).current).toBe('received');
  });
  it('9 из 10 → picking', () => {
    expect(deriveProcessingStage(9, 10).current).toBe('picking');
  });
  it('10 из 10 → offer', () => {
    expect(deriveProcessingStage(10, 10).current).toBe('offer');
  });
  it('явный этап старше вывода: approval при 10/10', () => {
    expect(deriveProcessingStage(10, 10, 'approval').current).toBe('approval');
  });
  it('processedCount > totalCount — бросает', () => {
    expect(() => deriveProcessingStage(11, 10)).toThrow(/вне диапазона/);
  });
  it('неизвестный явный этап — бросает', () => {
    expect(() => deriveProcessingStage(9, 10, 'garbage' as never)).toThrow(/неизвестный этап/);
  });
});

describe('Финальная приёмка: 92–94', () => {
  it('находка 92: сводка на этапе offer говорит «итог согласовывается»', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Всё подобрано' }));
    expect(screen.getByText(/итог согласовывается/)).toBeInTheDocument();
  });

  it('находка 92: сводка на этапе approval зовёт покупателя проверять', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Согласование' }));
    expect(screen.getByText(/проверьте состав и итог/)).toBeInTheDocument();
  });

  it('находка 92: сводка на этапе ready говорит «итог согласован»', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Готов к оплате' }));
    expect(screen.getByText(/итог согласован\./)).toBeInTheDocument();
  });

  it('находка 93: сценарий «Заявка получена» — 0/10, этап received, все позиции pending', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Заявка получена' }));
    expect(screen.getByText(/Подобрано 0 из 10 позиций, итог появится после подбора/)).toBeInTheDocument();
    expect(document.querySelectorAll('.item--pending')).toHaveLength(10);
    const steps = screen.getByRole('list', { name: 'Этапы обработки заявки' }).children;
    const current = Array.from(steps).find((li) => li.className.includes('--current'));
    expect(current!.textContent).toContain('Заявка получена');
  });

  it('находка 94: дробные копейки в цене — guard бросает', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          const item = (o.items as Array<Record<string, unknown>>)[0];
          item.unitPriceKopecks = 2038.5;
          item.lineTotalKopecks = (item.quantity as number) * 2038.5;
          o.totalKopecks = (o.totalKopecks as number) - (item.lineTotalKopecks as number) + 9 * 2038.5;
        }),
      ),
    ).toThrow(/целые копейки/);
    expect(() =>
      loadOrder(
        broken((o) => {
          o.totalKopecks = 131_786.5;
        }),
      ),
    ).toThrow(/целые копейки/);
  });

  it('находка 94/нит 110б: дробная цена ловится и при целом итоге (цена 0.5 коп., строка quantity×0.5 — целая)', () => {
    // Без этого теста цена 0.5 коп. проходила бы: строка и итог целые
    // (quantity первой позиции 8 → строка 4 коп.), отказ давала бы только
    // «итог не совпадает» — по другой причине.
    expect(() =>
      loadOrder(
        broken((o) => {
          const item = (o.items as Array<Record<string, unknown>>)[0];
          item.unitPriceKopecks = 0.5;
          item.lineTotalKopecks = (item.quantity as number) * 0.5; // 8 × 0.5 = 4 — целое
          o.totalKopecks = (o.totalKopecks as number) - (item.lineTotalKopecks as number) + 1;
        }),
      ),
    ).toThrow(/целые копейки/);
  });

  it('нит 110а: дробное количество — guard бросает (единицы прототипа штучные)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          const item = (o.items as Array<Record<string, unknown>>)[0];
          item.quantity = 1.5;
          item.lineTotalKopecks = 1.5 * (item.unitPriceKopecks as number);
          // итог пересобрать: сумма строк
          o.totalKopecks = (o.items as Array<Record<string, unknown>>).reduce(
            (s: number, x: Record<string, unknown>) =>
              s + (x.status === 'matched' ? (x.lineTotalKopecks as number) : 0),
            0,
          );
        }),
      ),
    ).toThrow(/количество — целое/);
  });

  it('находка 95: isFictional/isTraining — не-boolean не проходит guard', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.payer as Record<string, unknown>).isFictional = 'yes';
        }),
      ),
    ).toThrow(/isFictional/);
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.invoice as Record<string, unknown>).isTraining = 1;
        }),
      ),
    ).toThrow(/isTraining/);
  });

  it('находка 99: валюта не RUB — guard бросает (форматтеры печатают только ₽)', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          o.currency = 'USD';
        }),
      ),
    ).toThrow(/только валюта RUB/);
  });

  it('находка 100: email без @ — guard бросает', () => {
    expect(() =>
      loadOrder(
        broken((o) => {
          (o.payer as Record<string, unknown>).email = 'иванов';
        }),
      ),
    ).toThrow(/email не похож/);
  });
});

describe('Блок 5: счёт', () => {
  it('карточка счёта: номер, сумма с копейками, статус', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByText('DEMO-853933')).toBeInTheDocument();
    // Сумма счёта печатается с копейками (formatMoneyExact): 131 786,00 ₽.
    // Сверяем именно dd с суммой — в карточке есть и dd с номером.
    const dds = document.querySelectorAll('.invoice-card dd');
    const amount = Array.from(dds).find((el) => el.textContent!.includes('₽'));
    expect(amount!.textContent).toBe(formatMoneyExact(estimatedTotalKopecks(order.items)));
    expect(amount!.textContent).toContain(',00');
    expect(screen.getByText('ожидает оплаты')).toBeInTheDocument();
  });

  it('фикс 49: в сценарии «Оплачено» карточка показывает сумму и статус ИСХОДНОЙ заявки — как в PDF', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Оплачено' }));
    // Сводка (сценарная) показывает «оплачено», карточка счёта — «ожидает
    // оплаты»: PDF статический и всегда описывает исходную заявку.
    expect(screen.getByText(/Оплата: оплачено/)).toBeInTheDocument();
    expect(screen.getByText('ожидает оплаты')).toBeInTheDocument();
    // Сумма в карточке — исходная 131 786,00, не сценарная 133 606,00.
    const dds = document.querySelectorAll('.invoice-card dd');
    const amount = Array.from(dds).find((el) => el.textContent!.includes('₽'));
    expect(amount!.textContent).toBe(formatMoneyExact(13_178_600));
    // Пометка демо на месте.
    expect(screen.getByText(/Счёт выписан по исходной заявке/)).toBeInTheDocument();
  });

  it('фикс 49: в сценарии «Всё подобрано» сумма счёта не растёт, пометка демо видна', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Всё подобрано' }));
    // Сводка выросла до 133 606, счёт остался 131 786,00.
    expect(screen.getAllByText(/133[\s\u00a0]606/).length).toBe(1); // только сводка
    const dds = document.querySelectorAll('.invoice-card dd');
    const amount = Array.from(dds).find((el) => el.textContent!.includes('₽'));
    expect(amount!.textContent).toBe(formatMoneyExact(13_178_600));
    expect(screen.getByText(/Счёт выписан по исходной заявке/)).toBeInTheDocument();
  });

  it('в исходном сценарии пометки демо у счёта нет', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.queryByText(/Счёт выписан по исходной заявке/)).toBeNull();
  });

  it('кнопка «Скачать счёт (PDF)» — ссылка с download и учебным именем файла', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    const link = screen.getByRole('link', { name: 'Скачать счёт (PDF)' });
    // URL — Vite-импорт: в тестовом окружении это путь ассета, не JSON-URL.
    expect(link.getAttribute('href')).not.toBe('/materials/invoice-demo.pdf');
    expect(link.getAttribute('download')).toBe('invoice-demo.pdf');
  });

  it('сумма счёта всегда с 2 знаками, цена позиции — без хвостовых нулей', () => {
    // formatMoney: у круглой суммы копейки не печатаются (стиль прайса)…
    expect(formatMoney(100_00)).toBe('100\xa0₽');
    // …formatMoneyExact — печатаются (стиль счёта).
    expect(formatMoneyExact(100_00)).toBe('100,00\xa0₽');
    expect(formatMoneyExact(13_178_600)).toBe('131\u00a0786,00\xa0₽');
    // formatMoney при дробных копейках их печатает (maximumFractionDigits: 2):
    expect(formatMoney(100_50)).toBe('100,5\xa0₽');
    expect(formatMoneyExact(100_50)).toBe('100,50\xa0₽');
  });

  it('учебная пометка счёта видна', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    expect(screen.getByText('Учебный счёт. Не для реальных платежей.')).toBeInTheDocument();
  });

  it('находка 91: baseOrder, отличающийся от встроенной заявки, включает пометку о ревизии PDF', () => {
    // API-ревизия новее встроенной: позиция подобрана, сумма другая.
    const apiOrder = loadOrder(
      broken((o) => {
        o.processedCount = 10;
        o.totalKopecks = 133_606_00;
        const items = o.items as Array<Record<string, unknown>>;
        const last = items[items.length - 1];
        last.status = 'matched';
        last.supplierName = 'Тройник ПВХ DN160/110, 45°';
        last.supplierSku = 'DEMO-010';
        last.unitPriceKopecks = 45_500;
        last.lineTotalKopecks = (last.quantity as number) * 45_500;
        last.shippingEta = null;
      }),
    );
    render(<App order={apiOrder} source="api" fetchedAt={new Date()} />);
    // Нит 112: текст без внутренних терминов («встроенная ревизия») — тот же,
    // что в демо-сценариях.
    expect(screen.getByText(/Счёт выписан по исходной заявке/)).toBeInTheDocument();
    expect(screen.getByText(/сумма в файле может не совпадать/)).toBeInTheDocument();
  });

  it('находка 91: baseOrder, совпадающий с встроенной, пометки о ревизии не даёт', () => {
    render(<App order={order} source="api" fetchedAt={new Date()} />);
    expect(screen.queryByText(/Счёт выписан по исходной заявке/)).not.toBeInTheDocument();
  });
});

describe('Блок 5: a11y (ниты 36/45)', () => {
  it('текущий этап таймлайна помечен aria-current="step" (нит 45)', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    const steps = screen.getByRole('list', { name: 'Этапы обработки заявки' }).children;
    const marked = Array.from(steps).filter((li) => li.getAttribute('aria-current') === 'step');
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toContain('Подбор товаров');
  });

  it('в сценарии «Оплачено» aria-current нет ни у одного этапа', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    await user.click(screen.getByText('Просмотр сценариев'));
    await user.click(screen.getByRole('button', { name: 'Оплачено' }));
    const steps = screen.getByRole('list', { name: 'Этапы обработки заявки' }).children;
    expect(Array.from(steps).filter((li) => li.getAttribute('aria-current') === 'step')).toHaveLength(0);
  });

  it('каждая строка позиции именована aria-labelledby (нит 36)', () => {
    render(<App order={order} source="mock" fetchedAt={new Date()} />);
    const rows = document.querySelectorAll('.order-items__list > li');
    expect(rows).toHaveLength(10);
    for (const row of rows) {
      const labelledby = row.getAttribute('aria-labelledby');
      expect(labelledby).not.toBeNull();
      const nameEl = document.getElementById(labelledby!);
      // Именующий элемент — реальный текст названия позиции в этой строке.
      expect(nameEl).not.toBeNull();
      expect(row.textContent).toContain(nameEl!.textContent);
      expect(nameEl!.textContent?.length ?? 0).toBeGreaterThan(3);
    }
  });
});
