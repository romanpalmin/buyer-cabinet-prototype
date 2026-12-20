import { StrictMode } from 'react';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { ValidateOrder, loadDemoOrder, type Order } from './data';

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
 */
export function RootTree({ raw }: { raw: () => Order }) {
  return (
    <ErrorBoundary>
      <ValidateOrder raw={raw}>{(o: Order) => <App order={o} />}</ValidateOrder>
    </ErrorBoundary>
  );
}

/** Прод-точка входа: прод-дерево + прод-поставщик данных. */
export function Root() {
  return (
    <StrictMode>
      <RootTree raw={loadDemoOrder} />
    </StrictMode>
  );
}
