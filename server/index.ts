// Простой бэкенд прототипа (блок 6): один эндпоинт GET /api/order.
//
// Ключевое решение (см. README «Бэкенд»): сервер читает ТОТ ЖЕ
// data/order.json и прогоняет через ТОТ ЖЕ guard loadOrder, что и фронт.
// Валидация одна на обе стороны — врущие данные не пройдут ни в каком
// сценарии, а «один источник правды о форме заявки» не размазался на два
// файла. Ничего изменяемого сервер не хранит (БД не нужна: заявка одна,
// учебная), статусы не меняет (демо-сценарии живут на фронте) и не
// присылает stageOverride (нит 47) и адрес счёта (нит 54: фронту адрес
// даёт Vite-импорт, не данные).
//
// Находка 95: app экспортируется, listen — только при прямом запуске
// (`tsx server/index.ts`), поэтому Vitest может поднимать app на
// случайном порту через supertest-подобный подход, не занимая 3110.

import express from 'express';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { loadOrder } from '../src/data';

const here = path.dirname(fileURLToPath(import.meta.url));
const orderPath = path.join(here, '..', 'data', 'order.json');

export const app = express();
export const PORT = Number(process.env.PORT ?? 3110);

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

// Нит 114: сравнение через pathToFileURL — кодирует путь (пробелы, #,
// кириллица), ручной `file://${path}` на них ломался.
const isMain = process.argv[1] ? pathToFileURL(process.argv[1]).href === import.meta.url : false;
if (isMain) {
  app.listen(PORT, () => {
    console.log(`[server] API на http://localhost:${PORT}/api/order`);
  });
}
