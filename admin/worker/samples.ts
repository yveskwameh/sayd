// Made-up Polar and Resend data for screenshots on localhost only (DEV_SAMPLE_SERVICES=1 in .dev.vars).
// The live dashboard never uses this.
import type { Emails, Money } from '../shared/types'

export function samplePolar(days: number): NonNullable<Money['polar']> {
  const periods: import('../shared/types').MoneyPeriod[] = []
  let mrr = 14000
  const now = Date.now()
  for (let i = days - 1; i >= 0; i--) {
    const orders = (i * 7) % 5 === 0 ? 0 : 1 + ((i * 13) % 4)
    mrr += (i * 31) % 3 === 0 ? 0 : 120 + ((i * 17) % 7) * 60
    const revenue = orders * 600 + (i % 6 === 0 ? 7900 : 0)
    periods.push({
      day: new Date(now - i * 86400000).toISOString().slice(0, 10),
      mrr,
      revenue,
      netRevenue: Math.round(revenue * 0.9),
      orders,
      newSubscriptions: Math.max(0, orders - 1),
      canceledSubscriptions: i % 9 === 0 ? 1 : 0,
      activeSubscriptions: 40 + Math.floor((days - i) / 2),
      oneTime: i % 6 === 0 ? 1 : 0,
    })
  }
  const sum = (k: 'revenue' | 'netRevenue' | 'orders' | 'newSubscriptions' | 'canceledSubscriptions') => periods.reduce((a, p) => a + p[k], 0)
  const t = Math.floor(now / 1000)
  const products = ['Sayd Pro Monthly', 'Sayd Pro Yearly', 'Sayd Founding Member']
  const cents = [600, 5400, 7900]
  return {
    periods,
    totals: { revenue: sum('revenue'), netRevenue: sum('netRevenue') - 5400, // Polar's net is after refunds
      orders: sum('orders'), newSubscriptions: sum('newSubscriptions'), canceledSubscriptions: sum('canceledSubscriptions') },
    orders: Array.from({ length: 12 }, (_, i) => ({
      id: `o${i}`,
      createdAt: t - i * 20000,
      email: `person${i + 1}@example.com`,
      userId: `u0000${i}`,
      product: products[i % 3],
      netCents: Math.round(cents[i % 3] * 0.9),
      totalCents: cents[i % 3],
      refundedCents: i === 4 ? cents[1] : 0,
      status: i === 4 ? 'refunded' : 'paid',
      reason: i % 3 === 2 ? 'purchase' : i % 2 ? 'subscription_cycle' : 'subscription_create',
    })),
    refunds: [{ id: 'r1', createdAt: t - 4 * 20000, amountCents: 5400, reason: 'customer_request', status: 'succeeded', orderId: 'o4' }],
  }
}

export function sampleEmails(): Emails {
  const t = Math.floor(Date.now() / 1000)
  const subjects = ['Your Sayd sign-in code', 'Welcome to Sayd', "You're on Pro", 'Welcome, founding member No. 26', 'Your yearly Pro renews in 7 days', 'Yves invited you to Sayd Admin']
  const statuses = ['delivered', 'delivered', 'delivered', 'opened', 'delivered', 'bounced', 'delivered', 'clicked', 'delivered', 'complained']
  return {
    emails: Array.from({ length: 24 }, (_, i) => ({
      id: `e${i}`,
      to: `person${i + 3}@example.com`,
      subject: subjects[i % subjects.length],
      createdAt: t - i * 2700,
      status: statuses[i % statuses.length],
    })),
    hasMore: true,
  }
}

/** Made-up orders for the Plan and billing tab on localhost: a Play subscriber with renewals and a refund. */
export function sampleOrders(id: string): import('../shared/types').UserOrders {
  const now = Math.floor(Date.now() / 1000)
  const d = 86400
  const play = (n: string, at: number, status: 'paid' | 'refunded', renewal: boolean) => ({
    store: 'play' as const, id: `GPA.3382-5789-5439${n}`, at, what: 'Pro monthly', status, currency: 'NGN', total: 8970, tax: 670,
    fee: status === 'paid' ? 1245 : null, net: status === 'paid' ? 7055 : 0, refunded: status === 'refunded' ? 8970 : null, country: 'NG', test: false, renewal, link: null,
  })
  if (id.endsWith('0') || id.endsWith('5'))
    return {
      orders: [
        play('..1', now - 2 * d, 'paid', true),
        play('..0', now - 32 * d, 'paid', true),
        play('', now - 62 * d, 'paid', false),
        { store: 'polar', id: 'b6c0e1f2-1d2a-4e1b-9a55-0c3f4a1e7d21', at: now - 90 * d, what: 'Pro monthly', status: 'refunded', currency: 'USD', total: 6, tax: 0, fee: 0.8, net: 0, refunded: 6, country: 'NG', test: false, renewal: false, link: null },
      ],
      problems: [],
    }
  return { orders: [], problems: [] }
}
