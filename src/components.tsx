import type { MatchedItem, Order, OrderItem, PendingItem } from './data';
import { estimatedTotalKopecks, loadDemoOrder, matchedCount } from './data';
import { formatMoney, formatMoneyExact, formatQuantity } from './format';
import { applyTheme, toggleTheme, type Theme } from './theme';
import { useState } from 'react';
import { PROCESSING_STAGES, deriveProcessingStage, type ProcessingState, type StageOverride } from './orderStatus';
import { SCENARIOS, type Scenario } from './scenarios';
// Vite-импорт из data/ (не из src/assets/ — не держим два бинарника, находка 50).
// Относительный URL и попадание в сборку — решение: base './' ломает абсолютные пути, public/ дал бы два бинарника.
import invoiceUrl from '../data/invoice-demo.pdf';

/** Шапка кабинета: номер заявки, кто плательщик, переключатель темы (6а). */
export function OrderHeader({ number, payer }: { number: string; payer: Order['payer'] }) {
  // Фикс 68: источник правды для кнопки — data-theme на <html>, а не
  // getInitialTheme (localStorage). В приватном режиме запись Storage падает:
  // data-theme выставлен инлайн-скриптом/applyTheme и ВЕРЕН, а localStorage
  // пуст — getInitialTheme вернул бы системную тему, и кнопка показывала бы
  // не ту тему, что страница, до клика. Читается только при монтировании
  // (кнопка не следит за внешними сменами data-theme — их нет в проде).
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  return (
    <header className="order-header">
      <p className="order-header__label">Заявка № {number}</p>
      <div className="order-header__row">
        <h1>Кабинет покупателя</h1>
        <button
          type="button"
          className="theme-toggle"
          aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
          aria-pressed={theme === 'dark'}
          title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          onClick={() => {
            const next = toggleTheme(theme);
            applyTheme(next);
            setTheme(next);
          }}
        >
          {theme === 'dark' ? '☀' : '☾'}
        </button>
      </div>
      <p className="order-header__payer">
        Покупатель: {payer.name}
        {payer.isFictional && <span className="badge badge--training">учебные данные</span>}
      </p>
    </header>
  );
}

/** Реквизиты покупателя/плательщика из заявки. */
export function PayerDetails({ payer }: { payer: Order['payer'] }) {
  return (
    <section className="payer-details" aria-label="Реквизиты плательщика">
      <h2>Реквизиты</h2>
      <dl className="payer-details__list">
        <div>
          <dt>Наименование</dt>
          <dd>{payer.name}</dd>
        </div>
        <div>
          <dt>ИНН</dt>
          <dd>{payer.inn}</dd>
        </div>
        <div>
          <dt>КПП</dt>
          <dd>{payer.kpp}</dd>
        </div>
        <div>
          <dt>Адрес</dt>
          <dd>{payer.address}</dd>
        </div>
        <div>
          <dt>E-mail</dt>
          <dd>{payer.email}</dd>
        </div>
      </dl>
      {payer.note && <p className="payer-details__note">{payer.note}</p>}
    </section>
  );
}

/**
 * Сводка по заявке: предварительный итог и прогресс подбора.
 * Формулировка «предварительно» и «может измениться» — требование брифа:
 * итог не должен выглядеть финальным, пока есть неподобранные позиции.
 * Сумма считается из позиций хелпером, а не читается из JSON (одно место
 * правды); totalKopecks JSON используется только в тестах как кросс-чек.
 *
 * Находка 92: текст под суммой зависит от ЭТАПА, а не только от подбора.
 * «итог согласовывается» честен на offer (подбор окончен, слово за нами),
 * но на approval/ready врёт: на approval согласует ПОКУПАТЕЛЬ, на ready
 * всё уже согласовано и счёт выписан. Формулировки по этапу:
 *   received/picking — «предварительно…», offer — «итог согласовывается»,
 *   approval — «проверьте и подтвердите», ready — «итог согласован».
 */
export function OrderSummary({ order }: { order: Order }) {
  const processedCount = matchedCount(order.items);
  const totalCount = order.items.length;
  const allMatched = processedCount === totalCount;
  const stage = deriveProcessingStage(processedCount, totalCount, order.processingStage).current;
  // Нит 113: при нуле подобранных «ждём остаток» не подходит — остатка нет,
  // подбор не начинался.
  const note = !allMatched
    ? processedCount === 0
      ? `Подобрано 0 из ${totalCount} позиций, итог появится после подбора.`
      : `Предварительно: подобрано ${processedCount} из ${totalCount} позиций, итог может измениться — ждём остаток подбора.`
    : stage === 'offer'
      ? `Все ${totalCount} позиций подобраны, итог согласовывается.`
      : stage === 'approval'
        ? `Все ${totalCount} позиций подобраны — проверьте состав и итог, нужны ваши замечания, если что-то не так.`
        : `Все ${totalCount} позиций подобраны, итог согласован.`;
  return (
    <section className="order-summary" aria-label="Итог заявки">
      <p className="order-summary__total">{formatMoney(estimatedTotalKopecks(order.items))}</p>
      <p className="order-summary__note">{note}</p>
      <p className="order-summary__payment">Оплата: {order.paymentStatus === 'paid' ? 'оплачено' : 'не оплачено'}</p>
    </section>
  );
}

