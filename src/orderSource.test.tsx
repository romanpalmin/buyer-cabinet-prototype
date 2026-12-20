// Тесты источника данных (блок 6): фоллбэк на мок при любых проблемах API.
// MSW перехватывает network — тестируем поведение, а не подмену функций.

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AsyncOrderRoot, RootTree } from './Root';
import { fetchOrderWithFallback } from './orderSource';
import { loadDemoOrder } from './data';

const order = loadDemoOrder();

const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('fetchOrderWithFallback (блок 6)', () => {
  it('API отвечает валидной заявкой → source: api, raw-функция, ревизия данных', async () => {
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order })));
    const result = await fetchOrderWithFallback();
    expect(result.source).toBe('api');
    expect(result.raw()).toEqual(order); // raw — функция, не вызванное значение
    expect(result.revision).toBe(JSON.stringify(order));
    expect(result.fetchedAt).toBeInstanceOf(Date);
  });

  it('API недоступен (fetch reject) → фоллбэк на мок', async () => {
    server.use(http.get('*/api/order', () => HttpResponse.error()));
    const result = await fetchOrderWithFallback();
    expect(result.source).toBe('mock');
    expect(result.raw().number).toBe('853933');
    expect(result.revision).toBe('mock');
  });

  it('API отдал 502 (данные не прошли guard на сервере) → фоллбэк на мок', async () => {
    server.use(http.get('*/api/order', () => HttpResponse.json({ error: 'итог не совпадает' }, { status: 502 })));
    const result = await fetchOrderWithFallback();
    expect(result.source).toBe('mock');
  });

  it('API отдал 500 с ВАЛИДНЫМ телом → фоллбэк на мок (покрытие res.ok, находка 58)', async () => {
    // Валидное тело при 500 отсекает isOrderBody-путь — только res.ok ловит.
    // Мутация «снять if (!res.ok)» роняет этот тест.
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order }, { status: 500 })));
    const result = await fetchOrderWithFallback();
    expect(result.source).toBe('mock');
  });

  it('API отдал мусор без поля order → фоллбэк на мок', async () => {
    server.use(http.get('*/api/order', () => HttpResponse.json({ hello: true })));
    const result = await fetchOrderWithFallback();
    expect(result.source).toBe('mock');
  });

  it('API молчит дольше таймаута → фоллбэк на мок (не держим пустой экран)', async () => {
    server.use(
      http.get('*/api/order', async () => {
        await new Promise((r) => setTimeout(r, 5_000));
        return HttpResponse.json({ source: 'api', order });
      }),
    );
    const result = await fetchOrderWithFallback();
    expect(result.source).toBe('mock');
  }, 10_000);

  it('ревизия одинакова для одинаковых данных и различна для разных (фикс 57)', async () => {
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order })));
    const a = await fetchOrderWithFallback();
    const b = await fetchOrderWithFallback();
    expect(a.revision).toBe(b.revision); // данные те же — ревизия та же
    const grown = { ...order, totalKopecks: order.totalKopecks + 100 };
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order: grown })));
    const c = await fetchOrderWithFallback();
    expect(c.revision).not.toBe(a.revision);
  });
});

