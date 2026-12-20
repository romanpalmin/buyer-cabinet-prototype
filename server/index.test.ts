// Тесты API-сервера (блок 6; находка 95 — сервер без тестов).
// supertest поднимает app на случайном порту сам — 3110 не занят, конфликтов
// с живым dev:api нет. Проверяются контракты, которые фронт реально
// использует: 200 с полем order (source: 'api'), 502 на битых данных
// (фронт по 502 уходит в фоллбэк), заголовок X-Order-Source.
//
// Нит 108: тест 502 и guard-валидации — через vi.mock fs: сервер читает
// order.json на каждый запрос (readFileSync в хендлере), подмена файла на
// диске в параллельном прогоне хрупка, мок fs — точечно и надёжно.

import request from 'supertest';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from './index';

const REAL_ORDER = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'order.json'),
  'utf-8',
);

async function withOrderFile(content: string, run: () => Promise<void>) {
  const spy = vi.spyOn(fs, 'readFileSync').mockReturnValue(content);
  try {
    await run();
  } finally {
    spy.mockRestore();
  }
}

describe('API-сервер (блок 6)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/order — 200, source: "api", order проходит guard', async () =>
    withOrderFile(REAL_ORDER, async () => {
      const res = await request(app).get('/api/order');
      expect(res.status).toBe(200);
      expect(res.body.source).toBe('api');
      // order не «сырьё», а результат loadOrder: ключевые поля на месте.
      expect(res.body.order.number).toBeTruthy();
      expect(typeof res.body.order.totalKopecks).toBe('number');
      expect(Array.isArray(res.body.order.items)).toBe(true);
    }));

  it('заголовок X-Order-Source: api — фронт и футер полагаются на source', async () =>
    withOrderFile(REAL_ORDER, async () => {
      const res = await request(app).get('/api/order');
      expect(res.headers['x-order-source']).toBe('api');
    }));

  it('битые данные (guard бросает) — 502 с текстом ошибки, не молчаливый мусор (нит 108)', async () =>
    withOrderFile('{"number":"X","totalKopecks":1,"items":[],"totalCount":5}', async () => {
      const res = await request(app).get('/api/order');
      expect(res.status).toBe(502);
      expect(res.body.source).toBe('api');
      expect(res.body.error).toMatch(/Заявка|позиций|итог/);
      // Сырьё НЕ утекло в ответ как order: фронт не должен получить непроверенное.
      expect(res.body.order).toBeUndefined();
    }));

  it('order в ответе — результат guard: несовпадение итога отброшено (нит 108)', async () => {
    // REAL_ORDER, но итог сломан на 1 копейку: loadOrder обязан бросить
    // (мутация «order: raw» вместо loadOrder(raw) делает этот тест красным).
    const broken = JSON.parse(REAL_ORDER);
    broken.totalKopecks += 1;
    await withOrderFile(JSON.stringify(broken), async () => {
      const res = await request(app).get('/api/order');
      expect(res.status).toBe(502);
      expect(res.body.error).toMatch(/итог не совпадает/);
      expect(res.body.order).toBeUndefined();
    });
  });

  it('POST /api/order — 404 (эндпоинт только читает, методы не заявлены)', async () =>
    withOrderFile(REAL_ORDER, async () => {
      const res = await request(app).post('/api/order');
      expect([404, 405]).toContain(res.status);
    }));
});
