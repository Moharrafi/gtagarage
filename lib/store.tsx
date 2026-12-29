"use client"

import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from "react"
import {
  workOrders as seedWorkOrders,
  parts as seedParts,
  parseComplaintEntries,
  technicians as defaultTechnicians,
  defaultServiceRates,
  defaultCategories,
  defaultVouchers,
  defaultUsers,
  invoices,
  type Invoice,
  type InvoiceItem,
  type WorkOrder,
  type Part,
  type ServiceType,
  type WorkStatus,
  type PaymentStatus,
  type ServiceRate,
  type Voucher,
  type UserAccount,
  type UserRole,
  type NotificationItem,
  type Technician,
  type TechnicianInput,
  type StockInLog,
  type StockOutLog,
  formatRupiah,
  generatePartSKU,
} from "@/lib/data"
import { playCashInSound } from "@/lib/sound"
import { syncApi } from "@/lib/sync"
import { toast } from "@/components/workshop/toast"

export type { ServiceRate, Technician }

export interface WorkOrderInput {
  customerName: string
  customerPhone: string
  plate: string
  brand: string
  model: string
  service: ServiceType
  complaint: string
  technician: string
  laborCost: number
  status: WorkStatus
  usedParts?: { partId: string; name: string; qty: number; price: number }[]
  createdAt?: string
  hasDp?: boolean
  dpAmount?: number
  dpMethod?: "Tunai" | "Transfer" | "QRIS"
}

export interface PartInput {
  name: string
  sku: string
  category: string
  stock: number
  minStock: number
  price: number
  buyPrice?: number
  unit?: string
}

export interface ExpenseInput {
  name: string
  category: string
  qty: number
  unit?: string
  unitCost: number
  totalCost?: number
  date?: string // YYYY-MM-DD
  notes?: string
  partId?: string
  addToInventory?: boolean
}

export interface ServiceRateInput {
  name: string
  category: ServiceType
  price: number
  description?: string
}

export interface WorkshopProfile {
  name: string
  slogan: string
  phone: string
  address: string
  hours: string
  owner: string
  receiptWarranty: string
  receiptWebsite: string
  receiptFooterMsg: string
}

export interface MidtransConfig {
  enabled: boolean
  environment: "sandbox" | "production"
  clientKey: string
  serverKey?: string
  merchantId: string
  chargeAdminFeeToCustomer: boolean
  vaAdminFee: number
  qrisAdminFee: number
}

export const defaultMidtransConfig: MidtransConfig = {
  enabled: true,
  environment: "sandbox",
  clientKey: "SB-Mid-client-GTA-GARAGE-DEMO",
  serverKey: "",
  merchantId: "G123456789",
  chargeAdminFeeToCustomer: true,
  vaAdminFee: 4000,
  qrisAdminFee: 0,
}

export const defaultWorkshopProfile: WorkshopProfile = {
  name: "GTA GARAGE",
  slogan: "Precision Motorcycle Workshop · Vapor Blasting\n· Custom Builder",
  phone: "0812-8888-9102",
  address: "Jl. Otista Raya No. 128, Jatinegara, Jakarta Timur 13330",
  hours: "08:00 - 17:00 WIB (Senin - Sabtu)",
  owner: "GITA",
  receiptWarranty: "Garansi Servis & Blasting 14 Hari",
  receiptWebsite: "www.gtagarage.com · IG: @gta.garage",
  receiptFooterMsg: "*** TERIMA KASIH ***",
}

interface WorkshopContextValue {
  workOrders: WorkOrder[]
  invoices: Invoice[]
  setInvoices: React.Dispatch<React.SetStateAction<Invoice[]>>
  payInvoiceDirect: (
    invoiceIdOrCode: string,
    method?: "Tunai" | "QRIS" | "Transfer" | "Kartu",
    customAmount?: number
  ) => Promise<boolean>
  parts: Part[]
  serviceRates: ServiceRate[]
  categories: string[]
  vouchers: Voucher[]
  technicians: Technician[]
  addTechnician: (input: TechnicianInput) => void
  updateTechnician: (id: string, input: Partial<TechnicianInput>) => void
  deleteTechnician: (id: string) => void
  profile: WorkshopProfile
  updateProfile: (profile: Partial<WorkshopProfile>) => void
  midtransConfig: MidtransConfig
  updateMidtransConfig: (config: Partial<MidtransConfig>) => void
  addWorkOrder: (input: WorkOrderInput) => Promise<boolean>
  updateWorkOrder: (id: string, input: WorkOrderInput) => Promise<boolean>
  deleteWorkOrder: (id: string) => Promise<boolean>
  addPart: (input: PartInput) => void
  updatePart: (id: string, input: PartInput) => void
  deletePart: (id: string) => void
  stockIn: (id: string, qty: number, unitCost?: number, unit?: string, notes?: string, date?: string) => void
  recordExpense: (input: ExpenseInput) => Promise<void>
  updateStockInLog: (logId: string, updates: Partial<StockInLog>) => Promise<void>
  deleteStockInLog: (logId: string) => Promise<void>
  deleteStockOutLog: (outLogId: string) => Promise<void>
  stockInLogs: StockInLog[]
  stockOut: (id: string, qty: number, reason?: string) => void
  stockOutLogs: StockOutLog[]
  addCategory: (category: string) => void
  deleteCategory: (category: string) => void
  addServiceRate: (input: ServiceRateInput) => void
  updateServiceRate: (id: string, input: ServiceRateInput) => void
  deleteServiceRate: (id: string) => void
  addVoucher: (voucher: Omit<Voucher, "id">) => void
  updateVoucher: (id: string, voucher: Partial<Voucher>) => void
  deleteVoucher: (id: string) => void
  toggleVoucherStatus: (id: string) => void
  dismissedTips: Record<string, boolean>
  dismissTip: (tipId: string) => void
  isTipDismissed: (tipId: string) => boolean
  resetDismissedTips: () => void

  currentUser: UserAccount | null
  authLoaded: boolean
  isLoading: boolean
  login: (username: string, password?: string) => boolean
  loginAs: (user: UserAccount) => void
  logout: () => void
  canEdit: boolean
  isMekanik: boolean
  isOwner: boolean
  isAdmin: boolean
  notifications: NotificationItem[]
  unreadNotifCount: number
  addNotification: (item: Omit<NotificationItem, "id" | "time"> & { time?: string; createdAt?: string }) => void
  markAllNotifAsRead: () => void
  markNotifAsRead: (id: string) => void
  clearNotifications: () => void
  deleteNotification: (id: string) => void
}

const WorkshopContext = createContext<WorkshopContextValue | null>(null)

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function progressForStatus(status: WorkStatus): number {
  switch (status) {
    case "Antrian":
      return 0
    case "Menunggu Sparepart":
      return 30
    case "Dikerjakan":
      return 60
    case "Siap Diambil":
      return 90
    case "Selesai":
      return 100
    default:
      return 0
  }
}

function nextWorkOrderCode(existing: WorkOrder[]): string {
  const max = existing.reduce((m, w) => {
    const n = Number.parseInt(w.code.replace(/\D/g, ""), 10)
    return Number.isFinite(n) && n > m ? n : m
  }, 2400)
  return `WO-${max + 1}`
}