/**
 * Строка позиции. Дискриминированный union (блок 3): сужение по it.status —
 * TS сам гарантирует, что у matched есть цена/поставщик, у pending их нет.
 * Компонент НЕ читает lineTotalKopecks как истину — сумма строки считается
 * quantity × unitPriceKopecks (одно место правды, как в OrderSummary).
 */
function MatchedItemRow({ item }: { item: MatchedItem }) {
  return (
    <li className="item item--matched" aria-labelledby={`item-name-${item.id}`}>
      <div className="item__names">
        <p className="item__client-name" id={`item-name-${item.id}`}>
          {item.clientName}
        </p>
        <p className="item__supplier">
          <span className="item__arrow" aria-hidden="true">
            →
          </span>{' '}
          {item.supplierName}
          <span className="item__sku">арт. {item.supplierSku}</span>
        </p>
      </div>
      {/* Нит 51/83: числа связны для скринридера — описание блока это
          ВСЯ строка чисел («8 шт., 2 038 ₽/шт., итого 16 304 ₽») в sr-only
          span, а не только первый абзац. Визуально ничего не меняется. */}
      <div className="item__numbers" aria-describedby={`item-numbers-${item.id}`}>
        <span id={`item-numbers-${item.id}`} className="sr-only">
          {formatQuantity(item.quantity)} {item.unit}, {formatMoney(item.unitPriceKopecks)} за {item.unit}, итого{' '}
          {formatMoney(item.quantity * item.unitPriceKopecks)}
        </span>
        <p className="item__qty">
          {formatQuantity(item.quantity)} {item.unit}
        </p>
        <p className="item__price">
          {formatMoney(item.unitPriceKopecks)} / {item.unit}
        </p>
        <p className="item__total">{formatMoney(item.quantity * item.unitPriceKopecks)}</p>
      </div>
      {item.shippingEta && <p className="item__eta">Срок: {item.shippingEta}</p>}
    </li>
  );
}

/**
 * Pending-строка: отдельный вид, не похож на товар с ценой. Пояснение
 * «не входит в итог» — требование брифа; без него
 * строка выглядела бы ошибкой или бесплатной позицией.
 */
function PendingItemRow({ item }: { item: PendingItem }) {
  return (
    <li className="item item--pending" aria-labelledby={`item-name-${item.id}`}>
      <div className="item__names">
        <p className="item__client-name" id={`item-name-${item.id}`}>
          {item.clientName}
        </p>
        <p className="item__pending-note">
          {formatQuantity(item.quantity)} {item.unit} — поставщик ещё не подобран, позиция не входит в итог.
        </p>
      </div>
      <p className="item__pending-status">ожидает подбора</p>
    </li>
  );
}

/** Список позиций заявки: клиент vs поставщик, цены, ETA, pending-вид.
 * a11y (нит 36): каждая строка именуется aria-labelledby — скринридер
 * читает «позиция: <название>», а не «элемент списка 3 из 10». */
export function OrderItems({ order }: { order: Order }) {
  return (
    <section className="order-items" aria-label="Позиции заявки">
      <h2>Позиции</h2>
      <ul className="order-items__list" aria-label="Список позиций">
        {order.items.map((item: OrderItem) =>
          item.status === 'matched' ? (
            <MatchedItemRow key={item.id} item={item} />
          ) : (
            <PendingItemRow key={item.id} item={item} />
          ),
        )}
      </ul>
    </section>
  );
}

/**
 * Карточка счёта (блок 5). Скачивание — настоящая ссылка с download:
 * браузер сохраняет файл, не переходя на него. URL счёта — Vite-импорт,
 * а не invoice.url из JSON: base './' ломает абсолютные пути. Сумма печатается formatMoneyExact — счёт всегда с копейками.
 *
 * Фикс 49: карточка рендерится из ИСХОДНОЙ заявки (baseOrder), а не из
 * сценарной — PDF статический и всегда описывает исходную заявку
 * (131 786,00 руб., «не оплачено»). Сумма/статус из сценарной заявки
 * расходились бы со скачанным файлом в 4 сценариях из 5. В не-текущих
 * сценариях — явная пометка, что счёт по исходной заявке.
 *
 * Находка 91: PDF встроен в бандл и описывает ВСТРОЕННУЮ заявку, а
 * baseOrder может прийти с API и отличаться от неё (ревизия новее —
 * позиция подобрана, сумма изменилась). Тогда «Сумма» из baseOrder и
 * файл расходятся. Проверяем сравнением с loadDemoOrder() — встроенной
 * заявкой; расходится → пометка, что сумма в файле может отличаться.
 */
