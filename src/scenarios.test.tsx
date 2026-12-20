// Тесты демо-сценариев (блок 4 + нит 48 из блока 7).

import { describe, expect, it } from 'vitest';
import { loadDemoOrder } from './data';
import { deriveProcessingStage } from './orderStatus';
import { SCENARIOS } from './scenarios';

const base = loadDemoOrder();

describe('сценарии (нит 48: expectedStage — один источник правды)', () => {
  it('каждый сценарий после build даёт заявке заявленный этап', () => {
    for (const s of SCENARIOS) {
      const order = s.build(base);
      const state = deriveProcessingStage(order.processedCount, order.totalCount, order.processingStage);
      expect(state.current, `сценарий ${s.id}`).toBe(s.expectedStage);
    }
  });

  it('expectedStage каждого сценария — валидный идентификатор этапа', () => {
    // Мутация в scenarios.ts (expectedStage: 'неверное') роняет здесь.
    const validIds = ['received', 'picking', 'offer', 'approval', 'ready'];
    for (const s of SCENARIOS) expect(validIds).toContain(s.expectedStage);
  });
});
