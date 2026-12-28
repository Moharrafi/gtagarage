"use client"

import { useMemo, useState, useEffect } from "react"
import {
  Search,
  Receipt,
  Calendar,
  TrendingDown,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  CalendarDays,
  Tag,
  Store,
  DollarSign,
  ChevronRight,
  ChevronDown,
  Filter,
  Eye,
} from "lucide-react"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { formatRupiah, type StockInLog } from "@/lib/data"
import { BottomSheet } from "@/components/workshop/bottom-sheet"
import { toast } from "@/components/workshop/toast"
import { confirmModal } from "@/components/workshop/confirm-dialog"
import { useWorkshop, type ExpenseInput } from "@/lib/store"

const UNIT_PRESETS = ["kg", "sak", "pcs", "roll", "pack", "liter", "kaleng", "pasang", "botol", "set"]

const CATEGORY_PRESETS = [
  "Powder Coating",
  "Sand Blasting",
  "Vapor Blasting",
  "Operasional Bengkel",
  "Lainnya",
]

const monthNames = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
]

const INITIAL_DAYS_COUNT = 2

const labelCls = "mb-1 block text-xs font-semibold text-foreground/80"

function getTodayString(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function getYesterdayString(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function toYMD(dateOrIso: string | Date | undefined): string {
  if (!dateOrIso) return getTodayString()
  const d = typeof dateOrIso === "string" ? new Date(dateOrIso) : dateOrIso
  if (isNaN(d.getTime())) return getTodayString()
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function formatIndonesianDateHeader(dateYMD: string): { label: string; isToday: boolean; isYesterday: boolean } {
  const parts = dateYMD.split("-")
  if (parts.length !== 3) return { label: dateYMD, isToday: false, isYesterday: false }
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  if (isNaN(d.getTime())) return { label: dateYMD, isToday: false, isYesterday: false }

  const todayYMD = getTodayString()
  const yestYMD = getYesterdayString()

  const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]
  const monthNamesShort = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agt", "Sep", "Okt", "Nov", "Des"]

  const formatted = `${dayNames[d.getDay()]}, ${d.getDate()} ${monthNamesShort[d.getMonth()]} ${d.getFullYear()}`

  if (dateYMD === todayYMD) {
    return { label: `Hari Ini · ${formatted}`, isToday: true, isYesterday: false }
  }
  if (dateYMD === yestYMD) {
    return { label: `Kemarin · ${formatted}`, isToday: false, isYesterday: true }
  }
  return { label: formatted, isToday: false, isYesterday: false }
}

export function InventoryScreen() {
  const {
    stockInLogs,
    recordExpense,
    updateStockInLog,
    deleteStockInLog,
    canEdit,
    isLoading,
  } = useWorkshop()

  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth()
  const todayYMD = getTodayString()

  // Selected Month State for Grouping (Default: Current Year and Month)
  const [selectedMonth, setSelectedMonth] = useState<{ year: number; month: number }>({
    year: currentYear,
    month: currentMonth,
  })

  const [query, setQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState<string>("all")

  // Modal: Catat Belanja Baru
  const [modalOpen, setModalOpen] = useState(false)
  const [expName, setExpName] = useState("")
  const [expCategory, setExpCategory] = useState("Powder Coating")
  const [expDate, setExpDate] = useState(getTodayString())
  const [expQty, setExpQty] = useState<number>(1)
  const [expUnit, setExpUnit] = useState("kg")
  const [expUnitCost, setExpUnitCost] = useState<number>(0)
  const [expTotalCost, setExpTotalCost] = useState<number>(0)
  const [expNotes, setExpNotes] = useState("")

  // Modal: Edit Belanja
  const [editLog, setEditLog] = useState<StockInLog | null>(null)
  const [editName, setEditName] = useState("")
  const [editCategory, setEditCategory] = useState("")
  const [editDate, setEditDate] = useState("")
  const [editQty, setEditQty] = useState(1)
  const [editUnit, setEditUnit] = useState("kg")
  const [editUnitCost, setEditUnitCost] = useState(0)
  const [editTotalCost, setEditTotalCost] = useState(0)
  const [editNotes, setEditNotes] = useState("")

  // Compute Available Months from data
  const availableMonths = useMemo(() => {
    const map = new Map<string, { year: number; month: number }>()
    // Always include current month
    map.set(`${currentYear}-${currentMonth}`, { year: currentYear, month: currentMonth })

    ;(stockInLogs || []).forEach((log) => {
      const d = log.createdAt ? new Date(log.createdAt) : null
      if (d && !isNaN(d.getTime())) {
        const y = d.getFullYear()
        const m = d.getMonth()
        map.set(`${y}-${m}`, { year: y, month: m })
      }
    })

    const list = Array.from(map.values())
    // Sort descending (newest month first)
    list.sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year
      return b.month - a.month
    })
    return list
  }, [stockInLogs, currentYear, currentMonth])

  // Total Belanja Khusus Hari Ini (Realtime Today)
  const todayExpenseLogs = useMemo(() => {
    return (stockInLogs || []).filter((log) => {
      return toYMD(log.createdAt) === todayYMD
    })
  }, [stockInLogs, todayYMD])

  const todayExpenseTotal = useMemo(() => {
    return todayExpenseLogs.reduce((sum, log) => {
      return sum + (Number(log.totalCost) || Number(log.qty) * Number(log.unitCost) || 0)
    }, 0)
  }, [todayExpenseLogs])

  // Logs for the selected month
  const selectedMonthLogs = useMemo(() => {
    return (stockInLogs || []).filter((log) => {
      const d = log.createdAt ? new Date(log.createdAt) : null
      if (!d || isNaN(d.getTime())) return false
      return d.getFullYear() === selectedMonth.year && d.getMonth() === selectedMonth.month
    })
  }, [stockInLogs, selectedMonth])

  const selectedMonthTotal = useMemo(() => {
    return selectedMonthLogs.reduce((sum, log) => {
      return sum + (Number(log.totalCost) || Number(log.qty) * Number(log.unitCost) || 0)
    }, 0)
  }, [selectedMonthLogs])

  const totalQtyInSelectedMonth = useMemo(() => {
    return selectedMonthLogs.reduce((sum, log) => sum + (Number(log.qty) || 1), 0)
  }, [selectedMonthLogs])

  // Filtered logs by search query & category
  const filteredMonthLogs = useMemo(() => {
    const q = query.trim().toLowerCase()
    return selectedMonthLogs.filter((log) => {
      if (selectedCategory !== "all") {
        const catStr = `${log.category} ${log.partName}`.toLowerCase()
        if (selectedCategory === "powder" && !/powder|coating|bubuk|cat/i.test(catStr)) return false
        if (selectedCategory === "sand" && !/sand|pasir|silika|garnet/i.test(catStr)) return false
        if (selectedCategory === "vapor" && !/vapor|glass bead|degreaser/i.test(catStr)) return false
        if (selectedCategory === "operasional" && !/operasional|lakban|majun|sarung|sitrun|kaca|apd/i.test(catStr)) return false
      }

      if (q) {
        const combined = `${log.partName} ${log.category} ${log.notes || ""} ${log.unit || ""}`.toLowerCase()
        if (!combined.includes(q)) return false
      }

      return true
    })
  }, [selectedMonthLogs, query, selectedCategory])

  const [visibleDaysCount, setVisibleDaysCount] = useState<number>(INITIAL_DAYS_COUNT)

  // Reset to initial 2 days whenever user selects a different month or filters
  useEffect(() => {
    setVisibleDaysCount(INITIAL_DAYS_COUNT)
  }, [selectedMonth.year, selectedMonth.month, query, selectedCategory])

  // Group filtered logs by Date (YYYY-MM-DD descending)
  const groupedByDate = useMemo(() => {
    const dateMap = new Map<string, StockInLog[]>()

    filteredMonthLogs.forEach((log) => {
      const ymd = toYMD(log.createdAt)
      const existing = dateMap.get(ymd) || []
      existing.push(log)
      dateMap.set(ymd, existing)
    })

    // Sort date keys descending
    const sortedKeys = Array.from(dateMap.keys()).sort((a, b) => b.localeCompare(a))

    return sortedKeys.map((ymd) => {
      const logs = dateMap.get(ymd) || []
      const subtotal = logs.reduce((sum, it) => {
        return sum + (Number(it.totalCost) || Number(it.qty) * Number(it.unitCost) || 0)
      }, 0)
      const { label, isToday, isYesterday } = formatIndonesianDateHeader(ymd)
      return {
        dateKey: ymd,
        label,
        isToday,
        isYesterday,
        subtotal,
        logs,
      }
    })
  }, [filteredMonthLogs])

  // Visible Date Groups (Initial 2 days, then expandable via Load More)
  const visibleGroups = useMemo(() => {
    return groupedByDate.slice(0, visibleDaysCount)
  }, [groupedByDate, visibleDaysCount])

  const hasMoreDays = groupedByDate.length > visibleDaysCount
  const remainingDaysCount = Math.max(0, groupedByDate.length - visibleDaysCount)
  const remainingLogsCount = useMemo(() => {
    return groupedByDate.slice(visibleDaysCount).reduce((sum, g) => sum + g.logs.length, 0)
  }, [groupedByDate, visibleDaysCount])
  const remainingSubtotal = useMemo(() => {
    return groupedByDate.slice(visibleDaysCount).reduce((sum, g) => sum + g.subtotal, 0)
  }, [groupedByDate, visibleDaysCount])

  // Open Add Modal
  function openAddModal(prefillName?: string) {
    setExpName(prefillName || "")
    setExpCategory("Powder Coating")
    setExpDate(getTodayString())
    setExpQty(1)
    setExpUnit("kg")
    setExpUnitCost(0)
    setExpTotalCost(0)
    setExpNotes("")
    setModalOpen(true)
  }

  function handleUnitCostChange(val: number) {
    setExpUnitCost(val)
    setExpTotalCost(val * expQty)
  }

  function handleQtyChange(val: number) {
    const safeQty = Math.max(0.1, val)
    setExpQty(safeQty)
    setExpTotalCost(Math.round(expUnitCost * safeQty))
  }

  function handleTotalCostChange(val: number) {
    setExpTotalCost(val)
    if (expQty > 0) {
      setExpUnitCost(Math.round(val / expQty))
    }
  }

  async function handleSubmitExpense(e: React.FormEvent) {
    e.preventDefault()
    if (!expName.trim()) {
      toast.error("Gagal Mencatat", "Mohon isi nama barang / bahan belanja.")
      return
    }

    const calculatedTotal = expTotalCost > 0 ? expTotalCost : expQty * expUnitCost
    if (calculatedTotal <= 0) {
      const ok = await confirmModal({
        title: "Nominal Belanja Rp 0?",
        description: "Anda mencatat belanja bahan dengan nominal Rp 0. Apakah tetap ingin menyimpan?",
        confirmText: "Tetap Simpan",
        cancelText: "Perbaiki Nominal",
        variant: "warning",
      })
      if (!ok) return
    }

    const payload: ExpenseInput = {
      name: expName.trim(),
      category: expCategory.trim() || "Operasional Bengkel",
      qty: expQty,
      unit: expUnit.trim() || "unit",
      unitCost: expUnitCost,
      totalCost: calculatedTotal,
      date: expDate || getTodayString(),
      notes: expNotes.trim(),
      addToInventory: true,
    }

    await recordExpense(payload)

    // Automatically switch view to the month of the recorded purchase so user immediately sees it
    const logDate = new Date(payload.date || getTodayString())
    if (!isNaN(logDate.getTime())) {
      setSelectedMonth({ year: logDate.getFullYear(), month: logDate.getMonth() })
    }

    toast.success(
      "Belanja Berhasil Dicatat! 💸",
      `${payload.name} (${payload.qty} ${payload.unit}) sebesar ${formatRupiah(payload.totalCost || 0)} masuk ke pengeluaran.`
    )
    setModalOpen(false)
  }

  // Open Edit Modal
  function openEditModal(log: StockInLog) {
    setEditLog(log)
    setEditName(log.partName)
    setEditCategory(log.category || "Operasional Bengkel")
    setEditDate(toYMD(log.createdAt))
    setEditQty(log.qty || 1)
    setEditUnit(log.unit || "unit")
    setEditUnitCost(log.unitCost || 0)
    setEditTotalCost(log.totalCost || log.qty * log.unitCost || 0)
    setEditNotes(log.notes || "")
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!editLog || !editName.trim()) return

    const total = editTotalCost > 0 ? editTotalCost : editQty * editUnitCost
    const targetDate = editDate ? new Date(editDate).toISOString() : editLog.createdAt

    await updateStockInLog(editLog.id, {
      partName: editName.trim(),
      category: editCategory.trim(),
      qty: editQty,
      unit: editUnit.trim(),
      unitCost: editUnitCost,
      totalCost: total,
      notes: editNotes.trim(),
      createdAt: targetDate,
    })

    toast.success("Catatan Belanja Diperbarui", `Perubahan untuk "${editName}" berhasil disimpan.`)
    setEditLog(null)
  }

  return (
    <div className="space-y-4">
      {/* 3 Top Summary KPI Cards - Sejajar 1 Baris di Layar Handphone (Tidak Menurun) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {/* Card 1: Hari Ini */}
        <Card className="gap-0 p-2 sm:p-3.5 bg-gradient-to-br from-rose-500/10 via-card to-card border-rose-500/25 shadow-xs flex flex-col justify-between overflow-hidden">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1 sm:gap-1.5 truncate">
                <Receipt className="size-3 sm:size-3.5 shrink-0" />
                <span className="truncate">Hari Ini</span>
              </span>
              <span className="hidden md:inline-block text-[9.5px] font-medium px-1.5 py-0.2 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 shrink-0">
                Belanja
              </span>
            </div>
            {isLoading ? (
              <div className="mt-1.5 h-6 w-full rounded-md bg-muted/80 animate-pulse" />
            ) : (
              <p
                className="mt-1 text-xs sm:text-base md:text-xl font-extrabold tracking-tight text-foreground truncate"
                title={formatRupiah(todayExpenseTotal)}
              >
                {formatRupiah(todayExpenseTotal)}
              </p>
            )}
          </div>
          <p className="mt-0.5 text-[9.5px] sm:text-[0.72rem] text-muted-foreground truncate">
            {todayExpenseLogs.length} belanja hari ini
          </p>
        </Card>

        {/* Card 2: Bulan Ini / Bulan Terpilih */}
        <Card className="gap-0 p-2 sm:p-3.5 bg-gradient-to-br from-blue-500/10 via-card to-card border-blue-500/25 shadow-xs flex flex-col justify-between overflow-hidden">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1 sm:gap-1.5 truncate">
                <Calendar className="size-3 sm:size-3.5 shrink-0" />
                <span className="truncate">{monthNames[selectedMonth.month].slice(0, 3)} {selectedMonth.year}</span>
              </span>
              <span className="hidden md:inline-block text-[9.5px] font-medium px-1.5 py-0.2 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 shrink-0">
                Rekap Bulan
              </span>
            </div>
            {isLoading ? (
              <div className="mt-1.5 h-6 w-full rounded-md bg-muted/80 animate-pulse" />
            ) : (
              <p
                className="mt-1 text-xs sm:text-base md:text-xl font-extrabold tracking-tight text-foreground truncate"
                title={formatRupiah(selectedMonthTotal)}
              >
                {formatRupiah(selectedMonthTotal)}
              </p>
            )}
          </div>
          <p className="mt-0.5 text-[9.5px] sm:text-[0.72rem] text-muted-foreground truncate">
            {selectedMonthLogs.length} transaksi
          </p>
        </Card>

        {/* Card 3: Total Pengeluaran */}
        <Card className="gap-0 p-2 sm:p-3.5 bg-gradient-to-br from-amber-500/10 via-card to-card border-amber-500/25 shadow-xs flex flex-col justify-between overflow-hidden">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1 sm:gap-1.5 truncate">
                <TrendingDown className="size-3 sm:size-3.5 shrink-0" />
                <span className="truncate">Pengeluaran</span>
              </span>
              <span className="hidden md:inline-block text-[9.5px] font-medium px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                Keuangan
              </span>
            </div>
            {isLoading ? (
              <div className="mt-1.5 h-6 w-12 rounded-md bg-muted/80 animate-pulse" />
            ) : (
              <p className="mt-1 text-xs sm:text-base md:text-xl font-extrabold tracking-tight text-foreground truncate">
                {totalQtyInSelectedMonth} item
              </p>
            )}
          </div>
          <p className="mt-0.5 text-[9.5px] sm:text-[0.72rem] text-muted-foreground truncate">
            Tercatat di laporan
          </p>
        </Card>
      </div>

      {/* Big Single Action Button: Catat Belanja Hari Ini */}
      {canEdit ? (
        <button
          type="button"
          onClick={() => openAddModal()}
          className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-amber-600 px-4 py-3.5 text-sm font-bold text-white shadow-md shadow-rose-500/25 transition-transform active:scale-[0.99] hover:opacity-95"
        >
          <Receipt className="size-5" strokeWidth={2.5} />
          <span>+ Catat Belanja Hari Ini</span>
        </button>
      ) : (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-500/20 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-700 dark:text-amber-300">
          <Eye className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Mode Mekanik: Akses baca saja (melihat catatan belanja &amp; pengeluaran bahan).</span>
        </div>
      )}

      {/* Pengelompokan Per Bulan (Month Tab Bar) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <CalendarDays className="size-3.5 text-primary" /> Pengelompokan Bulan:
          </span>
          <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
            Total: {formatRupiah(selectedMonthTotal)}
          </span>
        </div>

        {/* Scrollable Month Tabs */}
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 no-scrollbar md:mx-0 md:px-0">
          {availableMonths.map((m) => {
            const isSelected = selectedMonth.year === m.year && selectedMonth.month === m.month
            const isCurrent = m.year === currentYear && m.month === currentMonth

            return (
              <button
                key={`${m.year}-${m.month}`}
                type="button"
                onClick={() => setSelectedMonth(m)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{monthNames[m.month]} {m.year}</span>
                {isCurrent && (
                  <span
                    className={cn(
                      "rounded px-1 py-0.2 text-[9px] font-bold uppercase",
                      isSelected ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                    )}
                  >
                    Bulan Ini
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Filter Kategori & Search Bar */}
      <div className="space-y-2 pt-1">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari belanja bahan (cth: bubuk, sitrun, lakban)..."
            className="pl-9 h-10"
            aria-label="Cari catatan belanja"
          />
        </div>

        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 no-scrollbar md:mx-0 md:px-0 md:flex-wrap">
          {[
            { id: "all", label: "Semua Kategori" },
            { id: "powder", label: "⚡ Powder Coating" },
            { id: "operasional", label: "📦 Operasional Bengkel" },
            { id: "sand", label: "🏖️ Sand Blasting" },
            { id: "vapor", label: "💧 Vapor Blasting" },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={cn(
                "flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                selectedCategory === cat.id
                  ? "border-rose-500 bg-rose-500 text-white font-semibold shadow-xs"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Daftar Belanja Dikelompokkan Per Hari Dalam Bulan Terpilih */}
      <div className="space-y-4 pt-1">
        {isLoading ? (
          [1, 2, 3].map((i) => (
            <Card key={i} className="p-3.5 animate-pulse border-border">
              <div className="h-4 w-1/3 bg-muted rounded mb-2" />
              <div className="h-3 w-1/2 bg-muted/60 rounded" />
            </Card>
          ))
        ) : groupedByDate.length === 0 ? (
          <Card className="p-8 text-center border-dashed">
            <Receipt className="size-10 text-muted-foreground/35 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">
              Belum ada catatan belanja di bulan {monthNames[selectedMonth.month]} {selectedMonth.year}
            </p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              Jika hari ini Anda membeli bubuk, pasir, sitrun, lakban, majun lap atau keperluan bengkel, klik tombol di
              bawah untuk mencatatnya.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => openAddModal()}
                className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs"
              >
                <Plus className="size-3.5" /> + Catat Belanja Sekarang
              </button>
            )}
          </Card>
        ) : (
          <>
            {visibleGroups.map((group) => {
              return (
                <div key={group.dateKey} className="space-y-2">
                  {/* Date Group Header */}
                  <div className="flex items-center justify-between px-1 pt-1.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "size-2 rounded-full",
                          group.isToday ? "bg-rose-500 animate-pulse" : "bg-muted-foreground/50"
                        )}
                      />
                      <span
                        className={cn(
                          "text-xs font-bold",
                          group.isToday ? "text-rose-600 dark:text-rose-400" : "text-foreground"
                        )}
                      >
                        {group.label}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                      Subtotal: {formatRupiah(group.subtotal)}
                    </span>
                  </div>

                  {/* Items in this date */}
                  <div className="space-y-2">
                    {group.logs.map((log) => {
                      const totalRp = Number(log.totalCost) || Number(log.qty) * Number(log.unitCost) || 0
                      const unitCost = Number(log.unitCost) || (log.qty > 0 ? Math.round(totalRp / log.qty) : 0)
                      const unitStr = log.unit || "unit"

                      return (
                        <Card
                          key={log.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-border/80 transition-colors shadow-xs"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground border border-border">
                                {log.category || "Operasional Bengkel"}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="size-2.5" /> Masuk Pengeluaran
                              </span>
                            </div>

                            <p className="text-sm font-bold text-foreground leading-snug">{log.partName}</p>

                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span>
                                Jumlah: <strong className="text-foreground">{log.qty} {unitStr}</strong>
                              </span>
                              {unitCost > 0 && (
                                <>
                                  <span>·</span>
                                  <span>@ {formatRupiah(unitCost)}/{unitStr}</span>
                                </>
                              )}
                              {log.notes && (
                                <>
                                  <span>·</span>
                                  <span className="italic text-foreground/85 truncate max-w-xs">{log.notes}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/60 shrink-0">
                            <div className="sm:text-right">
                              <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">
                                Total Biaya
                              </p>
                              <p className="text-base font-extrabold text-rose-600 dark:text-rose-400">
                                {formatRupiah(totalRp)}
                              </p>
                            </div>

                            {canEdit && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(log)}
                                  className="size-8 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                                  title="Edit catatan belanja ini"
                                >
                                  <Pencil className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await confirmModal({
                                      title: "Hapus Catatan Belanja?",
                                      description: `Hapus pembelian "${log.partName}" (${formatRupiah(
                                        totalRp
                                      )})? Nominal ini akan dikurangi dari pengeluaran bulan ${
                                        monthNames[selectedMonth.month]
                                      }.`,
                                      confirmText: "Hapus Pengeluaran",
                                      cancelText: "Batal",
                                      variant: "destructive",
                                      icon: "trash",
                                    })
                                    if (ok) {
                                      deleteStockInLog(log.id)
                                      toast.success(
                                        "Catatan Belanja Dihapus",
                                        `Pengeluaran "${log.partName}" berhasil dihapus.`
                                      )
                                    }
                                  }}
                                  className="size-8 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/10 transition-colors"
                                  title="Hapus catatan belanja ini"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </Card>
                      )
                    })}
                  </div>
                </div>
              )
            })}

            {/* Load More Button if there are more days */}
            {hasMoreDays && (
              <div className="pt-2 pb-1">
                <button
                  type="button"
                  onClick={() => setVisibleDaysCount((prev) => prev + 2)}
                  className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-dashed border-primary/40 bg-gradient-to-r from-primary/[0.04] to-card p-3.5 sm:p-4 text-left transition-all hover:bg-primary/[0.08] hover:border-primary active:scale-[0.99] shadow-xs cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-all duration-200">
                      <ChevronDown className="size-4.5 transition-transform group-hover:translate-y-0.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground">
                        Tampilkan Tanggal Sebelumnya (+2 hari)
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Tersisa {remainingDaysCount} hari ({remainingLogsCount} belanja · {formatRupiah(remainingSubtotal)}) di bulan {monthNames[selectedMonth.month]}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    Load More
                  </span>
                </button>
              </div>
            )}

            {!hasMoreDays && groupedByDate.length > INITIAL_DAYS_COUNT && (
              <div className="pt-2 pb-1 flex items-center justify-between text-[11px] text-muted-foreground px-1 border-t border-border/50">
                <span className="flex items-center gap-1 font-medium">
                  <CheckCircle2 className="size-3 text-emerald-500" />
                  Semua riwayat ({groupedByDate.length} hari belanja) telah ditampilkan
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleDaysCount(INITIAL_DAYS_COUNT)}
                  className="font-semibold text-primary hover:underline transition-all"
                >
                  Ciutkan ke 2 hari
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* ===================== MODAL: CATAT BELANJA HARI INI ===================== */}
      <BottomSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Catat Belanja / Pengeluaran Hari Ini"
      >
        <form onSubmit={handleSubmitExpense} className="space-y-4">
          {/* Nama Barang / Bahan */}
          <div>
            <label className={labelCls} htmlFor="exp-name">
              Nama Barang / Bahan Yang Dibeli
            </label>
            <Input
              id="exp-name"
              value={expName}
              onChange={(e) => setExpName(e.target.value)}
              placeholder="cth. Bubuk Powdercoating Bronze / Majun Lap / Pasir Silika"
              required
            />
          </div>

          {/* Tanggal Pembelian */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-foreground/80" htmlFor="exp-date">
                Tanggal Pembelian
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setExpDate(getTodayString())}
                  className="rounded px-2 py-0.5 text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300"
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setExpDate(getYesterdayString())}
                  className="rounded px-2 py-0.5 text-[10px] font-medium bg-muted text-muted-foreground hover:text-foreground"
                >
                  Kemarin
                </button>
              </div>
            </div>
            <Input
              id="exp-date"
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              required
              className="h-10"
            />
          </div>

          {/* Kategori */}
          <div>
            <label className={labelCls}>Kategori</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mb-1.5">
              {CATEGORY_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setExpCategory(c)}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all text-center truncate",
                    expCategory === c
                      ? "border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200 font-bold"
                      : "border-border bg-card text-muted-foreground hover:bg-accent"
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Qty & Satuan */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="exp-qty">
                Jumlah (Qty)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleQtyChange(Math.max(1, expQty - 1))}
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-lg font-semibold text-foreground"
                >
                  −
                </button>
                <Input
                  id="exp-qty"
                  type="number"
                  min={0.1}
                  step="any"
                  value={expQty}
                  onChange={(e) => handleQtyChange(Number(e.target.value))}
                  className="text-center font-bold"
                />
                <button
                  type="button"
                  onClick={() => handleQtyChange(expQty + 1)}
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-lg font-semibold text-foreground"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className={labelCls}>Satuan</label>
              <div className="flex flex-wrap gap-1 mb-1">
                {UNIT_PRESETS.slice(0, 6).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setExpUnit(u)}
                    className={cn(
                      "rounded-md border px-2 py-1 text-[11px] font-medium uppercase transition-colors",
                      expUnit.toLowerCase() === u
                        ? "border-primary bg-primary text-primary-foreground font-bold"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    {u}
                  </button>
                ))}
              </div>
              <Input
                value={expUnit}
                onChange={(e) => setExpUnit(e.target.value)}
                placeholder="kg / sak / pcs / roll..."
                className="h-8.5 text-xs"
              />
            </div>
          </div>

          {/* Harga Satuan & Total Belanja */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="exp-unit-cost">
                Harga per Satuan (Rp)
              </label>
              <Input
                id="exp-unit-cost"
                type="number"
                min={0}
                value={expUnitCost || ""}
                onChange={(e) => handleUnitCostChange(Number(e.target.value))}
                placeholder="cth. 50000"
                className="h-10 font-medium"
              />
            </div>

            <div>
              <label className={labelCls} htmlFor="exp-total-cost">
                Total Belanja (Rp)
              </label>
              <Input
                id="exp-total-cost"
                type="number"
                min={0}
                value={expTotalCost || ""}
                onChange={(e) => handleTotalCostChange(Number(e.target.value))}
                placeholder="cth. 250000"
                className="h-10 font-bold text-rose-600 dark:text-rose-400"
              />
            </div>
          </div>

          {/* Live Total Display */}
          <div className="rounded-xl bg-slate-900 text-white dark:bg-slate-800 p-3 flex items-center justify-between">
            <span className="text-xs text-slate-300">Total Pengeluaran:</span>
            <span className="text-base font-extrabold text-amber-300">
              {formatRupiah(expTotalCost > 0 ? expTotalCost : expQty * expUnitCost)}
            </span>
          </div>

          {/* Catatan Toko */}
          <div>
            <label className={labelCls} htmlFor="exp-notes">
              Catatan / Nama Toko (Opsional)
            </label>
            <Input
              id="exp-notes"
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              placeholder="cth. Beli di Toko Cat Jaya / Tokopedia / Kimia Otista"
              className="h-9 text-xs"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-amber-600 py-3.5 text-sm font-bold text-white shadow-md shadow-rose-500/25 transition-transform active:scale-[0.99]"
          >
            Simpan Pengeluaran Belanja
          </button>
        </form>
      </BottomSheet>

      {/* ===================== MODAL: EDIT BELANJA ===================== */}
      <BottomSheet
        open={editLog !== null}
        onClose={() => setEditLog(null)}
        title="Edit Catatan Belanja"
      >
        {editLog && (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div>
              <label className={labelCls}>Nama Barang / Bahan</label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>

            <div>
              <label className={labelCls}>Tanggal Belanja</label>
              <Input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Jumlah (Qty)</label>
                <Input
                  type="number"
                  min={0.1}
                  step="any"
                  value={editQty}
                  onChange={(e) => {
                    const q = Math.max(0.1, Number(e.target.value))
                    setEditQty(q)
                    setEditTotalCost(Math.round(editUnitCost * q))
                  }}
                  required
                />
              </div>

              <div>
                <label className={labelCls}>Satuan</label>
                <Input
                  value={editUnit}
                  onChange={(e) => setEditUnit(e.target.value)}
                  placeholder="kg / sak / pcs..."
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Harga per Satuan (Rp)</label>
                <Input
                  type="number"
                  min={0}
                  value={editUnitCost || ""}
                  onChange={(e) => {
                    const cost = Number(e.target.value)
                    setEditUnitCost(cost)
                    setEditTotalCost(cost * editQty)
                  }}
                />
              </div>

              <div>
                <label className={labelCls}>Total Biaya (Rp)</label>
                <Input
                  type="number"
                  min={0}
                  value={editTotalCost || ""}
                  onChange={(e) => {
                    const tot = Number(e.target.value)
                    setEditTotalCost(tot)
                    if (editQty > 0) setEditUnitCost(Math.round(tot / editQty))
                  }}
                  className="font-bold text-rose-600 dark:text-rose-400"
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Catatan / Toko</label>
              <Input
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Toko Cat / Keterangan..."
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-md transition-transform active:scale-[0.99]"
            >
              Simpan Perubahan Belanja
            </button>
          </form>
        )}
      </BottomSheet>
    </div>
  )
}