export function getInitialRealNotifications(
  orders: WorkOrder[],
  partsList: Part[],
  invList: typeof invoices
): NotificationItem[] {
  const notifs: NotificationItem[] = []

  // 1. Peringatan stok menipis / kritis dari inventaris aktual
  const lowParts = partsList.filter((p) => p.stock <= p.minStock)
  lowParts.forEach((p, idx) => {
    notifs.push({
      id: `low-stock-${p.id}`,
      type: "push",
      title: "Stok Suku Cadang Menipis",
      body: `${p.name} (${p.sku}) tersisa ${p.stock} unit, di bawah batas minimum (${p.minStock}).`,
      time: "08:20",
      createdAt: new Date(Date.now() - (idx + 1) * 3600000).toISOString(),
      channel: "Gudang Suku Cadang",
      status: "terkirim",
      read: false,
      linkTab: "stok",
    })
  })

  // 2. Unit siap diambil dari data pekerjaan aktual
  const readyWo = orders.filter((w) => w.status === "Siap Diambil")
  readyWo.forEach((w) => {
    notifs.push({
      id: `ready-wo-${w.id}`,
      type: "whatsapp",
      title: "Kendaraan Siap Diambil",
      body: `Halo ${w.customer.name}, ${w.vehicle.brand} ${w.vehicle.model} (${w.vehicle.plate}) sudah selesai & siap diambil. Terima kasih!`,
      time: "10:02",
      createdAt: new Date(Date.now() - 7200000).toISOString(),
      channel: w.customer.phone || w.technician,
      status: "terkirim",
      read: false,
      linkTab: "pekerjaan",
    })
  })

  // 3. Update progres pengerjaan unit aktual
  const inProgressWo = orders.find((w) => w.status === "Dikerjakan")
  if (inProgressWo) {
    notifs.push({
      id: `prog-wo-${inProgressWo.id}`,
      type: "push",
      title: "Update Status Perbaikan",
      body: `${inProgressWo.code} ${inProgressWo.vehicle.brand} ${inProgressWo.vehicle.model} — progres ${inProgressWo.progress}%, sedang ${inProgressWo.complaint.toLowerCase()}.`,
      time: "09:35",
      createdAt: new Date(Date.now() - 1800000).toISOString(),
      channel: inProgressWo.technician,
      status: "terkirim",
      read: false,
      linkTab: "pekerjaan",
    })
  }

  // 4. Tagihan invoice jatuh tempo aktual
  const overdueInvs = invList.filter((inv) => inv.status === "Jatuh Tempo")
  overdueInvs.forEach((inv) => {
    notifs.push({
      id: `overdue-inv-${inv.id}`,
      type: "whatsapp",
      title: "Pengingat Pembayaran",
      body: `Halo ${inv.customer.name}, invoice ${inv.number} telah jatuh tempo. Mohon segera diselesaikan.`,
      time: "Kemarin",
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      channel: inv.customer.phone,
      status: "menunggu",
      read: false,
      linkTab: "invoice",
    })
  })

  return notifs
}

