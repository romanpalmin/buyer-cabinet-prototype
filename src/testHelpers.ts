// Общие тестовые фикстуры (нит 38, блок 7): один хелпер «сломать поле»
// вместо повторов structuredClone + cast в App.test.tsx.

import { loadDemoOrder } from './data';

/**
 * Копия учебной заявки с испорченным полем по пути. Guard (loadOrder)
 * должен такую заявку ОТВЕРГНУТЬ — тесты валидации проверяют именно это.
 *
 * @example broken((o) => { o.totalKopecks = 1; }) — мутатор работает
 * с типом Record, cast инкапсулирован здесь, а не в каждом тесте.
 */
export function broken(mutate: (o: Record<string, unknown>) => void): unknown {
  const copy = structuredClone(loadDemoOrder()) as unknown as Record<string, unknown>;
  mutate(copy);
  return copy;
}
