/** Форматирование денег: копейки → строка в рублях с разделителями. */
export function formatMoney(kopecks: number): string {
  const rubles = kopecks / 100;
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(rubles);
}

/** Форматирование количества: 32 → «32», 1.5 → «1,5». */
export function formatQuantity(quantity: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 }).format(quantity);
}
