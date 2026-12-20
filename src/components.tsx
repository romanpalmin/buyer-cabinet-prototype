import type { Order } from './data';
import { estimatedTotalKopecks, matchedCount } from './data';
import { formatMoney } from './format';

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
