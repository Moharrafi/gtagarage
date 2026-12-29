import { NextResponse } from 'next/server'
export const dynamic = 'force-dynamic';
import { query } from '@/lib/db'
import { generatePartSKU, type Part, type StockInLog, type StockOutLog } from '@/lib/data'

function formatPart(row: any): Part {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    category: row.category,
    stock: Number(row.stock) || 0,
    minStock: Number(row.min_stock) || 0,
    price: Number(row.price) || 0,
    buyPrice: Number(row.buy_price) || 0,
    unit: row.unit || undefined,
    usedInOrders: typeof row.used_in_orders === 'string' ? JSON.parse(row.used_in_orders) : (row.used_in_orders || []),
  }
}

let tableInitChecked = false
async function ensureTables() {
  if (tableInitChecked) return
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS stock_out_logs (
        id VARCHAR(100) PRIMARY KEY,
        part_id VARCHAR(100) NOT NULL,
        part_name VARCHAR(255) NOT NULL,
        category VARCHAR(100),
        qty INT NOT NULL,
        reason VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_stock_out_part ON stock_out_logs(part_id);
      CREATE INDEX IF NOT EXISTS idx_stock_out_created ON stock_out_logs(created_at);

      ALTER TABLE stock_in_logs ADD COLUMN IF NOT EXISTS unit VARCHAR(50);
      ALTER TABLE stock_in_logs ADD COLUMN IF NOT EXISTS notes TEXT;
      ALTER TABLE parts ADD COLUMN IF NOT EXISTS unit VARCHAR(50);
    `)
    tableInitChecked = true
  } catch (err) {
    console.warn('Could not auto-create / alter inventory tables:', err)
  }
}

export async function GET() {
  try {
    await ensureTables()
    const res = await query('SELECT * FROM parts ORDER BY name ASC')
    const data = res.rows.map(formatPart)

    let stockInLogs: StockInLog[] = []
    try {
      const logsRes = await query('SELECT * FROM stock_in_logs ORDER BY created_at DESC LIMIT 500')
      stockInLogs = logsRes.rows.map((row: any) => ({
        id: row.id,
        partId: row.part_id,
        partName: row.part_name,
        category: row.category || '',
        qty: Number(row.qty) || 0,
        unitCost: Number(row.unit_cost) || 0,
        totalCost: Number(row.total_cost) || 0,
        unit: row.unit || undefined,
        notes: row.notes || undefined,
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
      }))
    } catch (e) {
      console.warn('Failed to query stock_in_logs:', e)
    }

    let stockOutLogs: StockOutLog[] = []
    try {
      const outLogsRes = await query('SELECT * FROM stock_out_logs ORDER BY created_at DESC LIMIT 500')
      stockOutLogs = outLogsRes.rows.map((row: any) => ({
        id: row.id,
        partId: row.part_id,
        partName: row.part_name,
        category: row.category || '',
        qty: Number(row.qty) || 0,
        reason: row.reason || '',
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
      }))
    } catch (e) {
      console.warn('Failed to query stock_out_logs:', e)
    }

    return NextResponse.json({ success: true, data, stockInLogs, stockOutLogs })
  } catch (error: any) {
    console.error('Failed to get inventory:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    await ensureTables()
    const body = await req.json()

    // Handle dedicated record-expense action
    if (body.action === 'record-expense') {
      const { id: requestedLogId, name, category, qty, unit, unitCost, totalCost, date, notes, addToInventory, partId } = body
      if (!name || !qty) {
        return NextResponse.json({ success: false, message: 'Nama bahan dan jumlah qty wajib diisi.' }, { status: 400 })
      }

      const numQty = Number(qty) || 1
      const numUnitCost = Number(unitCost) || 0
      const numTotalCost = totalCost !== undefined ? Number(totalCost) : numQty * numUnitCost
      const logDate = date ? new Date(date) : new Date()
      const logDateIso = !isNaN(logDate.getTime()) ? logDate.toISOString() : new Date().toISOString()
      const cleanName = String(name).trim()
      const cleanCategory = String(category || 'Operasional').trim()
      const cleanUnit = unit ? String(unit).trim() : null
      const cleanNotes = notes ? String(notes).trim() : null

      let targetPartId = partId

      // Check if part already exists in DB
      if (!targetPartId) {
        const findRes = await query('SELECT id, name, stock, buy_price, unit FROM parts WHERE LOWER(name) = LOWER($1) LIMIT 1', [cleanName])
        if (findRes.rows.length > 0) {
          targetPartId = findRes.rows[0].id
        }
      }

      if (addToInventory !== false) {
        if (targetPartId) {
          await query(
            `UPDATE parts SET
               stock = stock + $1,
               buy_price = CASE WHEN $2 > 0 THEN $2 ELSE buy_price END,
               unit = COALESCE($3, unit),
               updated_at = NOW()
             WHERE id = $4`,
            [numQty, numUnitCost, cleanUnit, targetPartId]
          )
        } else {
          // Create new part in master parts
          targetPartId = `p-${Date.now()}`
          const generatedSku = generatePartSKU(cleanName, cleanCategory, [])
          await query(
            `INSERT INTO parts (id, name, sku, category, stock, min_stock, price, buy_price, unit, used_in_orders, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())`,
            [
              targetPartId,
              cleanName,
              generatedSku,
              cleanCategory,
              numQty,
              1,
              0,
              numUnitCost,
              cleanUnit,
              JSON.stringify([]),
            ]
          )
        }
      }

      const logId = requestedLogId || `sil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      await query(
        `INSERT INTO stock_in_logs (id, part_id, part_name, category, qty, unit_cost, total_cost, unit, notes, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          logId,
          targetPartId || `exp-${Date.now()}`,
          cleanName,
          cleanCategory,
          numQty,
          numUnitCost,
          numTotalCost,
          cleanUnit,
          cleanNotes,
          logDateIso,
        ]
      )

      return NextResponse.json({
        success: true,
        logId,
        partId: targetPartId,
        message: 'Pengeluaran belanja bahan berhasil dicatat dan masuk laporan keuangan.',
      })
    }

    // Handle stock-in action (recording Restock / Belanja Masuk)
    if (body.action === 'stock-in') {
      const { id, qty, unitCost, unit, notes, date } = body
      if (!id || !qty) {
        return NextResponse.json({ success: false, message: 'Missing id or qty' }, { status: 400 })
      }

      const partRes = await query('SELECT * FROM parts WHERE id = $1', [id])
      const part = partRes.rows[0]
      const actualUnitCost = unitCost !== undefined ? Number(unitCost) : (Number(part?.buy_price) || 0)
      const totalCost = Number(qty) * actualUnitCost
      const logDate = date ? new Date(date) : new Date()
      const logDateIso = !isNaN(logDate.getTime()) ? logDate.toISOString() : new Date().toISOString()

      await query(
        `UPDATE parts SET
           stock = stock + $1,
           buy_price = CASE WHEN $2 > 0 THEN $2 ELSE buy_price END,
           unit = COALESCE($3, unit),
           updated_at = NOW()
         WHERE id = $4`,
        [qty, actualUnitCost, unit || null, id]
      )

      // Record stock inflow log in PostgreSQL
      if (part) {
        const logId = body.logId || `inflow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        try {
          await query(
            `INSERT INTO stock_in_logs (id, part_id, part_name, category, qty, unit_cost, total_cost, unit, notes, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT (id) DO NOTHING`,
            [
              logId,
              id,
              part.name,
              part.category,
              qty,
              actualUnitCost,
              totalCost,
              unit || part.unit || null,
              notes || null,
              logDateIso,
            ]
          )
        } catch (err) {
          console.warn('Could not insert stock_in_logs:', err)
        }
      }

      return NextResponse.json({ success: true, message: 'Stok berhasil ditambahkan dan dicatat ke beban belanja.' })
    }

    // Handle stock-out action (recording Material Usage / Pemakaian Operasional / Barang Keluar)
    if (body.action === 'stock-out') {
      const { id, logId: requestedOutLogId, qty, reason } = body
      if (!id || !qty) {
        return NextResponse.json({ success: false, message: 'Missing id or qty' }, { status: 400 })
      }

      const partRes = await query('SELECT * FROM parts WHERE id = $1', [id])
      if (partRes.rows.length === 0) {
        return NextResponse.json({ success: false, message: 'Part not found' }, { status: 404 })
      }
      const part = partRes.rows[0]
      const logReason = (reason && String(reason).trim()) || 'Pemakaian Operasional'

      await query('UPDATE parts SET stock = GREATEST(0, stock - $1), updated_at = NOW() WHERE id = $2', [qty, id])

      const logId = requestedOutLogId || `outflow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      try {
        await query(
          `INSERT INTO stock_out_logs (id, part_id, part_name, category, qty, reason, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (id) DO NOTHING`,
          [logId, id, part.name, part.category, qty, logReason]
        )
      } catch (err) {
        console.warn('Could not insert stock_out_logs:', err)
      }

      return NextResponse.json({ success: true, message: 'Pemakaian barang berhasil dicatat dan stok dikurangi.' })
    }

    const id = body.id || `p-${Date.now()}`
    await query(
      `INSERT INTO parts (id, name, sku, category, stock, min_stock, price, buy_price, unit, used_in_orders, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         sku = EXCLUDED.sku,
         category = EXCLUDED.category,
         stock = EXCLUDED.stock,
         min_stock = EXCLUDED.min_stock,
         price = EXCLUDED.price,
         buy_price = EXCLUDED.buy_price,
         unit = COALESCE(EXCLUDED.unit, parts.unit),
         used_in_orders = EXCLUDED.used_in_orders,
         updated_at = NOW()`,
      [
        id,
        body.name,
        body.sku,
        body.category,
        body.stock || 0,
        body.minStock || 0,
        body.price || 0,
        body.buyPrice || 0,
        body.unit || null,
        JSON.stringify(body.usedInOrders || []),
      ]
    )

    if (Number(body.stock) > 0) {
      const actualUnitCost = Number(body.buyPrice) || 0
      const totalCost = Number(body.stock) * actualUnitCost
      const logId = `inflow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      try {
        await query(
          `INSERT INTO stock_in_logs (id, part_id, part_name, category, qty, unit_cost, total_cost, unit, notes, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
          [logId, id, body.name, body.category, Number(body.stock), actualUnitCost, totalCost, body.unit || null, null]
        )
      } catch (err) {
        console.warn('Could not insert initial stock_in_logs:', err)
      }
    }

    return NextResponse.json({ success: true, id, message: 'Part saved to database.' })
  } catch (error: any) {
    console.error('Failed to save part:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json()

    // Handle updating a stock in / expense log
    if (body.type === 'stock-in-log' || body.logId) {
      const logId = body.logId || body.id
      if (!logId) {
        return NextResponse.json({ success: false, message: 'Missing logId' }, { status: 400 })
      }
      const { partName, category, qty, unitCost, totalCost, unit, notes, createdAt } = body
      await query(
        `UPDATE stock_in_logs SET
           part_name = COALESCE($1, part_name),
           category = COALESCE($2, category),
           qty = COALESCE($3, qty),
           unit_cost = COALESCE($4, unit_cost),
           total_cost = COALESCE($5, total_cost),
           unit = COALESCE($6, unit),
           notes = COALESCE($7, notes),
           created_at = COALESCE($8, created_at)
         WHERE id = $9`,
        [
          partName || null,
          category || null,
          qty !== undefined ? Number(qty) : null,
          unitCost !== undefined ? Number(unitCost) : null,
          totalCost !== undefined ? Number(totalCost) : null,
          unit !== undefined ? unit : null,
          notes !== undefined ? notes : null,
          createdAt ? new Date(createdAt).toISOString() : null,
          logId,
        ]
      )
      return NextResponse.json({ success: true, message: 'Catatan belanja diperbarui.' })
    }

    const { id, ...updates } = body
    if (!id) {
      return NextResponse.json({ success: false, message: 'Missing part id' }, { status: 400 })
    }

    await query(
      `UPDATE parts SET
         name = COALESCE($1, name),
         sku = COALESCE($2, sku),
         category = COALESCE($3, category),
         stock = COALESCE($4, stock),
         min_stock = COALESCE($5, min_stock),
         price = COALESCE($6, price),
         buy_price = COALESCE($7, buy_price),
         unit = COALESCE($8, unit),
         updated_at = NOW()
       WHERE id = $9`,
      [
        updates.name,
        updates.sku,
        updates.category,
        updates.stock,
        updates.minStock,
        updates.price,
        updates.buyPrice !== undefined ? updates.buyPrice : null,
        updates.unit !== undefined ? updates.unit : null,
        id,
      ]
    )

    return NextResponse.json({ success: true, message: 'Part updated.' })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const logId = searchParams.get('logId')
    const outLogId = searchParams.get('outLogId')
    const id = searchParams.get('id')

    if (logId) {
      await query('DELETE FROM stock_in_logs WHERE id = $1', [logId])
      return NextResponse.json({ success: true, message: 'Riwayat pengeluaran belanja berhasil dihapus.' })
    }

    if (outLogId) {
      await query('DELETE FROM stock_out_logs WHERE id = $1', [outLogId])
      return NextResponse.json({ success: true, message: 'Riwayat pemakaian barang berhasil dihapus.' })
    }

    if (id) {
      await query('DELETE FROM parts WHERE id = $1', [id])
      return NextResponse.json({ success: true, message: 'Item suku cadang berhasil dihapus.' })
    }

    return NextResponse.json({ success: false, message: 'Missing logId, outLogId, or id' }, { status: 400 })
  } catch (error: any) {
    console.error('Failed to delete item/log:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
