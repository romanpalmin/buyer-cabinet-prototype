# Buyer cabinet prototype

Прототип кабинета покупателя: React + TypeScript + Vite.

## Запуск

```bash
npm install
npm run dev      # http://localhost:5173
```

Сборка, проверки и тесты:

```bash
npm run build    # tsc -b && vite build
npm run lint     # oxlint
npm test         # vitest run
```

Node 24 (см. `.nvmrc`).

## Что внутри

- Vite 8, React 19, TypeScript (strict).
- Vitest + React Testing Library + MSW — тесты без сети.
- oxlint и Prettier (точка с запятой, одинарные кавычки, ширина 120).

## Структура

```
src/        компоненты и логика
test/       setup для тестов
```

Подробности решений — в истории коммитов и `ARCHITECTURE.md` (появится по ходу работы).