describe('AsyncOrderRoot (блок 6)', () => {
  it('показывает экран загрузки, затем страницу; футер называет источник', async () => {
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order })));
    render(<AsyncOrderRoot />);
    expect(screen.getByRole('status')).toHaveTextContent('Загружаем заявку…');
    expect(await screen.findByText(/Заявка № 853933/)).toBeInTheDocument();
    expect(screen.getByText(/получены с API/)).toBeInTheDocument();
  });

  it('упавший API → страница из мока, футер честно говорит «мок»', async () => {
    server.use(http.get('*/api/order', () => HttpResponse.error()));
    render(<AsyncOrderRoot />);
    expect(await screen.findByText(/Заявка № 853933/)).toBeInTheDocument();
    expect(screen.getByText(/встроенный учебный мок/)).toBeInTheDocument();
  });

  it('данные с API, не прошедшие guard (битая цена) → экран ошибки, не мок', async () => {
    // Политика: врущие данные с API НЕ подменяются молча моком — пользователь
    // должен видеть честный экран ошибки (guard отработал на фронте).
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { ...order, items: [{ ...order.items[0], unitPriceKopecks: null }, ...order.items.slice(1)] };
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order: broken })));
    render(<AsyncOrderRoot />);
    await waitFor(() => expect(screen.getByText(/Данные заявки не отображаются/)).toBeInTheDocument());
    spy.mockRestore();
  });

  it('фикс 63: данные с API проходят guard — человеческое сообщение, а не TypeError', async () => {
    // До фикса 63 raw: () => body.order — guard не вызывался вовсе, ответ без
    // payer давал сырой «Cannot read properties of undefined». Теперь loadOrder
    // вызывается внутри дерева: сообщение — от guard'а.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const noPayer = { ...order, payer: undefined };
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order: noPayer })));
    render(<AsyncOrderRoot />);
    await waitFor(() => expect(screen.getByText(/Данные заявки не отображаются/)).toBeInTheDocument());
    expect(screen.getByText(/нет реквизитов плательщика/)).toBeInTheDocument();
    spy.mockRestore();
  });

  it('фикс 63: несогласованные счётчики с API отвергаются guard-инвариантом', async () => {
    // (в) из находки 63: processedCount=1 при 10 позициях прежде рендерился —
    // таймлайн из processedCount, сводка из пересчёта, инвариант блока 4 обходился.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const inconsistent = { ...order, processedCount: 1, totalCount: 10 };
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order: inconsistent })));
    render(<AsyncOrderRoot />);
    await waitFor(() => expect(screen.getByText(/Данные заявки не отображаются/)).toBeInTheDocument());
    spy.mockRestore();
  });

  it('фикс 56: бросающий мок → экран ошибки, а не вечный «Загружаем заявку…»', async () => {
    // Воспроизведение находки 56: если статика тоже сломана (throw из
    // loadDemoOrder в catch фоллбэка), throw до монтирования boundary
    // оставлял вечный спиннер. Теперь raw-функция бросает ВНУТРИ дерева.
    // Нит 65: тест гоняет ПРОД-путь — AsyncOrderRoot с подсунутым моком,
    // а не механику fetchOrderWithFallback вручную.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const data = await import('./data');
    const brokenMock = () => data.loadOrder({ ...order, totalKopecks: order.totalKopecks + 1 } as never); // guard бросит
    server.use(http.get('*/api/order', () => HttpResponse.error()));
    render(<AsyncOrderRoot mock={brokenMock} />);
    expect(await screen.findByText(/Данные заявки не отображаются/)).toBeInTheDocument();
    spy.mockRestore();
  });

  it('фикс 57: тик polling не сбрасывает выбранный сценарий и открытый details', async () => {
    // fireEvent, не user-event: под fake timers user-event ждёт real-timer
    // delay и вешает клик; для проверки «состояние пережило тик» достаточно
    // fireEvent (клик здесь — средство, не объект проверки).
    vi.useFakeTimers();
    server.use(http.get('*/api/order', () => HttpResponse.json({ source: 'api', order })));
    render(<AsyncOrderRoot />);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1);
    fireEvent.click(screen.getByText('Просмотр сценариев'));
    fireEvent.click(screen.getByRole('button', { name: 'Оплачено' }));
    expect(screen.getByText(/Оплата: оплачено/)).toBeInTheDocument();
    // Один тик polling: данные не изменились → дерево НЕ пересоздаётся.
    await vi.advanceTimersByTimeAsync(20_000);
    await vi.advanceTimersByTimeAsync(1);
    expect(screen.getByText(/Оплата: оплачено/)).toBeInTheDocument(); // сценарий жив
    expect((screen.getByText('Просмотр сценариев').closest('details') as HTMLDetailsElement).open).toBe(true);
    expect(screen.getByText('демо-режим')).toBeInTheDocument();
    // Футер при этом обновил время получения.
    expect(screen.getByText(/получены с API/)).toBeInTheDocument();
    vi.useRealTimers();
  }, 10_000);

  it('фикс 57/64: ИЗМЕНИВШИЕСЯ валидные данные сбрасывают сценарий (key=ревизия)', async () => {
    // Проверяем именно СБРОС состояния App (нит 64): выбран «Оплачено»,
    // приходят ДРУГИЕ валидные данные → сценарий снят, оплачено исчезло.
    // Мутация key="const-key" роняет этот тест.
    // Изменение заведомо валидно для guard (фикс 63): у плательщика появилась
    // note — поля денег/счётчиков не тронуты.
    vi.useFakeTimers();
    let tick = 0;
    const withNote = { ...order, payer: { ...order.payer, note: 'Реквизиты обновлены' } };
    server.use(
      http.get('*/api/order', () => {
        tick += 1;
        return HttpResponse.json({ source: 'api', order: tick === 1 ? order : withNote });
      }),
    );
    render(<AsyncOrderRoot />);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1);
    fireEvent.click(screen.getByText('Просмотр сценариев'));
    fireEvent.click(screen.getByRole('button', { name: 'Оплачено' }));
    expect(screen.getByText(/Оплата: оплачено/)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(20_000);
    await vi.advanceTimersByTimeAsync(1);
    // Дерево пересобрано (новая ревизия): сценарий сброшен, состояние «как сейчас».
    expect(screen.queryByText(/Оплата: оплачено/)).toBeNull();
    expect(screen.getByText(/Оплата: не оплачено/)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('фикс 66: сбойный тик polling оставляет прошлые данные API (не мок, без сброса)', async () => {
    // До фикса: сбойный тик приносил мок с revision 'mock' — футер флэшил
    // «встроенный учебный мок», сценарий сбрасывался, следующий удачный тик
    // возвращал api. Мутация «убрать if next.source === 'mock' return» роняет.
    vi.useFakeTimers();
    let tick = 0;
    server.use(
      http.get('*/api/order', () => {
        tick += 1;
        return tick === 2
          ? HttpResponse.error() // сбойный тик
          : HttpResponse.json({ source: 'api', order });
      }),
    );
    render(<AsyncOrderRoot />);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1);
    fireEvent.click(screen.getByText('Просмотр сценариев'));
    fireEvent.click(screen.getByRole('button', { name: 'Оплачено' }));
    expect(screen.getByText(/Оплата: оплачено/)).toBeInTheDocument();
    // Тик с сетевым сбоем: данные и источник не меняются.
    await vi.advanceTimersByTimeAsync(20_000);
    await vi.advanceTimersByTimeAsync(1);
    expect(screen.getByText(/Оплата: оплачено/)).toBeInTheDocument(); // сценарий жив
    expect(screen.queryByText(/встроенный учебный мок/)).toBeNull(); // футер не флэшил
    expect(screen.getByText(/получены с API/)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('polling: при источнике api данные перезапрашиваются (таймер ускорен)', async () => {
    vi.useFakeTimers();
    let hits = 0;
    server.use(
      http.get('*/api/order', () => {
        hits += 1;
        return HttpResponse.json({ source: 'api', order });
      }),
    );
    render(<AsyncOrderRoot />);
    await vi.advanceTimersByTimeAsync(0); // первая загрузка
    expect(hits).toBe(1);
    await vi.advanceTimersByTimeAsync(20_000); // один тик polling
    expect(hits).toBe(2);
    vi.useRealTimers();
  });

  it('polling НЕ крутится при мок-источнике: перезапрашивать нечего', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    // API всегда падает → фоллбэк на мок → polling не должен стартовать.
    server.use(http.get('*/api/order', () => HttpResponse.error()));
    render(<AsyncOrderRoot />);
    await vi.advanceTimersByTimeAsync(0);
    const firstLoadCalls = fetchSpy.mock.calls.length;
    expect(firstLoadCalls).toBeGreaterThanOrEqual(1); // была попытка API
    await vi.advanceTimersByTimeAsync(60_000); // 3 тика подряд
    // Новых fetch-вызовов нет: интервал не установлен (на моке нечего
    // перезапрашивать). Мутация «if (true)» роняет этот тест.
    expect(fetchSpy.mock.calls.length).toBe(firstLoadCalls);
    fetchSpy.mockRestore();
    vi.useRealTimers();
  });
});

describe('футер источника данных', () => {
  it('RootTree без source (тесты блоков 2–5) показывает «мок» и не падает', () => {
    render(<RootTree raw={() => order} />);
    expect(screen.getByText(/встроенный учебный мок/)).toBeInTheDocument();
  });
});
