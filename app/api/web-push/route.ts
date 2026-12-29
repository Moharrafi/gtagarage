import { NextResponse } from 'next/server'
export const dynamic = 'force-dynamic';
import { query } from '@/lib/db'
import { ensureVapidDetails, sendPushToAllSubscribers } from '@/lib/push-server'

export async function POST(req: Request) {
  ensureVapidDetails()

  try {
    const { action, subscription, payload } = await req.json()

    if (action === 'subscribe') {
      if (subscription && subscription.endpoint && subscription.keys) {
        const userAgent = req.headers.get('user-agent') || ''
        await query(
          `INSERT INTO push_subscriptions (endpoint, keys, user_agent, updated_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (endpoint) DO UPDATE SET
             keys = EXCLUDED.keys,
             user_agent = EXCLUDED.user_agent,
             updated_at = NOW()`,
          [subscription.endpoint, JSON.stringify(subscription.keys), userAgent]
        )
        return NextResponse.json({ success: true, message: 'Berhasil mendaftarkan perangkat ke database.' })
      }
      return NextResponse.json({ success: false, message: 'Objek subscription tidak valid.' }, { status: 400 })
    }

    if (action === 'send') {
      const notifData = payload || {
        title: 'Pembayaran Diterima! 💰',
        body: 'Pembayaran baru telah berhasil diverifikasi.',
        url: '/?tab=invoices',
        sound: '/media/cash-in.mp3',
      }

      const result = await sendPushToAllSubscribers(notifData, {
        fallbackSubscription: subscription,
        ttl: 3600,
      })

      if (result.totalTargets === 0) {
        return NextResponse.json(
          {
            success: true,
            deliveredCount: 0,
            message: 'Tidak ada perangkat terdaftar untuk dikirim notifikasi.',
          },
          { status: 200 }
        )
      }

      return NextResponse.json({
        success: true,
        message: `Notifikasi berhasil diproses: ${result.deliveredCount} perangkat terkirim${result.prunedCount > 0 ? `, ${result.prunedCount} perangkat kedaluwarsa dibersihkan` : ''}.`,
        deliveredCount: result.deliveredCount,
        prunedCount: result.prunedCount,
      })
    }

    return NextResponse.json({ success: false, message: 'Aksi tidak valid.' }, { status: 400 })
  } catch (error: any) {
    console.error('Web Push Error:', error)
    return NextResponse.json({ success: false, error: error?.message || 'Internal Server Error' }, { status: 500 })
  }
}

export async function GET() {
  try {
    const res = await query('SELECT count(*) FROM push_subscriptions')
    return NextResponse.json({
      success: true,
      subscriberCount: Number(res.rows[0].count),
    })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
