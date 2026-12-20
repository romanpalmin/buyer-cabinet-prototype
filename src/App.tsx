import type { Order } from './data';
import { OrderHeader, OrderSummary, PayerDetails } from './components';

export function App({ order }: { order: Order }) {
  return (
    <>
      <OrderHeader number={order.number} payer={order.payer} />
      <main className="layout">
        <OrderSummary order={order} />
        <PayerDetails payer={order.payer} />
      </main>
    </>
  );
}
