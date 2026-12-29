import { NextResponse, after } from 'next/server'
export const dynamic = 'force-dynamic';
import { query } from '@/lib/db'
import { formatComplaintInline, type WorkOrder } from '@/lib/data'
import { sendPushToAllSubscribers } from '@/lib/push-server'

function safeJsonParse(raw: any): any {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function buildWorkOrderPushText(
  vehicleObj: any,
  customerObj: any,
  complaintRaw: string | undefined,
  actorRaw?: string
) {
  const vehicleName = `${vehicleObj?.brand || ''} ${vehicleObj?.model || ''}`.trim() || 'Unit'
  const plate = vehicleObj?.plate && vehicleObj.plate !== '-' ? ` (${vehicleObj.plate})` : ''
  const customerName = customerObj?.name || 'Pelanggan'
  const complaintInline = formatComplaintInline(complaintRaw)
  const shortComplaint =
    complaintInline.length > 70 ? `${complaintInline.slice(0, 67)}...` : complaintInline
  const actor = typeof actorRaw === 'string' && actorRaw.trim() ? actorRaw.trim() : ''
  return { vehicleName, plate, customerName, shortComplaint, actor }
}

let dbMigrated = false
async function ensureDpColumns() {
  if (dbMigrated) return
  try {
    await query(`
      ALTER TABLE work_orders ADD COLUMN IF NOT EXISTS dp_amount NUMERIC DEFAULT 0;
      ALTER TABLE work_orders ADD COLUMN IF NOT EXISTS dp_method VARCHAR(50);
    `)
    dbMigrated = true
  } catch (e) {
    // ignore
  }
}

function formatWorkOrder(row: any): WorkOrder {
  const dpAmount = Number(row.dp_amount) || 0
  return {
    id: row.id,
    code: row.code,
    customer: typeof row.customer === 'string' ? JSON.parse(row.customer) : row.customer,
    vehicle: typeof row.vehicle === 'string' ? JSON.parse(row.vehicle) : row.vehicle,
    service: row.service,
    complaint: row.complaint || '',
    status: row.status,
    technician: row.technician || '',
    progress: Number(row.progress) || 0,
    laborCost: Number(row.labor_cost) || 0,
    usedParts: typeof row.used_parts === 'string' ? JSON.parse(row.used_parts) : (row.used_parts || []),
    estimatedDone: row.estimated_done || '',
    hasDp: dpAmount > 0,
    dpAmount: dpAmount,
    dpMethod: row.dp_method || undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    completedAt: row.completed_at
      ? new Date(row.completed_at).toISOString()
      : (row.status === 'Selesai' || row.status === 'Siap Diambil'
          ? (row.updated_at ? new Date(row.updated_at).toISOString() : undefined)
          : undefined),
  }
}

export async function GET() {
  try {
    await ensureDpColumns()
    const res = await query('SELECT * FROM work_orders ORDER BY created_at DESC')
    const data = res.rows.map(formatWorkOrder)
    return NextResponse.json({ success: true, data })
  } catch (error: any) {
    console.error('Failed to get work orders:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    await ensureDpColumns()
    const body = await req.json()
    const id = body.id || `wo-${Date.now()}`
    const code = body.code || `WO-${Date.now().toString().slice(-4)}`
    const isCompleted = body.status === 'Selesai' || body.status === 'Siap Diambil'
    const createdAt = body.createdAt && !isNaN(new Date(body.createdAt).getTime())
      ? new Date(body.createdAt)
      : new Date()
    const dpAmount = Number(body.dpAmount) || 0
    const dpMethod = dpAmount > 0 ? (body.dpMethod || 'Tunai') : null

    const existingRes = await query('SELECT id FROM work_orders WHERE id = $1', [id])
    const isNew = existingRes.rows.length === 0

    await query(
      `INSERT INTO work_orders (
         id, code, customer, vehicle, service, complaint, status, technician,
         progress, labor_cost, used_parts, estimated_done, completed_at, created_at, updated_at,
         dp_amount, dp_method
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
         CASE WHEN $13 THEN NOW() ELSE NULL END,
         $14, NOW(),
         $15, $16
       )
       ON CONFLICT (id) DO UPDATE SET
         code = EXCLUDED.code,
         customer = EXCLUDED.customer,
         vehicle = EXCLUDED.vehicle,
         service = EXCLUDED.service,
         complaint = EXCLUDED.complaint,
         status = EXCLUDED.status,
         technician = EXCLUDED.technician,
         progress = EXCLUDED.progress,
         labor_cost = EXCLUDED.labor_cost,
         used_parts = EXCLUDED.used_parts,
         estimated_done = EXCLUDED.estimated_done,
         completed_at = CASE WHEN EXCLUDED.status IN ('Selesai', 'Siap Diambil') AND work_orders.completed_at IS NULL THEN NOW() ELSE work_orders.completed_at END,
         created_at = COALESCE(EXCLUDED.created_at, work_orders.created_at),
         dp_amount = EXCLUDED.dp_amount,
         dp_method = EXCLUDED.dp_method,
         updated_at = NOW()`,
      [
        id,
        code,
        JSON.stringify(body.customer || {}),
        JSON.stringify(body.vehicle || {}),
        body.service || 'Servis',
        body.complaint || '',
        body.status || 'Antrian',
        body.technician || '',
        Number(body.progress) || 0,
        Number(body.laborCost) || 0,
        JSON.stringify(body.usedParts || []),
        body.estimatedDone || '',
        isCompleted,
        createdAt,
        dpAmount,
        dpMethod,
      ]
    )

    // Broadcast system push notification in background after sending DB confirmation response
    const pushVehicle = body.vehicle
    const pushCustomer = body.customer
    const pushComplaint = body.complaint
    const pushUpdatedBy = body.updatedBy
    const pushService = body.service || 'Servis'

    after(async () => {
      try {
        const { vehicleName, plate, customerName, shortComplaint, actor } = buildWorkOrderPushText(
          pushVehicle,
          pushCustomer,
          pushComplaint,
          pushUpdatedBy
        )
        const bodyParts = [
          `${vehicleName}${plate} · ${customerName}`,
          pushService,
          shortComplaint || null,
          actor ? `Oleh: ${actor}` : null,
        ].filter(Boolean)

        await sendPushToAllSubscribers({
          title: isNew ? `Pekerjaan Baru · ${code}` : `Pekerjaan Diperbarui · ${code}`,
          body: bodyParts.join(' — '),
          url: '/?tab=pekerjaan',
          tag: `wo-${code}`,
          sound: null,
        })
      } catch (pushErr) {
        console.warn('[WebPush] Failed to broadcast new work order push:', pushErr)
      }
    })

    return NextResponse.json({ success: true, id, message: 'Work order saved to database.' })
  } catch (error: any) {
    console.error('Failed to save work order:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    await ensureDpColumns()
    const body = await req.json()
    const { id, ...updates } = body

    if (!id) {
      return NextResponse.json({ success: false, message: 'Missing id' }, { status: 400 })
    }

    const currentRes = await query('SELECT * FROM work_orders WHERE id = $1', [id])
    if (currentRes.rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Work order not found' }, { status: 404 })
    }

    const current = currentRes.rows[0]
    const currentCustomerObj = safeJsonParse(current.customer)
    const currentVehicleObj = safeJsonParse(current.vehicle)
    const mergedCustomer = updates.customer !== undefined
      ? { ...currentCustomerObj, ...safeJsonParse(updates.customer) }
      : currentCustomerObj
    const mergedVehicle = updates.vehicle !== undefined
      ? { ...currentVehicleObj, ...safeJsonParse(updates.vehicle) }
      : currentVehicleObj
    const updatedCustomer = JSON.stringify(mergedCustomer)
    const updatedVehicle = JSON.stringify(mergedVehicle)
    const updatedService = updates.service ?? current.service
    const updatedComplaint = updates.complaint ?? current.complaint
    const updatedStatus = updates.status ?? current.status
    const updatedTechnician = updates.technician ?? current.technician
    const updatedProgress = updates.progress !== undefined ? Number(updates.progress) : current.progress
    const updatedLaborCost = updates.laborCost !== undefined ? Number(updates.laborCost) : current.labor_cost
    const updatedUsedParts = updates.usedParts !== undefined
      ? JSON.stringify(updates.usedParts)
      : (typeof current.used_parts === 'string' ? current.used_parts : JSON.stringify(current.used_parts || []))
    const updatedEstimatedDone = updates.estimatedDone ?? current.estimated_done
    const isCompleted = updatedStatus === 'Selesai' || updatedStatus === 'Siap Diambil'
    const updatedCreatedAt = updates.createdAt && !isNaN(new Date(updates.createdAt).getTime())
      ? new Date(updates.createdAt)
      : current.created_at
    const updatedDpAmount = updates.dpAmount !== undefined ? Number(updates.dpAmount) : (Number(current.dp_amount) || 0)
    const updatedDpMethod = updates.dpMethod !== undefined ? updates.dpMethod : current.dp_method

    await query(
      `UPDATE work_orders SET
         customer = $1,
         vehicle = $2,
         service = $3,
         complaint = $4,
         status = $5,
         technician = $6,
         progress = $7,
         labor_cost = $8,
         used_parts = $9,
         estimated_done = $10,
         completed_at = CASE WHEN $11 THEN COALESCE(completed_at, NOW()) ELSE NULL END,
         created_at = $12,
         dp_amount = $13,
         dp_method = $14,
         updated_at = NOW()
       WHERE id = $15`,
      [
        updatedCustomer,
        updatedVehicle,
        updatedService,
        updatedComplaint,
        updatedStatus,
        updatedTechnician,
        updatedProgress,
        updatedLaborCost,
        updatedUsedParts,
        updatedEstimatedDone,
        isCompleted,
        updatedCreatedAt,
        updatedDpAmount,
        updatedDpMethod,
        id,
      ]
    )

    // Broadcast system push notification in background after sending DB update response
    const woCode = current.code || id
    const statusChanged = current.status !== updatedStatus
    const prevStatus = current.status
    const nextUpdatedBy = updates.updatedBy

    after(async () => {
      try {
        const parsedVehicle = safeJsonParse(updatedVehicle)
        const parsedCustomer = safeJsonParse(updatedCustomer)
        const { vehicleName, plate, customerName, shortComplaint, actor } = buildWorkOrderPushText(
          parsedVehicle,
          parsedCustomer,
          updatedComplaint,
          nextUpdatedBy
        )

        let title = `Pekerjaan Diedit · ${woCode}`
        if (statusChanged && prevStatus !== updatedStatus) {
          if (updatedStatus === 'Dikerjakan') title = `Mulai Dikerjakan · ${woCode}`
          else if (updatedStatus === 'Siap Diambil') title = `Siap Diambil · ${woCode}`
          else if (updatedStatus === 'Selesai') title = `Pekerjaan Selesai · ${woCode}`
          else title = `Status Diperbarui · ${woCode}`
        }

        const bodyParts = [
          `${vehicleName}${plate} · ${customerName}`,
          `Status: ${updatedStatus}`,
          shortComplaint || null,
          actor ? `Oleh: ${actor}` : null,
        ].filter(Boolean)

        await sendPushToAllSubscribers({
          title,
          body: bodyParts.join(' — '),
          url: '/?tab=pekerjaan',
          tag: `wo-${woCode}`,
          sound: null,
        })
      } catch (pushErr) {
        console.warn('[WebPush] Failed to broadcast work order update push:', pushErr)
      }
    })

    return NextResponse.json({ success: true, message: 'Work order updated successfully.' })
  } catch (error: any) {
    console.error('Failed to update work order:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')
    if (!id) {
      return NextResponse.json({ success: false, message: 'Missing id' }, { status: 400 })
    }

    await query('DELETE FROM work_orders WHERE id = $1', [id])
    return NextResponse.json({ success: true, message: 'Work order deleted.' })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
