import { StrictMode } from 'react';
import { useEffect, useState } from 'react';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { ValidateOrder, type Order } from './data';
import { fetchOrderWithFallback, type LoadedOrder, type OrderSourceKind } from './orderSource';

/**
 * Дерево корня вынесено из main.tsx, чтобы тест проверял ровно то, что
 * работает в проде: валидация данных внутри дерева (ValidateOrder — throw
 * ловится ErrorBoundary) и обёртка App в ErrorBoundary.
 *
 * ВАЖНО (находка 13 ревьюера блока 2, проверено в живом браузере): сырьё
 * передаётся ФУНКЦИЕЙ loadDemoOrder, а не вычисленным значением. Вызов
 * в аргументе (raw={loadDemoOrder()}) бросает при создании элемента Root —
 * до монтирования ErrorBoundary — и снова давал пустой экран.
 *
 * raw — параметр (находка 22 ревьюера, итерация 3): интеграционный тест
 * повреждённых данных рендерит тот же RootTree с другой функцией-поставщиком,
 * а не собственную копию дерева. Удаление ValidateOrder из прод-дерева
 * теперь роняет тест.
 *
 * Блок 6: source/fetchedAt приходят из AsyncOrderRoot (API или мок) —
 * футер честно показывает, откуда данные. У тестов блоков 2–5 этих пропсов
 * нет — подразумевается мок.
 */
export function RootTree({ raw, source, fetchedAt }: { raw: () => Order; source?: OrderSourceKind; fetchedAt?: Date }) {
  return (
    <ErrorBoundary>
      <ValidateOrder raw={raw}>
        {(o: Order) => <App order={o} source={source ?? 'mock'} fetchedAt={fetchedAt ?? new Date()} />}
      </ValidateOrder>
    </ErrorBoundary>
  );
}

/** Прод-точка входа: асинхронная загрузка (API → мок) + прод-дерево. */
export function Root() {
  return (
    <StrictMode>
      <AsyncOrderRoot />
    </StrictMode>
  );
}

// ---- Блок 6: асинхронная загрузка с фоллбэком ----

/**
 * Грузит заявку (API → мок), показывает краткий экран загрузки, затем
 * RootTree. Guard-валидация происходит ВНУТРИ RootTree (ValidateOrder):
 * LoadedOrder несёт raw-ФУНКЦИЮ (фикс 56), бросок guard'а на невалидных
 * данных любого источника ловится boundary — вечного «Загружаем заявку…»
 * не бывает.
 *
 * Polling (обоснование в README, «Бэкенд»): раз в 20 сек тихо перезапрашивает API.
 * key дерева — РЕВИЗИЯ ДАННЫХ (фикс 57), а не время получения: пока
 * данные не изменились, дерево не пересоздаётся — выбранный сценарий,
 * открытый <details> и фокус переживают тики polling; футер при этом
 * обновляется (fetchedAt — обычный пропс). При мок-источнике polling
 * не крутится: перезапрашивать нечего, статический импорт не меняется.
 */
const POLL_MS = 20_000;

export function AsyncOrderRoot({ mock }: { mock?: () => Order } = {}) {
  const [loaded, setLoaded] = useState<LoadedOrder | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    // mock — точка подсунуть другой источник в тестах (нит 65): прод не
    // передаёт ничего и получает реальный fetch → фоллбэк-мок.
    fetchOrderWithFallback({ mock }).then((l) => {
      if (!alive) return;
      setLoaded(l);
      // Polling только когда источник — API: у мока данные статичны.
      if (l.source === 'api') {
        timer = setInterval(async () => {
          // Нит 66: сбойный тик НЕ меняет источник — показываем прошлые
          // (проверенные) данные до следующего тика, вместо подмены моком,
          // которая сбрасывала бы сценарий и флэшила футер «мок».
          const next = await fetchOrderWithFallback({ mock });
          if (!alive || next.source === 'mock') return;
          setLoaded(next);
        }, POLL_MS);
      }
    });
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, []);
  if (!loaded) {
    return (
      <div className="loading-screen" role="status">
        Загружаем заявку…
      </div>
    );
  }
  const { raw, source, fetchedAt, revision } = loaded;
  return <RootTree raw={raw} source={source} fetchedAt={fetchedAt} key={revision} />;
}
