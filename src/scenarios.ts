// Демо-сценарии «просмотра состояний» (блок 4; обоснование — README «Статусы и переходы»):
// проверяющий должен пощёлкать все состояния без devtools и ожидания.
//
// Сценарий = заявка с изменёнными полями. Базовые учебные данные валидны и
// проходят loadOrder; сценарии строятся из них так, чтобы тоже проходить guard
// (заявка с битыми счётчиками на экран статусов не попадёт — то же правило
// «плохие данные не проходят молча»).

import type { MatchedItem, Order, ProcessingStageId } from './data';
import type { ProcessingState, StageOverride } from './orderStatus';

export interface Scenario {
  id: string;
  /** Название в переключателе — глазами проверяющего */
  label: string;
  /** Что показывает сценарий — одна строка */
  description: string;
  build(base: Order): Order;
  /**
   * Переопределение текста этапа (фикс 39, вариант Б). Сценарий «Оплачено»
   * стоит на этапе ready, но «можно скачать и оплатить» противоречило бы
   * фактам — описание честно меняется; timeline рендерит override.
   */
  stageOverride?: StageOverride;
  /**
   * Нит 48: ожидаемый этап (ProcessingState.current) ПОСЛЕ build —
   * один источник правды для тестов: вместо того чтобы дублировать таблицу
   * «сценарий → этап» в scenario-тестах, каждый сценарий несёт её сам.
   * Проверяется в scenarios.test.tsx: deriveProcessingStage(order) === expectedStage.
   */
  expectedStage: ProcessingState['current'];
}

/** Все позиции подобраны: 10/10. Итог пересчитан — guard требует согласованности. */
function allMatched(base: Order): Order {
  const items = base.items.map((it): MatchedItem => {
    if (it.status === 'matched') return it;
    return {
      id: it.id,
      clientName: it.clientName,
      supplierName: 'Тройник ПВХ DN160/110, 45°',
      supplierSku: 'DEMO-010',
      quantity: it.quantity,
      unit: it.unit,
      unitPriceKopecks: 45_500,
      lineTotalKopecks: it.quantity * 45_500,
      shippingEta: '2-3 рабочих дня после оплаты',
      status: 'matched',
    };
  });
  // Итог сценария = сумма matched позиций: guard (loadOrder) отвергает
  // заявку, где totalKopecks ≠ сумме позиций — сценарий должен проходить
  // ту же валидацию, что и настоящие данные.
  const total = items.reduce((sum, it) => sum + it.lineTotalKopecks, 0);
  return { ...base, processedCount: items.length, totalKopecks: total, items };
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'current',
    label: 'Как сейчас',
    description: '9 из 10 позиций подобраны — идёт подбор.',
    build: (base) => base,
    expectedStage: 'picking',
  },
  {
    // Находка 93: первый этап жизненного цикла раньше был недостижим — guard
    // требовал processedCount > 0. Свежая заявка (0 подобранных, итог 0)
    // валидна; этот сценарий её показывает.
    id: 'received',
    label: 'Заявка получена',
    description: '0 из 10 — зарегистрирована, подбор ещё не начат.',
    build: (base) => ({
      ...base,
      processedCount: 0,
      totalKopecks: 0,
      items: base.items.map((it) => ({
        id: it.id,
        clientName: it.clientName,
        quantity: it.quantity,
        unit: it.unit,
        status: 'pending' as const,
      })),
    }),
    expectedStage: 'received',
  },
  {
    id: 'all-matched',
    label: 'Всё подобрано',
    description: '10 из 10 — предложение сформировано, ждёт согласования.',
    build: allMatched,
    expectedStage: 'offer',
  },
  {
    id: 'approval',
    label: 'Согласование',
    description: 'Покупателю предложено проверить позиции и итог.',
    build: (base) => ({ ...allMatched(base), processingStage: 'approval' as ProcessingStageId }),
    expectedStage: 'approval',
  },
  {
    id: 'ready',
    label: 'Готов к оплате',
    description: 'Счёт сформирован — можно скачать и оплатить.',
    build: (base) => ({ ...allMatched(base), processingStage: 'ready' as ProcessingStageId }),
    expectedStage: 'ready',
  },
  {
    id: 'paid',
    label: 'Оплачено',
    description: 'Счёт оплачен — заявка закрыта.',
    build: (base) => ({
      ...allMatched(base),
      processingStage: 'ready' as ProcessingStageId,
      paymentStatus: 'paid' as const,
    }),
    // Фикс 39: оплаченная заявка не должна предлагать «скачать и оплатить».
    stageOverride: {
      stageId: 'ready',
      description: 'Счёт оплачен — заявка закрыта.',
    },
    expectedStage: 'ready',
  },
];
