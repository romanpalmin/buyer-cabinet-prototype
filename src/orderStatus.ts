// Система статусов заявки глазами покупателя (блок 4).
//
// Бриф: «систему статусов придумать самому… Отличать процесс обработки заявки
// от оплаты». Отсюда два независимых измерения:
//   1. Обработка (pipeline) — где заявка по пути «принята → подбор → предложение».
//   2. Оплата (paymentStatus) — уже в данных ('unpaid' | 'paid'), отдельно.
//
// Цепочка обработки (5 этапов) выведена из сценария брифа: заявка пришла в
// учётную систему → сотрудники подбирают товары поставщиков → готовят
// предложение и счёт. Названия — глазами покупателя: что происходит, что
// дальше, требуется ли моё действие.

export type ProcessingStageId = 'received' | 'picking' | 'offer' | 'approval' | 'ready';

export interface ProcessingStage {
  id: ProcessingStageId;
  /** Название этапа глазами покупателя */
  label: string;
  /** Что происходит на этапе — одна строка, без канцелярита */
  description: string;
}

/** Порядок этапов зафиксирован: таймлайн рендерит по этому массиву. */
export const PROCESSING_STAGES: ProcessingStage[] = [
  {
    id: 'received',
    label: 'Заявка получена',
    description: 'Заявка зарегистрирована в учётной системе.',
  },
  {
    id: 'picking',
    label: 'Подбор товаров',
    description: 'Сотрудники подбирают товары у поставщиков.',
  },
  {
    id: 'offer',
    label: 'Предложение готово',
    description: 'Все позиции подобраны, предложение сформировано.',
  },
  {
    id: 'approval',
    label: 'Согласование',
    description: 'Проверьте позиции и итог — нужны ваши замечания, если что-то не так.',
  },
  {
    id: 'ready',
    label: 'Готов к оплате',
    description: 'Счёт сформирован — можно скачать и оплатить.',
  },
];

/**
 * Состояние pipeline'а, выведенное из данных заявки.
 * current — этап, на котором заявка находится СЕЙЧАС; пройденные этапы — до него.
 * Правило различения обработки и оплаты: обработка выводится из подобранных
 * позиций, оплата живёт отдельно (paymentStatus) и на pipeline не влияет.
 */
export interface ProcessingState {
  /** Индекс текущего этапа в PROCESSING_STAGES */
  currentIndex: number;
  /** Идентификатор текущего этапа */
  current: ProcessingStageId;
}

/**
 * Переопределение текста этапа — сценарий «Оплачено» (фикс 39, вариант Б):
 * заявка на этапе ready, но уже оплачена — «можно скачать и оплатить» стало бы
 * противоречием на экране. Описание этапа честно меняется, «сейчас» снимается
 * (этап завершён, а не активен). Механизм узкий: только текст ready у paid.
 */
export interface StageOverride {
  stageId: ProcessingStageId;
  label?: string;
  description: string;
}

/**
 * Вычисление этапа обработки заявки (единственное место правды — данные).
 *
 * Явный этап (order.processingStage, ставят демо-сценарии и будущий бэкенд)
 * старше вывода из позиций. Без него этап выводится из подобранных позиций:
 *   processedCount = 0        → received (зарегистрирована, подбор не начат)
 *   0 < processedCount < все  → picking  (идёт подбор, ждём остаток)
 *   подобраны все             → offer    (предложение сформировано)
 * Этапы approval/ready из позиций невыводимы (это действие покупателя и
 * наличие счёта) — приходят только явно; в текущих данных их нет, показать
 * их позволяет «просмотр сценариев».
 *
 * Инвариант согласованности (фикс 40/46): явный этап не может противоречить
 * позициям — received только при 0 подобранных, picking только при частичном
 * подборе, offer/approval/ready только при полном. Нарушение — throw: статус,
 * который врёт списку позиций рядом, хуже отсутствия статуса.
 */
export function deriveProcessingStage(
  processedCount: number,
  totalCount: number,
  explicit?: ProcessingStageId,
): ProcessingState {
  if (totalCount <= 0) throw new Error('Статус: пустая заявка');
  if (processedCount < 0 || processedCount > totalCount) {
    throw new Error('Статус: processedCount вне диапазона');
  }
  if (explicit) {
    const idx = PROCESSING_STAGES.findIndex((s) => s.id === explicit);
    if (idx < 0) throw new Error(`Статус: неизвестный этап ${String(explicit)}`);
    const consistent =
      (explicit === 'received' && processedCount === 0) ||
      (explicit === 'picking' && processedCount > 0 && processedCount < totalCount) ||
      (['offer', 'approval', 'ready'].includes(explicit) && processedCount === totalCount);
    if (!consistent) {
      throw new Error(`Статус: этап ${explicit} противоречит подбору ${processedCount}/${totalCount}`);
    }
    return { currentIndex: idx, current: explicit };
  }
  if (processedCount === 0) return { currentIndex: 0, current: 'received' };
  if (processedCount < totalCount) return { currentIndex: 1, current: 'picking' };
  return { currentIndex: 2, current: 'offer' };
}
