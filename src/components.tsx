import type { MatchedItem, Order, OrderItem, PendingItem } from './data';
import { estimatedTotalKopecks, matchedCount } from './data';
import { formatMoney, formatQuantity } from './format';

/** Шапка кабинета: номер заявки и кто плательщик. */
export function OrderHeader({ number, payer }: { number: string; payer: Order['payer'] }) {
  return (
    <header className="order-header">
      <p className="order-header__label">Заявка № {number}</p>
      <h1>Кабинет покупателя</h1>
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
 * Когда подобраны все позиции, фраза меняется: «итог согласовывается» —
 * финальность решает блок 4 (статусы), здесь — честное промежуточное слово.
 * Сумма считается из позиций хелпером, а не читается из JSON (одно место
 * правды); totalKopecks JSON используется только в тестах как кросс-чек.
 */
export function OrderSummary({ order }: { order: Order }) {
  const processedCount = matchedCount(order.items);
  const totalCount = order.items.length;
  const allMatched = processedCount === totalCount;
  return (
    <section className="order-summary" aria-label="Итог заявки">
      <p className="order-summary__total">{formatMoney(estimatedTotalKopecks(order.items))}</p>
      <p className="order-summary__note">
        {allMatched
          ? `Все ${totalCount} позиций подобраны, итог согласовывается.`
          : `Предварительно: подобрано ${processedCount} из ${totalCount} позиций, итог может измениться — ждём остаток подбора.`}
      </p>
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
    <li className="item item--matched">
      <div className="item__names">
        <p className="item__client-name">{item.clientName}</p>
        <p className="item__supplier">
          <span className="item__arrow" aria-hidden="true">
            →
          </span>{' '}
          {item.supplierName}
          <span className="item__sku">арт. {item.supplierSku}</span>
        </p>
      </div>
      <div className="item__numbers">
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
 * «не входит в итог» — требование брифа и решение из decisions.md: без него
 * строка выглядела бы ошибкой или бесплатной позицией.
 */
function PendingItemRow({ item }: { item: PendingItem }) {
  return (
    <li className="item item--pending">
      <div className="item__names">
        <p className="item__client-name">{item.clientName}</p>
        <p className="item__pending-note">
          {formatQuantity(item.quantity)} {item.unit} — поставщик ещё не подобран, позиция не входит в итог.
        </p>
      </div>
      <p className="item__pending-status">ожидает подбора</p>
    </li>
  );
}

/** Список позиций заявки: клиент vs поставщик, цены, ETA, pending-вид. */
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
