import { useState } from 'react';
import type { Order } from './data';
import {
  InvoiceCard,
  OrderHeader,
  OrderItems,
  OrderSummary,
  PayerDetails,
  ProcessingTimeline,
  ScenarioPicker,
} from './components';
import { SCENARIOS, type Scenario } from './scenarios';
import type { OrderSourceKind } from './orderSource';

/**
 * Страница кабинета. Состояние «просмотра сценариев» живёт здесь (не в
 * ScenarioPicker): сценарий заменяет заявку ЦЕЛИКОМ, все секции ниже
 * (сводка, таймлайн, позиции) рендерятся из сценарных данных — состояние
 * не может рассинхронизироваться между секциями.
 *
 * Блок 6: source и fetchedAt приходят из AsyncOrderRoot (API или мок) —
 * футер честно показывает, откуда данные и когда они получены. Polling
 * живёт в AsyncOrderRoot (перезагрузка = новый key у RootTree).
 */
export function App({ order, source, fetchedAt }: { order: Order; source: OrderSourceKind; fetchedAt: Date }) {
  const [scenarioId, setScenarioId] = useState('current');
  const scenario: Scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
  const shown: Order = scenario.build(order);
  return (
    <>
      <OrderHeader number={shown.number} payer={shown.payer} />
      <main className="layout">
        <ScenarioPicker activeId={scenario.id} onPick={(s) => setScenarioId(s.id)} />
        <OrderSummary order={shown} />
        <ProcessingTimeline order={shown} override={scenario.stageOverride} />
        <OrderItems order={shown} />
        {/* Счёт всегда по ИСХОДНОЙ заявке (order): PDF статический (фикс 49) */}
        <InvoiceCard invoice={shown.invoice} order={shown} baseOrder={order} />
        <PayerDetails payer={shown.payer} />
      </main>
      <footer className="footer">
        <span>
          Данные: {source === 'api' ? 'получены с API' : 'встроенный учебный мок'} · обновлено{' '}
          {fetchedAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
        </span>
      </footer>
    </>
  );
}
