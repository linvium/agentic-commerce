/**
 * SAMPLE DATA. No product statistics operation exists yet, so units sold, revenue, orders,
 * returns, the sales chart, the "sold" figures and the recent orders are made up, the same for
 * every product. Every section that shows one of them carries the "Sample data" chip. Replace
 * this module when the API exists; real figures (stock, prices) never come from here.
 */
export const SAMPLE_STATISTICS = {
  unitsSold: 130,
  unitsSoldChange: 0.18,
  revenue: '6612.00',
  revenueChange: 0.12,
  orders: 97,
  unitsPerOrder: 1.3,
  returned: 2,
  returnRate: 0.015,
  /** Units per day over the last 30 days, oldest first. */
  salesPerDay: [
    3, 4, 2, 5, 4, 6, 3, 2, 4, 5, 7, 4, 3, 5, 6, 4, 2, 3, 5, 8, 6, 4, 5, 3, 4, 6, 5, 4, 3, 5,
  ],
} as const;

const SOLD = [61, 38, 22, 9] as const;

/** Units sold of the nth variant in the last 30 days. */
export function sampleSold(index: number): number {
  return SOLD[index % SOLD.length] ?? 0;
}

export type SampleOrder = {
  number: string;
  customer: string;
  quantity: number;
  /** Which of the product's variants the line is for. */
  variant: number;
  lineTotal: string;
  status: 'unfulfilled' | 'fulfilled' | 'returned';
  daysAgo: number;
};

export const SAMPLE_RECENT_ORDERS: readonly SampleOrder[] = [
  {
    number: '#1042',
    customer: 'Amra Hodžić',
    quantity: 2,
    variant: 1,
    lineTotal: '109.80',
    status: 'unfulfilled',
    daysAgo: 0,
  },
  {
    number: '#1039',
    customer: 'Marko Petrović',
    quantity: 1,
    variant: 0,
    lineTotal: '29.90',
    status: 'fulfilled',
    daysAgo: 1,
  },
  {
    number: '#1031',
    customer: 'Ivana Jurić',
    quantity: 2,
    variant: 2,
    lineTotal: '159.80',
    status: 'fulfilled',
    daysAgo: 2,
  },
  {
    number: '#1027',
    customer: 'Dejan Kovač',
    quantity: 1,
    variant: 3,
    lineTotal: '104.90',
    status: 'returned',
    daysAgo: 4,
  },
];