export function InvoiceCard({
  invoice,
  order,
  baseOrder,
}: {
  invoice: Order['invoice'];
  order: Order;
  baseOrder: Order;
}) {
  const isCurrent = order === baseOrder;
  // Сверка с встроенной заявкой — по числу подобранных позиций и итогу:
  // этих двух полей достаточно, чтобы отличить ревизию (у учебных данных
  // они меняются вместе). Сравнение целейком (JSON.stringify) хрупче:
  // порядок полей в ответе API не гарантирован.
  const bundled = loadDemoOrder();
  const matchesBundled =
    baseOrder.totalKopecks === bundled.totalKopecks && baseOrder.processedCount === bundled.processedCount;
  return (
    <section className="invoice-card" aria-label="Счёт на оплату">
      <h2>Счёт</h2>
      <dl className="invoice-card__list">
        <div>
          <dt>Номер</dt>
          <dd>{invoice.number}</dd>
        </div>
        <div>
          <dt>Сумма</dt>
          <dd>{formatMoneyExact(estimatedTotalKopecks(baseOrder.items))}</dd>
        </div>
        <div>
          <dt>Статус</dt>
          <dd>{baseOrder.paymentStatus === 'paid' ? 'оплачен' : 'ожидает оплаты'}</dd>
        </div>
      </dl>
      <a className="invoice-card__download" href={invoiceUrl} download={invoice.filename}>
        Скачать счёт (PDF)
      </a>
      {!isCurrent && (
        <p className="invoice-card__demo-note">
          Счёт выписан по исходной заявке — демо-сценарий показывает другое состояние, сумма и статус счёта не меняются.
        </p>
      )}
      {!matchesBundled && (
        <p className="invoice-card__demo-note">
          Счёт выписан по исходной заявке — сумма в файле может не совпадать с показанной.
        </p>
      )}
      {invoice.isTraining && (
        <p className="invoice-card__note">{invoice.note ?? 'Учебный счёт. Не для реальных платежей.'}</p>
      )}
    </section>
  );
}

// ---- Блок 4: статусы ----

/**
 * Таймлайн обработки: все 5 этапов, пройденные/активный/впереди.
 * Этап вычисляется из данных заявки (deriveProcessingStage) — не хранится
 * в UI-состоянии. Оплата НЕ на таймлайне: бриф требует отличать обработку
 * от оплаты, оплата показана отдельно (OrderSummary paymentStatus).
 *
 * override (фикс 39, вариант Б): сценарий «Оплачено» меняет текст ready на
 * «Счёт оплачен — заявка закрыта» и снимает «сейчас» — этап завершён, а не
 * активен; оплаченная заявка не предлагает «скачать и оплатить».
 */
export function ProcessingTimeline({ order, override }: { order: Order; override?: StageOverride }) {
  const state: ProcessingState = deriveProcessingStage(order.processedCount, order.totalCount, order.processingStage);
  return (
    <section className="timeline">
      <h2>Что происходит с заявкой</h2>
      {/* Нит 103: имя «Этапы обработки заявки» одно — на списке (по нему
          стучатся тесты и скринридеры), section безымянный контейнер. */}
      <ol className="timeline__list" aria-label="Этапы обработки заявки">
        {PROCESSING_STAGES.map((stage, i) => {
          const overridden = override?.stageId === stage.id;
          const label = overridden && override.label ? override.label : stage.label;
          const desc = overridden ? override.description : stage.description;
          // С override-этапом (оплачено) «сейчас» не ставится: этап завершён.
          const isCurrent = i === state.currentIndex && !overridden;
          const cls =
            i < state.currentIndex || overridden
              ? ' timeline__step--done'
              : isCurrent
                ? ' timeline__step--current'
                : '';
          // a11y (нит 45): aria-current="step" — у текущего этапа таймлайна.
          // С override (оплачено) текущего этапа нет — атрибут не ставится.
          return (
            <li key={stage.id} className={`timeline__step${cls}`} aria-current={isCurrent ? 'step' : undefined}>
              <span className="timeline__marker" aria-hidden="true" />
              <div className="timeline__text">
                <p className="timeline__label">{label}</p>
                <p className="timeline__desc">{desc}</p>
              </div>
              {isCurrent && <span className="timeline__now">сейчас</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * «Просмотр сценариев»: проверяющий пощёлкает
 * все состояния без devtools. Спрятан в <details> — по умолчанию закрыт,
 * не мешает сценарию покупателя; внутри честная пометка «демо-режим».
 * Выбор сценария поднимает состояние наверх (App) — страницу рендерит
 * сценарная заявка целиком, а не кусочки.
 */
export function ScenarioPicker({ activeId, onPick }: { activeId: string; onPick: (scenario: Scenario) => void }) {
  const active = SCENARIOS.find((s) => s.id === activeId);
  return (
    <details className="scenario-picker">
      <summary>
        Просмотр сценариев
        {active && active.id !== 'current' && <span className="scenario-picker__badge">демо-режим</span>}
      </summary>
      {active && <p className="scenario-picker__desc">{active.description}</p>}
      <div className="scenario-picker__buttons" role="group" aria-label="Выбор сценария">
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`scenario-picker__btn${s.id === activeId ? ' scenario-picker__btn--active' : ''}`}
            aria-pressed={s.id === activeId}
            onClick={() => onPick(s)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="scenario-picker__note">Демо-режим прототипа: данные сценария не сохраняются.</p>
    </details>
  );
}
