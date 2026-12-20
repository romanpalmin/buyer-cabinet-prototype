// Простой бэкенд прототипа (блок 6): один эндпоинт GET /api/order.
//
// Ключевое решение (decisions.md «Стек бэкенда»): сервер читает ТОТ ЖЕ
// data/order.json и прогоняет через ТОТ ЖЕ guard loadOrder, что и фронт.
// Валидация одна на обе стороны — врущие данные не пройдут ни в каком
// сценарии, а «один источник правды о форме заявки» не размазался на два
// файла. Ничего изменяемого сервер не хранит (БД не нужна: заявка одна,
// учебная), статусы не меняет (демо-сценарии живут на фронте) и не
// присылает stageOverride (нит 47) и адрес счёта (нит 54: фронту адрес
// даёт Vite-импорт, не данные).

import express from 'express';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { loadOrder } from '../src/data';

const here = path.dirname(fileURLToPath(import.meta.url));
const orderPath = path.join(here, '..', 'data', 'order.json');

const app = express();
const PORT = Number(process.env.PORT ?? 3110);

app.use((_req, res, next) => {
  res.setHeader('X-Order-Source', 'api');
  next();
});

app.get('/api/order', (_req, res) => {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(orderPath, 'utf-8'));
    res.json({ source: 'api', order: loadOrder(raw) });
  } catch (err) {
    // Данные не прошли guard — отдаём 502 с текстом ошибки. Фронт покажет
    // свой экран ошибки (или фоллбэк — по его политике), но не молчаливый
    // мусор.
    res.status(502).json({ source: 'api', error: err instanceof Error ? err.message : String(err) });
  }
});

app.listen(PORT, () => {
  console.log(`[server] API на http://localhost:${PORT}/api/order`);
});