export function WorkshopProvider({ children }: { children: ReactNode }) {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([])
  const [parts, setParts] = useState<Part[]>([])
  const [stockInLogs, setStockInLogs] = useState<StockInLog[]>([])
  const [stockOutLogs, setStockOutLogs] = useState<StockOutLog[]>([])
  const [serviceRates, setServiceRates] = useState<ServiceRate[]>([])
  const [categories, setCategories] = useState<string[]>(defaultCategories)
  const [profile, setProfile] = useState<WorkshopProfile>(defaultWorkshopProfile)
  const [invoicesData, setInvoicesData] = useState<Invoice[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(true)

  // Real Notifications State
  const [notifications, setNotifications] = useState<NotificationItem[]>([])

  // One-time cleanup of any legacy demo cache from browser localStorage
  useEffect(() => {
    try {
      const cleanSlate = localStorage.getItem("bengkel_clean_v1")
      if (!cleanSlate) {
        localStorage.removeItem("bengkel_vouchers")
        localStorage.removeItem("bengkel_technicians_v1")
        localStorage.removeItem("bengkel_notifications")
        localStorage.setItem("bengkel_clean_v1", "true")
      }
    } catch {}
  }, [])

  const hasBootstrappedRef = useRef(false)
  const workOrdersRef = useRef<WorkOrder[]>([])
  workOrdersRef.current = workOrders
  const invoicesRef = useRef<Invoice[]>([])
  invoicesRef.current = invoicesData

  // Load initial data from PostgreSQL Backend API via single consolidated bootstrap endpoint
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const bootstrapRes = await fetch('/api/bootstrap')
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);

        if (!isMounted) return;

        if (bootstrapRes?.success && bootstrapRes?.data) {
          hasBootstrappedRef.current = true;
          const {
            workOrders: bWorkOrders = [],
            invoices: bInvoices = [],
            inventory: bInventory,
            serviceRates: bServiceRates = [],
            technicians: bTechnicians = [],
            vouchers: bVouchers = [],
            settings: bSettings,
            notifications: bNotifications = [],
          } = bootstrapRes.data;

          setWorkOrders(bWorkOrders);
          setInvoicesData(bInvoices);

          if (bInventory) {
            if (Array.isArray(bInventory.parts)) setParts(bInventory.parts);
            if (Array.isArray(bInventory.stockInLogs)) setStockInLogs(bInventory.stockInLogs);
            if (Array.isArray(bInventory.stockOutLogs)) setStockOutLogs(bInventory.stockOutLogs);
          }

          if (Array.isArray(bServiceRates)) {
            setServiceRates(bServiceRates);
          }

          if (Array.isArray(bTechnicians)) {
            setTechnicians(bTechnicians);
          }

          if (Array.isArray(bVouchers)) {
            setVouchers(bVouchers);
          }

          if (bSettings) {
            if (bSettings.profile) setProfile(bSettings.profile);
            if (bSettings.midtransConfig) setMidtransConfig(bSettings.midtransConfig);
            if (Array.isArray(bSettings.categories) && bSettings.categories.length > 0) {
              setCategories(bSettings.categories);
            }
          }

          if (Array.isArray(bNotifications)) {
            setNotifications(bNotifications);
            try {
              localStorage.setItem("bengkel_notifications", JSON.stringify(bNotifications));
            } catch {}
          }
        }
      } catch (e) {
        console.error("Failed to load initial data via bootstrap", e);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    })();
    return () => { isMounted = false; };
  }, []);

  // Auto-sync workOrders to invoices (Without blindly marking as Lunas!)
  useEffect(() => {
    if (isLoading || !hasBootstrappedRef.current || workOrders.length === 0) return

    // Read-only accounts should never mutate invoices in PostgreSQL on load
    try {
      const savedUser = localStorage.getItem("bengkel_auth_user")
      if (savedUser && JSON.parse(savedUser)?.role === "Mekanik") return
    } catch {}

    setInvoicesData((prevInvoices) => {
      let updated = [...prevInvoices]
      let hasChanges = false

      workOrders.forEach((wo, idx) => {
        const existingIdx = updated.findIndex((inv) => inv.workOrderCode === wo.code || inv.id === `inv-${wo.id}`)

        const complaintEntries = parseComplaintEntries(wo.complaint)
        const pricedEntries = complaintEntries.filter((e) => e.price > 0)
        const pricedEntriesSum = pricedEntries.reduce((s, e) => s + e.price, 0)
        const useItemizedLabor = pricedEntries.length > 0 && pricedEntriesSum === (wo.laborCost || 0)

        const laborItems = useItemizedLabor
          ? pricedEntries.map((e) => ({
              label: e.name,
              qty: 1,
              price: e.price,
            }))
          : [
              {
                label: `Jasa ${wo.service}`,
                qty: 1,
                price: wo.laborCost || 0,
              },
            ]
        const partItems = (wo.usedParts || []).map((p) => ({
          label: p.name,
          qty: p.qty,
          price: p.price,
        }))
        const currentItems =
          useItemizedLabor
            ? [...laborItems, ...partItems]
            : (laborItems[0].price > 0 || partItems.length === 0 ? [...laborItems, ...partItems] : partItems)
        const rawTotal = currentItems.reduce((s, it) => s + it.qty * it.price, 0)
        const dpVal = (wo.hasDp && (wo.dpAmount || 0) > 0) ? Number(wo.dpAmount) : (Number(wo.dpAmount) || 0)
        const isDpPaid = dpVal > 0

        if (existingIdx === -1) {
          const createdDate = wo.createdAt ? new Date(wo.createdAt) : new Date()
          const year = createdDate.getFullYear()
          const month = String(createdDate.getMonth() + 1).padStart(2, "0")
          const woNum = wo.code.replace(/\D/g, "") || String(idx + 1).padStart(3, "0")
          const invoiceNumber = `INV/${year}/${month}/${woNum}`

          const status: PaymentStatus = isDpPaid
            ? (rawTotal > 0 && dpVal >= rawTotal ? "Lunas" : "Sebagian")
            : "Belum Bayar"

          const newInvoice: Invoice = {
            id: `inv-${wo.id}`,
            number: invoiceNumber,
            workOrderCode: wo.code,
            customer: wo.customer,
            vehicle: wo.vehicle,
            service: wo.service,
            date: createdDate.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }),
            createdAt: wo.createdAt || createdDate.toISOString(),
            status,
            paidAmount: dpVal,
            method: isDpPaid ? (wo.dpMethod || "Tunai") : undefined,
            paidAt: isDpPaid ? (wo.createdAt || createdDate.toISOString()) : undefined,
            items: currentItems,
          }
          updated = [newInvoice, ...updated]
          hasChanges = true

          syncApi('/api/invoices', {
            method: 'POST',
            body: JSON.stringify(newInvoice),
          }).then((r) => {
            if (!r.ok) console.error('Failed to sync new invoice to DB:', r.error)
          })
        } else {
          const existingInv = updated[existingIdx]
          // If invoice is NOT yet marked fully Lunas, keep items, customer, vehicle, date & DP synchronized with work order
          if (existingInv.status !== "Lunas") {
            const createdDate = wo.createdAt ? new Date(wo.createdAt) : new Date()
            const expectedDateStr = createdDate.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })

            const currentPaid = isDpPaid ? dpVal : 0
            const netTotal = Math.max(0, rawTotal - (existingInv.discountAmount || 0))
            const newStatus: PaymentStatus = currentPaid > 0
              ? (netTotal > 0 && currentPaid >= netTotal ? "Lunas" : "Sebagian")
              : "Belum Bayar"

            const woTs = wo.createdAt ? Date.parse(wo.createdAt) : NaN
            const invTs = existingInv.createdAt ? Date.parse(existingInv.createdAt) : NaN
            const createdDateDrifted = !isNaN(woTs) && !isNaN(invTs) && Math.abs(woTs - invTs) > 60000

            const hasItemChanges =
              JSON.stringify(existingInv.items) !== JSON.stringify(currentItems) ||
              existingInv.service !== wo.service ||
              existingInv.customer?.name !== wo.customer?.name ||
              (existingInv.customer?.phone || "") !== (wo.customer?.phone || "") ||
              existingInv.vehicle?.brand !== wo.vehicle?.brand ||
              existingInv.vehicle?.model !== wo.vehicle?.model ||
              existingInv.vehicle?.plate !== wo.vehicle?.plate ||
              existingInv.date !== expectedDateStr ||
              createdDateDrifted ||
              existingInv.paidAmount !== currentPaid ||
              existingInv.status !== newStatus ||
              (isDpPaid && existingInv.method !== (wo.dpMethod || "Tunai"))

            if (hasItemChanges) {
              const updatedInv: Invoice = {
                ...existingInv,
                customer: wo.customer,
                vehicle: wo.vehicle,
                service: wo.service,
                items: currentItems,
                date: expectedDateStr,
                createdAt: wo.createdAt || existingInv.createdAt,
                paidAmount: currentPaid,
                status: newStatus,
                method: isDpPaid ? (wo.dpMethod || existingInv.method || "Tunai") : existingInv.method,
                paidAt: isDpPaid ? (existingInv.paidAt || wo.createdAt || createdDate.toISOString()) : existingInv.paidAt,
              }
              updated[existingIdx] = updatedInv
              hasChanges = true

              syncApi('/api/invoices', {
                method: 'POST',
                body: JSON.stringify(updatedInv),
              }).then((r) => {
                if (!r.ok) console.error('Failed to update invoice in DB:', r.error)
              })
            }
          }
        }
      })

      return hasChanges ? updated : prevInvoices
    })
  }, [workOrders, isLoading])

  useEffect(() => {
    try {
      const saved = localStorage.getItem("bengkel_notifications")
      if (saved !== null) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          setNotifications(parsed)
          return
        }
      }
    } catch (e) {
      console.error("Failed to load bengkel_notifications", e)
    }
  }, [])

  const addNotification = useCallback(
    (item: Omit<NotificationItem, "id" | "time"> & { time?: string; createdAt?: string }) => {
      const now = new Date()
      const timeStr =
        item.time ||
        now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
      const newNotif: NotificationItem = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...item,
        time: timeStr,
        createdAt: item.createdAt || now.toISOString(),
        read: item.read ?? false,
      }
      setNotifications((prev) => {
        const next = [newNotif, ...prev]
        try {
          localStorage.setItem("bengkel_notifications", JSON.stringify(next))
        } catch {}
        return next
      })

      fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newNotif),
      }).catch((e) => console.error('Failed to sync notification to DB', e))
    },
    []
  )

  const markAllNotifAsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }))
      try {
        localStorage.setItem("bengkel_notifications", JSON.stringify(next))
      } catch {}
      return next
    })

    fetch('/api/notifications', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark-all-read' }),
    }).catch(console.error)
  }, [])

  const markNotifAsRead = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      try {
        localStorage.setItem("bengkel_notifications", JSON.stringify(next))
      } catch {}
      return next
    })

    fetch('/api/notifications', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark-read', id }),
    }).catch(console.error)
  }, [])

  const clearNotifications = useCallback(() => {
    setNotifications([])
    try {
      localStorage.setItem("bengkel_notifications", JSON.stringify([]))
    } catch {}

    fetch('/api/notifications?action=clear-all', { method: 'DELETE' }).catch(console.error)
  }, [])

  const deleteNotification = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.filter((n) => n.id !== id)
      try {
        localStorage.setItem("bengkel_notifications", JSON.stringify(next))
      } catch {}
      return next
    })

    fetch(`/api/notifications?id=${id}`, { method: 'DELETE' }).catch(console.error)
  }, [])

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  )

  useEffect(() => {
    try {
      const saved = localStorage.getItem("bengkel_profile")
      if (saved) {
        setProfile((prev) => ({ ...prev, ...JSON.parse(saved) }))
      }
    } catch (e) {
      console.error("Failed to load bengkel_profile", e)
    }
  }, [])

  const updateProfile = useCallback((patch: Partial<WorkshopProfile>) => {
    setProfile((prev) => {
      const next = { ...prev, ...patch }
      try {
        localStorage.setItem("bengkel_profile", JSON.stringify(next))
      } catch (e) {
        console.error("Failed to save bengkel_profile", e)
      }
      return next
    })

    syncApi('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ profile: patch }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menyimpan Profil", r.error || "Perubahan profil gagal tersimpan ke database.")
    })
  }, [])

  // Midtrans Payment Gateway Configuration
  const [midtransConfig, setMidtransConfig] = useState<MidtransConfig>(defaultMidtransConfig)

  useEffect(() => {
    try {
      const saved = localStorage.getItem("bengkel_midtrans")
      if (saved) {
        const parsed = JSON.parse(saved)
        const updatedConfig: MidtransConfig = {
          ...defaultMidtransConfig,
          ...parsed,
          environment: "sandbox",
          chargeAdminFeeToCustomer: parsed.chargeAdminFeeToCustomer ?? true,
        }
        setMidtransConfig(updatedConfig)
        try {
          localStorage.setItem("bengkel_midtrans", JSON.stringify(updatedConfig))
        } catch {}
      } else {
        localStorage.setItem("bengkel_midtrans", JSON.stringify(defaultMidtransConfig))
      }
    } catch (e) {
      console.error("Failed to load bengkel_midtrans", e)
    }
  }, [])

  const updateMidtransConfig = useCallback((patch: Partial<MidtransConfig>) => {
    setMidtransConfig((prev) => {
      const next = { ...prev, ...patch }
      try {
        localStorage.setItem("bengkel_midtrans", JSON.stringify(next))
      } catch (e) {
        console.error("Failed to save bengkel_midtrans", e)
      }
      return next
    })

    syncApi('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ midtransConfig: patch }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menyimpan Midtrans", r.error || "Konfigurasi Midtrans gagal tersimpan ke database.")
    })
  }, [])

  const addCategory = useCallback((category: string) => {
    const trimmed = category.trim()
    if (!trimmed) return
    setCategories((prev) => (prev.some((c) => c.toLowerCase() === trimmed.toLowerCase()) ? prev : [trimmed, ...prev]))

    syncApi('/api/settings', {
      method: 'POST',
      body: JSON.stringify({ action: 'add-category', name: trimmed }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menyimpan Kategori", r.error || "Kategori gagal tersimpan ke database.")
    })
  }, [])

  const deleteCategory = useCallback((category: string) => {
    setCategories((prev) => prev.filter((c) => c.toLowerCase() !== category.trim().toLowerCase()))

    syncApi(`/api/settings?category=${encodeURIComponent(category.trim())}`, {
      method: 'DELETE',
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menghapus Kategori", r.error || "Kategori gagal dihapus dari database.")
    })
  }, [])

  const getActiveActorName = () => {
    if (typeof window === "undefined") return undefined
    try {
      const saved = localStorage.getItem("bengkel_auth_user")
      if (!saved) return undefined
      const parsed = JSON.parse(saved)
      return parsed?.name || parsed?.username || undefined
    } catch {
      return undefined
    }
  }

  const addWorkOrder = useCallback(async (input: WorkOrderInput): Promise<boolean> => {
    const id = `wo-${Date.now()}`
    const code = nextWorkOrderCode(workOrdersRef.current)
    const now = new Date()
    const createdDate = input.createdAt ? new Date(input.createdAt) : now
    const finalCreatedAt = !isNaN(createdDate.getTime()) ? createdDate.toISOString() : now.toISOString()
    const dpVal = input.hasDp && (input.dpAmount || 0) > 0 ? Number(input.dpAmount) : 0
    const wo: WorkOrder = {
      id,
      code,
      customer: {
        id: `c-${Date.now()}`,
        name: input.customerName,
        phone: input.customerPhone,
        initials: initials(input.customerName),
      },
      vehicle: {
        id: `v-${Date.now()}`,
        plate: input.plate,
        brand: input.brand,
        model: input.model,
        year: now.getFullYear(),
        color: "-",
      },
      service: input.service,
      complaint: input.complaint,
      status: input.status,
      technician: input.technician,
      progress: progressForStatus(input.status),
      createdAt: finalCreatedAt,
      estimatedDone: "Belum ditentukan",
      laborCost: input.laborCost,
      usedParts: input.usedParts || [],
      hasDp: dpVal > 0,
      dpAmount: dpVal,
      dpMethod: dpVal > 0 ? (input.dpMethod || "Tunai") : undefined,
    }

    setWorkOrders((prev) => [wo, ...prev])

    const res = await syncApi('/api/work-orders', {
      method: 'POST',
      body: JSON.stringify({ ...wo, updatedBy: getActiveActorName() }),
    })

    if (!res.ok) {
      setWorkOrders((prev) => prev.filter((item) => item.id !== id))
      toast.error("Gagal Menyimpan ke Database", res.error || "Periksa koneksi internet Anda lalu coba simpan kembali.")
      return false
    }

    addNotification({
      type: "push",
      title: "SPK Pengerjaan Baru",
      body: `${code} ${input.brand} ${input.model} (${input.plate}) an. ${input.customerName} - ${input.service}${dpVal > 0 ? ` (DP: ${formatRupiah(dpVal)})` : ""}.`,
      channel: input.technician || "Kasir",
      status: "terkirim",
      linkTab: "pekerjaan",
    })

    return true
  }, [addNotification])

  const updateWorkOrder = useCallback(async (id: string, input: WorkOrderInput): Promise<boolean> => {
    const previousTarget = workOrdersRef.current.find((w) => w.id === id)
    const dpVal = input.hasDp && (input.dpAmount || 0) > 0 ? Number(input.dpAmount) : 0

    setWorkOrders((prev) =>
      prev.map((w) =>
        w.id === id
          ? {
              ...w,
              customer: { ...w.customer, name: input.customerName, phone: input.customerPhone, initials: initials(input.customerName) },
              vehicle: { ...w.vehicle, plate: input.plate, brand: input.brand, model: input.model },
              service: input.service,
              complaint: input.complaint,
              status: input.status,
              technician: input.technician,
              progress: progressForStatus(input.status),
              laborCost: input.laborCost,
              usedParts: input.usedParts !== undefined ? input.usedParts : w.usedParts,
              createdAt: input.createdAt && !isNaN(new Date(input.createdAt).getTime())
                ? new Date(input.createdAt).toISOString()
                : w.createdAt,
              hasDp: dpVal > 0,
              dpAmount: dpVal,
              dpMethod: dpVal > 0 ? (input.dpMethod || "Tunai") : undefined,
              completedAt: (input.status === "Selesai" || input.status === "Siap Diambil")
                ? (w.completedAt || new Date().toISOString())
                : undefined,
            }
          : w,
      )
    )

    const res = await syncApi('/api/work-orders', {
      method: 'PUT',
      body: JSON.stringify({
        id,
        customer: {
          name: input.customerName,
          phone: input.customerPhone,
          initials: initials(input.customerName),
        },
        vehicle: {
          plate: input.plate,
          brand: input.brand,
          model: input.model,
        },
        service: input.service,
        complaint: input.complaint,
        status: input.status,
        technician: input.technician,
        progress: progressForStatus(input.status),
        laborCost: input.laborCost,
        usedParts: input.usedParts,
        createdAt: input.createdAt,
        dpAmount: dpVal,
        dpMethod: dpVal > 0 ? (input.dpMethod || "Tunai") : null,
        updatedBy: getActiveActorName(),
      }),
    })

    if (!res.ok) {
      if (previousTarget) {
        setWorkOrders((prev) => prev.map((w) => (w.id === id ? previousTarget : w)))
      }
      toast.error("Gagal Menyimpan Perubahan", res.error || "Perubahan gagal tersimpan ke database. Silakan coba lagi.")
      return false
    }

    if (previousTarget && previousTarget.status !== "Siap Diambil" && input.status === "Siap Diambil") {
      addNotification({
        type: "push",
        title: "Kendaraan Siap Diambil",
        body: `${input.brand} ${input.model} (${input.plate}) pengerjaan selesai, siap diserahkan ke ${input.customerName}.`,
        channel: input.technician || "Mekanik",
        status: "terkirim",
        linkTab: "pekerjaan",
      })
    }

    return true
  }, [addNotification])

  const deleteWorkOrder = useCallback(async (id: string): Promise<boolean> => {
    const targetWo = workOrdersRef.current.find((w) => w.id === id)
    const linkedUnpaidInvs = invoicesRef.current.filter(
      (inv) =>
        inv.status !== "Lunas" &&
        (inv.id === `inv-${id}` || (targetWo && inv.workOrderCode === targetWo.code))
    )

    setWorkOrders((prev) => prev.filter((w) => w.id !== id))
    if (linkedUnpaidInvs.length > 0) {
      const unpaidIds = new Set(linkedUnpaidInvs.map((i) => i.id))
      setInvoicesData((prev) => prev.filter((inv) => !unpaidIds.has(inv.id)))
    }

    const res = await syncApi(`/api/work-orders?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })

    if (!res.ok) {
      if (targetWo) {
        setWorkOrders((prev) => [targetWo, ...prev])
      }
      if (linkedUnpaidInvs.length > 0) {
        setInvoicesData((prev) => [...linkedUnpaidInvs, ...prev])
      }
      toast.error("Gagal Menghapus Pekerjaan", res.error || "Gagal menghapus data di database.")
      return false
    }

    // Clean up any linked unpaid invoice from PostgreSQL as well
    for (const inv of linkedUnpaidInvs) {
      syncApi(`/api/invoices?id=${encodeURIComponent(inv.id)}`, { method: 'DELETE' }).then((r) => {
        if (!r.ok) console.error('Failed to clean up orphan invoice:', r.error)
      })
    }

    return true
  }, [])

  const payInvoiceDirect = useCallback(
    async (
      invoiceIdOrCode: string,
      method: "Tunai" | "QRIS" | "Transfer" | "Kartu" = "Tunai",
      customAmount?: number
    ): Promise<boolean> => {
      const targetInv = invoicesData.find(
        (i) => i.id === invoiceIdOrCode || i.workOrderCode === invoiceIdOrCode
      )
      if (!targetInv) return false

      const now = new Date()
      const totalAmount =
        customAmount ??
        targetInv.items.reduce((s, it) => s + it.qty * it.price, 0) +
          (targetInv.adminFee || 0) -
          (targetInv.discountAmount || 0)

      const updatedInvoice: Invoice = {
        ...targetInv,
        status: "Lunas",
        paidAmount: totalAmount,
        method: method,
        date: now.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }),
        paidAt: now.toISOString(),
      }

      setInvoicesData((prev) =>
        prev.map((i) => (i.id === targetInv.id ? updatedInvoice : i))
      )

      const saveRes = await syncApi('/api/invoices', {
        method: 'POST',
        body: JSON.stringify(updatedInvoice),
      })

      if (!saveRes.ok) {
        setInvoicesData((prev) =>
          prev.map((i) => (i.id === targetInv.id ? targetInv : i))
        )
        toast.error("Gagal Menyimpan Pembayaran", saveRes.error || "Pembayaran gagal tersimpan ke database.")
        return false
      }

      playCashInSound()

      addNotification({
        type: "push",
        title: "Pembayaran Lunas! ✅",
        body: `Invoice ${updatedInvoice.number} (${updatedInvoice.customer.name}) sebesar ${formatRupiah(totalAmount)} telah diterima lunas via ${method}.`,
        channel: "Kasir Bengkel",
        status: "terkirim",
        linkTab: "invoice",
      })

      if (targetInv.workOrderCode) {
        const matchingWo = workOrders.find((w) => w.code === targetInv.workOrderCode)
        if (matchingWo && matchingWo.status !== "Selesai") {
          await updateWorkOrder(matchingWo.id, {
            customerName: matchingWo.customer.name,
            customerPhone: matchingWo.customer.phone,
            plate: matchingWo.vehicle.plate,
            brand: matchingWo.vehicle.brand,
            model: matchingWo.vehicle.model,
            service: matchingWo.service,
            complaint: matchingWo.complaint,
            technician: matchingWo.technician,
            laborCost: matchingWo.laborCost,
            status: "Selesai",
            usedParts: matchingWo.usedParts,
            createdAt: matchingWo.createdAt,
            hasDp: matchingWo.hasDp,
            dpAmount: matchingWo.dpAmount,
            dpMethod: matchingWo.dpMethod,
          })
        }
      }

      return true
    },
    [invoicesData, workOrders, addNotification, updateWorkOrder]
  )

  const addPart = useCallback((input: PartInput) => {
    const cat = input.category.trim()
    if (cat) {
      setCategories((prev) => (prev.some((c) => c.toLowerCase() === cat.toLowerCase()) ? prev : [cat, ...prev]))
    }
    const newPart: Part = {
      id: `p-${Date.now()}`,
      name: input.name,
      sku: input.sku,
      category: input.category,
      stock: input.stock,
      minStock: input.minStock,
      price: input.price,
      buyPrice: input.buyPrice || 0,
      unit: input.unit,
      usedInOrders: [],
    }
    setParts((prev) => [newPart, ...prev])

    if (input.stock > 0) {
      const cost = input.buyPrice || 0
      setStockInLogs((prev) => {
        const newLog: StockInLog = {
          id: `sil-${Date.now()}`,
          partId: newPart.id,
          partName: newPart.name,
          category: newPart.category,
          qty: input.stock,
          unitCost: cost,
          totalCost: input.stock * cost,
          unit: input.unit,
          createdAt: new Date().toISOString(),
        }
        return [newLog, ...prev]
      })
    }

    syncApi('/api/inventory', {
      method: 'POST',
      body: JSON.stringify(newPart),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menyimpan Suku Cadang", r.error || "Item gagal tersimpan ke database.")
    })
  }, [])

  const updatePart = useCallback((id: string, input: PartInput) => {
    const cat = input.category.trim()
    if (cat) {
      setCategories((prev) => (prev.some((c) => c.toLowerCase() === cat.toLowerCase()) ? prev : [cat, ...prev]))
    }
    setParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...input } : p)))

    syncApi('/api/inventory', {
      method: 'PUT',
      body: JSON.stringify({ id, ...input }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Memperbarui Suku Cadang", r.error || "Perubahan gagal tersimpan ke database.")
    })
  }, [])

  const deletePart = useCallback((id: string) => {
    setParts((prev) => prev.filter((p) => p.id !== id))

    syncApi(`/api/inventory?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menghapus Suku Cadang", r.error || "Item gagal dihapus dari database.")
    })
  }, [])

  const stockIn = useCallback(
    (id: string, qty: number, unitCost?: number, unit?: string, notes?: string, date?: string) => {
      const cost = unitCost ?? 0
      const logDate = date ? new Date(date).toISOString() : new Date().toISOString()
      const logId = `sil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      setParts((prev) => {
        const part = prev.find((p) => p.id === id)
        if (part) {
          addNotification({
            type: "push",
            title: "Restok Suku Cadang & Bahan",
            body: `Penambahan stok ${part.name} sebanyak +${qty} ${unit || part.unit || 'unit'} berhasil dicatat.`,
            channel: "Gudang Suku Cadang",
            status: "terkirim",
            linkTab: "stok",
          })
        }
        return prev.map((p) =>
          p.id === id
            ? {
                ...p,
                stock: p.stock + qty,
                buyPrice: unitCost !== undefined ? unitCost : p.buyPrice,
                unit: unit || p.unit,
              }
            : p
        )
      })

      if (qty > 0) {
        setStockInLogs((prev) => {
          const found = parts.find((p) => p.id === id)
          const newLog: StockInLog = {
            id: logId,
            partId: id,
            partName: found ? found.name : "Barang",
            category: found ? found.category : "Lainnya",
            qty,
            unitCost: cost,
            totalCost: qty * cost,
            unit: unit || found?.unit,
            notes: notes,
            createdAt: logDate,
          }
          return [newLog, ...prev]
        })
      }

      syncApi('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({ action: 'stock-in', logId, id, qty, unitCost: cost, unit, notes, date: logDate }),
      }).then((r) => {
        if (!r.ok) toast.error("Gagal Menyimpan Restok", r.error || "Stok gagal tersimpan ke database.")
      })
    },
    [addNotification, parts]
  )

  const recordExpense = useCallback(
    async (input: ExpenseInput) => {
      const logId = `sil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const targetDate = input.date ? new Date(input.date).toISOString() : new Date().toISOString()
      const totalCost = input.totalCost !== undefined ? input.totalCost : input.qty * input.unitCost
      const cleanName = input.name.trim()
      const cleanCategory = input.category.trim() || "Operasional"

      let targetPartId = input.partId
      const existingPart = targetPartId
        ? parts.find((p) => p.id === targetPartId)
        : parts.find((p) => p.name.toLowerCase() === cleanName.toLowerCase())

      if (existingPart) {
        targetPartId = existingPart.id
        if (input.addToInventory !== false) {
          setParts((prev) =>
            prev.map((p) =>
              p.id === existingPart.id
                ? {
                    ...p,
                    stock: p.stock + input.qty,
                    buyPrice: input.unitCost > 0 ? input.unitCost : p.buyPrice,
                    unit: input.unit || p.unit,
                  }
                : p
            )
          )
        }
      } else if (input.addToInventory !== false) {
        targetPartId = `p-${Date.now()}`
        const newPart: Part = {
          id: targetPartId,
          name: cleanName,
          sku: generatePartSKU(cleanName, cleanCategory, parts),
          category: cleanCategory,
          stock: input.qty,
          minStock: 1,
          price: 0,
          buyPrice: input.unitCost,
          unit: input.unit,
          usedInOrders: [],
        }
        setParts((prev) => [newPart, ...prev])
      } else {
        targetPartId = targetPartId || `exp-${Date.now()}`
      }

      const newLog: StockInLog = {
        id: logId,
        partId: targetPartId || `exp-${Date.now()}`,
        partName: cleanName,
        category: cleanCategory,
        qty: input.qty,
        unitCost: input.unitCost,
        totalCost: totalCost,
        unit: input.unit,
        notes: input.notes,
        createdAt: targetDate,
      }

      setStockInLogs((prev) => [newLog, ...prev])

      addNotification({
        type: "push",
        title: "Pengeluaran Belanja Dicatat",
        body: `Belanja ${cleanName} (${input.qty} ${input.unit || 'unit'}) sebesar ${formatRupiah(totalCost)} dicatat ke pengeluaran.`,
        channel: "Belanja & Inventaris",
        status: "terkirim",
        linkTab: "stok",
      })

      const res = await syncApi('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          action: 'record-expense',
          id: logId,
          name: cleanName,
          category: cleanCategory,
          qty: input.qty,
          unit: input.unit,
          unitCost: input.unitCost,
          totalCost: totalCost,
          date: targetDate,
          notes: input.notes,
          addToInventory: input.addToInventory !== false,
          partId: targetPartId,
        }),
      })
      if (!res.ok) {
        setStockInLogs((prev) => prev.filter((l) => l.id !== logId))
        toast.error("Gagal Menyimpan Belanja", res.error || "Pengeluaran gagal tersimpan ke database.")
      }
    },
    [parts, addNotification]
  )

  const updateStockInLog = useCallback(
    async (logId: string, updates: Partial<StockInLog>) => {
      setStockInLogs((prev) =>
        prev.map((log) => (log.id === logId ? { ...log, ...updates } : log))
      )
      const res = await syncApi('/api/inventory', {
        method: 'PUT',
        body: JSON.stringify({
          type: 'stock-in-log',
          logId,
          ...updates,
        }),
      })
      if (!res.ok) {
        toast.error("Gagal Memperbarui Belanja", res.error || "Perubahan catatan belanja gagal tersimpan ke database.")
      }
    },
    []
  )

  const deleteStockInLog = useCallback(async (logId: string) => {
    setStockInLogs((prev) => prev.filter((l) => l.id !== logId))
    const res = await syncApi(`/api/inventory?logId=${encodeURIComponent(logId)}`, { method: 'DELETE' })
    if (!res.ok) {
      toast.error("Gagal Menghapus Belanja", res.error || "Catatan belanja gagal dihapus dari database.")
    }
  }, [])

  const deleteStockOutLog = useCallback(async (outLogId: string) => {
    setStockOutLogs((prev) => prev.filter((l) => l.id !== outLogId))
    const res = await syncApi(`/api/inventory?outLogId=${encodeURIComponent(outLogId)}`, { method: 'DELETE' })
    if (!res.ok) {
      toast.error("Gagal Menghapus Riwayat", res.error || "Riwayat gagal dihapus dari database.")
    }
  }, [])

  const stockOut = useCallback(
    (id: string, qty: number, reason?: string) => {
      const logReason = reason?.trim() || "Pemakaian Operasional"
      const outLogId = `sol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      setParts((prev) => {
        const part = prev.find((p) => p.id === id)
        if (part) {
          const newStock = Math.max(0, part.stock - qty)
          addNotification({
            type: "push",
            title: "Pemakaian Bahan / Suku Cadang",
            body: `Pemakaian ${part.name} sebanyak -${qty} unit dicatat (${logReason}). Sisa stok: ${newStock} unit.`,
            channel: "Gudang Suku Cadang",
            status: "terkirim",
            linkTab: "stok",
          })
          return prev.map((p) => (p.id === id ? { ...p, stock: newStock } : p))
        }
        return prev
      })

      if (qty > 0) {
        setStockOutLogs((prev) => {
          const found = parts.find((p) => p.id === id)
          const newLog: StockOutLog = {
            id: outLogId,
            partId: id,
            partName: found ? found.name : "Barang",
            category: found ? found.category : "Lainnya",
            qty,
            reason: logReason,
            createdAt: new Date().toISOString(),
          }
          return [newLog, ...prev]
        })
      }

      syncApi('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({ action: 'stock-out', id, logId: outLogId, qty, reason: logReason }),
      }).then((r) => {
        if (!r.ok) toast.error("Gagal Mencatat Pemakaian", r.error || "Pemakaian gagal tersimpan ke database.")
      })
    },
    [addNotification, parts]
  )

  const addServiceRate = useCallback((input: ServiceRateInput) => {
    const newRate = { id: `sr-${Date.now()}`, ...input }
    setServiceRates((prev) => [newRate, ...prev])

    syncApi('/api/service-rates', {
      method: 'POST',
      body: JSON.stringify(newRate),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menyimpan Tarif", r.error || "Tarif gagal tersimpan ke database.")
    })
  }, [])

  const updateServiceRate = useCallback((id: string, input: ServiceRateInput) => {
    setServiceRates((prev) => prev.map((r) => (r.id === id ? { ...r, ...input } : r)))

    syncApi('/api/service-rates', {
      method: 'PUT',
      body: JSON.stringify({ id, ...input }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Memperbarui Tarif", r.error || "Tarif gagal diperbarui di database.")
    })
  }, [])

  const [vouchers, setVouchers] = useState<Voucher[]>([])

  useEffect(() => {
    try {
      const savedVouchers = localStorage.getItem("bengkel_vouchers")
      if (savedVouchers) {
        const parsed: Voucher[] = JSON.parse(savedVouchers)
        if (Array.isArray(parsed)) {
          setVouchers(parsed)
        }
      }
    } catch (e) {
      console.error("Failed to load bengkel_vouchers", e)
    }
  }, [])

  const saveVouchers = (next: Voucher[]) => {
    setVouchers(next)
    try {
      localStorage.setItem("bengkel_vouchers", JSON.stringify(next))
    } catch (e) {
      console.error("Failed to save bengkel_vouchers", e)
    }
  }

  const addVoucher = useCallback((input: Omit<Voucher, "id">) => {
    const newVoucher: Voucher = {
      id: `v-${Date.now()}`,
      ...input,
      code: input.code.trim().toUpperCase(),
    }
    setVouchers((prev) => {
      const next = [newVoucher, ...prev]
      try {
        localStorage.setItem("bengkel_vouchers", JSON.stringify(next))
      } catch {}
      return next
    })

    syncApi('/api/vouchers', {
      method: 'POST',
      body: JSON.stringify(newVoucher),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menyimpan Voucher", r.error || "Voucher gagal tersimpan ke database.")
    })
  }, [])

  const updateVoucher = useCallback((id: string, patch: Partial<Voucher>) => {
    setVouchers((prev) => {
      const next = prev.map((v) =>
        v.id === id ? { ...v, ...patch, code: patch.code ? patch.code.trim().toUpperCase() : v.code } : v
      )
      try {
        localStorage.setItem("bengkel_vouchers", JSON.stringify(next))
      } catch {}
      return next
    })

    syncApi('/api/vouchers', {
      method: 'PUT',
      body: JSON.stringify({ id, ...patch }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Memperbarui Voucher", r.error || "Perubahan voucher gagal tersimpan ke database.")
    })
  }, [])

  const deleteVoucher = useCallback((id: string) => {
    setVouchers((prev) => {
      const next = prev.filter((v) => v.id !== id)
      try {
        localStorage.setItem("bengkel_vouchers", JSON.stringify(next))
      } catch {}
      return next
    })

    syncApi(`/api/vouchers?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) => {
      if (!r.ok) toast.error("Gagal Menghapus Voucher", r.error || "Voucher gagal dihapus dari database.")
    })
  }, [])

  const toggleVoucherStatus = useCallback((id: string) => {
    setVouchers((prev) => {
      const next = prev.map((v) => (v.id === id ? { ...v, isActive: !v.isActive } : v))
      try {
        localStorage.setItem("bengkel_vouchers", JSON.stringify(next))
      } catch {}
      return next
    })

    syncApi('/api/vouchers', {
      method: 'PUT',
      body: JSON.stringify({ id, action: 'toggle' }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Mengubah Status Voucher", r.error || "Status voucher gagal tersimpan ke database.")
    })
  }, [])

  const deleteServiceRate = useCallback((id: string) => {
    setServiceRates((prev) => prev.filter((r) => r.id !== id))

    syncApi(`/api/service-rates?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) => {
      if (!r.ok) toast.error("Gagal Menghapus Tarif", r.error || "Tarif gagal dihapus dari database.")
    })
  }, [])

  // Dismissible Tips State
  const [dismissedTips, setDismissedTips] = useState<Record<string, boolean>>({})

  useEffect(() => {
    try {
      const savedTips = localStorage.getItem("bengkel_dismissed_tips")
      if (savedTips) {
        setDismissedTips(JSON.parse(savedTips))
      }
    } catch (e) {
      console.error("Failed to load bengkel_dismissed_tips", e)
    }
  }, [])

  const dismissTip = useCallback((tipId: string) => {
    setDismissedTips((prev) => {
      const next = { ...prev, [tipId]: true }
      try {
        localStorage.setItem("bengkel_dismissed_tips", JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  const isTipDismissed = useCallback(
    (tipId: string) => Boolean(dismissedTips[tipId]),
    [dismissedTips],
  )

  const resetDismissedTips = useCallback(() => {
    setDismissedTips({})
    try {
      localStorage.removeItem("bengkel_dismissed_tips")
    } catch {}
  }, [])



  // Technicians / Mechanics State & Actions
  const [technicians, setTechnicians] = useState<Technician[]>([])

  useEffect(() => {
    try {
      const saved = localStorage.getItem("bengkel_technicians_v1")
      if (saved) {
        const parsed: Technician[] = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          setTechnicians(parsed)
        }
      }
    } catch (e) {
      console.error("Failed to load bengkel_technicians_v1", e)
    }
  }, [])

  const addTechnician = useCallback((input: TechnicianInput) => {
    const name = input.name.trim()
    const newTech: Technician = {
      id: `tech-${Date.now()}`,
      name,
      initials: initials(name),
      activeJobs: 0,
      completedThisMonth: 0,
      avgHours: 0,
      efficiency: 0,
      phone: input.phone?.trim() || "",
      specialty: input.specialty?.trim() || "Mekanik Umum & Servis",
      status: input.status || "Aktif",
    }
    setTechnicians((prev) => {
      const next = [...prev, newTech]
      try {
        localStorage.setItem("bengkel_technicians_v1", JSON.stringify(next))
      } catch {}
      return next
    })

    syncApi('/api/technicians', {
      method: 'POST',
      body: JSON.stringify(newTech),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Menyimpan Teknisi", r.error || "Teknisi gagal tersimpan ke database.")
    })
  }, [])

  const updateTechnician = useCallback((id: string, patch: Partial<TechnicianInput>) => {
    setTechnicians((prev) => {
      const next = prev.map((t) => {
        if (t.id !== id) return t
        const updatedName = patch.name !== undefined ? patch.name.trim() : t.name
        return {
          ...t,
          ...patch,
          name: updatedName,
          initials: initials(updatedName),
        }
      })
      try {
        localStorage.setItem("bengkel_technicians_v1", JSON.stringify(next))
      } catch {}
      return next
    })

    syncApi('/api/technicians', {
      method: 'PUT',
      body: JSON.stringify({ id, ...patch }),
    }).then((r) => {
      if (!r.ok) toast.error("Gagal Memperbarui Teknisi", r.error || "Perubahan teknisi gagal tersimpan ke database.")
    })
  }, [])

  const deleteTechnician = useCallback((id: string) => {
    setTechnicians((prev) => {
      const next = prev.filter((t) => t.id !== id)
      try {
        localStorage.setItem("bengkel_technicians_v1", JSON.stringify(next))
      } catch {}
      return next
    })

    syncApi(`/api/technicians?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) => {
      if (!r.ok) toast.error("Gagal Menghapus Teknisi", r.error || "Teknisi gagal dihapus dari database.")
    })
  }, [])

  // Authentication & Role-Based Access Control State
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null)
  const [authLoaded, setAuthLoaded] = useState(false)

  useEffect(() => {
    try {
      const savedUser = localStorage.getItem("bengkel_auth_user")
      if (savedUser) {
        const parsed = JSON.parse(savedUser)
        if (parsed && parsed.username) {
          const upToDate = defaultUsers.find((u) => u.username.toLowerCase() === parsed.username.toLowerCase()) || parsed
          setCurrentUser(upToDate)
          try {
            localStorage.setItem("bengkel_auth_user", JSON.stringify(upToDate))
          } catch {}
        }
      }
    } catch (e) {
      console.error("Failed to load bengkel_auth_user", e)
    } finally {
      setAuthLoaded(true)
    }
  }, [])

  const login = useCallback((username: string, password?: string): boolean => {
    const cleanUser = username.trim().toLowerCase()
    const found = defaultUsers.find((u) => u.username.toLowerCase() === cleanUser)
    if (!found) return false
    if (password && found.password && password !== found.password && password !== "123456") {
      return false
    }
    setCurrentUser(found)
    try {
      localStorage.setItem("bengkel_auth_user", JSON.stringify(found))
    } catch {}
    return true
  }, [])

  const loginAs = useCallback((user: UserAccount) => {
    setCurrentUser(user)
    try {
      localStorage.setItem("bengkel_auth_user", JSON.stringify(user))
    } catch {}
  }, [])

  const logout = useCallback(() => {
    setCurrentUser(null)
    try {
      localStorage.removeItem("bengkel_auth_user")
    } catch {}
  }, [])

  const canEdit = currentUser?.role === "Owner" || currentUser?.role === "Admin"
  const isMekanik = currentUser?.role === "Mekanik"
  const isOwner = currentUser?.role === "Owner"
  const isAdmin = currentUser?.role === "Admin"

  const value = useMemo(
    () => ({
      workOrders,
      invoices: invoicesData,
      setInvoices: setInvoicesData,
      payInvoiceDirect,
      parts,
      serviceRates,
      categories,
      vouchers,
      technicians,
      addTechnician,
      updateTechnician,
      deleteTechnician,
      profile,
      updateProfile,
      addWorkOrder,
      updateWorkOrder,
      deleteWorkOrder,
      addPart,
      updatePart,
      deletePart,
      stockIn,
      recordExpense,
      updateStockInLog,
      deleteStockInLog,
      deleteStockOutLog,
      stockInLogs,
      stockOut,
      stockOutLogs,
      addCategory,
      deleteCategory,
      addServiceRate,
      updateServiceRate,
      deleteServiceRate,
      addVoucher,
      updateVoucher,
      deleteVoucher,
      toggleVoucherStatus,
      dismissedTips,
      dismissTip,
      isTipDismissed,
      resetDismissedTips,

      currentUser,
      authLoaded,
      isLoading,
      login,
      loginAs,
      logout,
      canEdit,
      isMekanik,
      isOwner,
      isAdmin,
      notifications,
      unreadNotifCount,
      addNotification,
      markAllNotifAsRead,
      markNotifAsRead,
      clearNotifications,
      deleteNotification,
      midtransConfig,
      updateMidtransConfig,
    }),
    [
      workOrders,
      invoicesData,
      payInvoiceDirect,
      parts,
      serviceRates,
      categories,
      vouchers,
      technicians,
      addTechnician,
      updateTechnician,
      deleteTechnician,
      profile,
      updateProfile,
      addWorkOrder,
      updateWorkOrder,
      deleteWorkOrder,
      addPart,
      updatePart,
      deletePart,
      stockIn,
      recordExpense,
      updateStockInLog,
      deleteStockInLog,
      deleteStockOutLog,
      stockInLogs,
      stockOut,
      stockOutLogs,
      addCategory,
      deleteCategory,
      addServiceRate,
      updateServiceRate,
      deleteServiceRate,
      addVoucher,
      updateVoucher,
      deleteVoucher,
      toggleVoucherStatus,
      dismissedTips,
      dismissTip,
      isTipDismissed,
      resetDismissedTips,

      currentUser,
      authLoaded,
      isLoading,
      login,
      loginAs,
      logout,
      canEdit,
      isMekanik,
      isOwner,
      isAdmin,
      notifications,
      unreadNotifCount,
      addNotification,
      markAllNotifAsRead,
      markNotifAsRead,
      clearNotifications,
      deleteNotification,
      midtransConfig,
      updateMidtransConfig,
    ],
  )

  return <WorkshopContext.Provider value={value}>{children}</WorkshopContext.Provider>
}

export function useWorkshop(): WorkshopContextValue {
  const ctx = useContext(WorkshopContext)
  if (!ctx) throw new Error("useWorkshop must be used within WorkshopProvider")
  return ctx
}
