"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  Banknote,
  CheckCircle2,
  CreditCard,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { printReceiptWindow, escapeHtml } from "@/lib/print";
import { normalizeCupName } from "@/lib/cup-names";
import { createOrderAction } from "@/actions/orders";
import type { ActionResult } from "@/lib/actions";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Product = {
  id: string;
  name: string;
  sellingPrice: number;
  costPrice: number;
  currentStock: number;
  categoryId: string | null;
  imageUrl: string | null;
  largePrice: number | null;
  soldOut: boolean;
};
type Category = { id: string; name: string };
type CartItem = { key: string; productId: string; name: string; size: string; quantity: number; unitPrice: number; costPrice: number; instructions: string };

const payments = [
  { v: "CASH", label: "Cash", Icon: Banknote },
  { v: "CARD", label: "Card", Icon: CreditCard },
  { v: "BANK_TRANSFER", label: "Transfer", Icon: ArrowLeftRight },
];

type CupHistoryEntry = { count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string };

type PhoneHistoryEntry = { name: string; count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string };

export function NewOrderClient({
  products,
  categories,
  canAuthorize,
  drinksSoldToday,
  staffName,
  cupHistory,
  phoneHistory,
  eventAssignment,
  discountOptions,
  paymentMethods: enabledPaymentMethods,
  cardFeePercent = 2.5,
}: {
  products: Product[];
  categories: Category[];
  canAuthorize: boolean;
  drinksSoldToday: number;
  staffName: string;
  cupHistory: Record<string, CupHistoryEntry>;
  phoneHistory: Record<string, PhoneHistoryEntry>;
  eventAssignment: { activeLabel: string | null; closedLabel: string | null; dayId?: string | null };
  discountOptions: number[];
  paymentMethods: string[];
  cardFeePercent?: number;
}) {
  const router = useRouter();
  const [productList, setProductList] = useState(products);
  const [categoryList, setCategoryList] = useState(categories);
  const [cupHistoryState, setCupHistory] = useState(cupHistory);
  const [phoneHistoryState, setPhoneHistory] = useState(phoneHistory);
  const [drinksToday, setDrinksToday] = useState(drinksSoldToday);
  const [discountOptionsState, setDiscountOptions] = useState(discountOptions);
  const [enabledPaymentsState, setEnabledPayments] = useState(enabledPaymentMethods);
  const [assignment, setAssignment] = useState(eventAssignment);
  const [cardFeePct, setCardFeePct] = useState(cardFeePercent);
  const visiblePayments = payments.filter((p) => enabledPaymentsState.includes(p.v));
  const [online, setOnline] = useState(true);
  const [selectedCat, setSelectedCat] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [receiptConfirmed, setReceiptConfirmed] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [discountMode, setDiscountMode] = useState<"amount" | "percent">("percent");
  const [submitting, setSubmitting] = useState(false);
  const [isComplimentary, setIsComplimentary] = useState(false);
  const [editingInstructions, setEditingInstructions] = useState<string | null>(null);
  const [cupName, setCupName] = useState("");
  const [cupError, setCupError] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [removed, setRemoved] = useState<{ item: CartItem; index: number } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [adjustmentOpen, setAdjustmentOpen] = useState(false);
  const [adjustPercent, setAdjustPercent] = useState(25);
  const [adjustReason, setAdjustReason] = useState("");
  const submitLock = useRef(false);
  const submitOperationId = useRef<string | null>(null);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  // When offline, hydrate from the last cached staff snapshot so menu, sold-out
  // flags, discounts, cup/phone history and event labels stay up to date.
  useEffect(() => {
    if (navigator.onLine) return;
    let active = true;
    (async () => {
      try {
        const store = await import("@/lib/offline/store");
        const snap = await store.getCachedStaffSnapshot();
        if (!active || !snap) return;
        setProductList(snap.products.map((p) => ({
          id: p.id,
          name: p.name,
          sellingPrice: p.sellingPrice,
          largePrice: p.largePrice,
          costPrice: canAuthorize ? p.costPrice : 0,
          currentStock: p.currentStock,
          categoryId: p.categoryId,
          imageUrl: p.imageUrl,
          soldOut: p.status !== "ACTIVE",
        })));
        setCategoryList(snap.categories);
        setCupHistory(snap.cupHistory as Record<string, CupHistoryEntry>);
        setPhoneHistory(snap.phoneHistory as Record<string, PhoneHistoryEntry>);
        setDiscountOptions(snap.settings.discountOptions);
        setEnabledPayments(snap.settings.paymentMethods);
        setCardFeePct(snap.settings.cardFeePercent);
        setAssignment((prev) => ({ ...prev, ...snap.eventAssignment }));
      } catch {}
    })();
    return () => { active = false; };
  }, [canAuthorize]);

  const filtered = productList.filter((p) => {
    const matchesCat = selectedCat === "all" || p.categoryId === selectedCat;
    const matchesQuery = p.name.toLowerCase().includes(query.toLowerCase());
    return matchesCat && matchesQuery;
  });

  const addToCart = (p: Product, size: "Regular" | "Large") => {
    if (p.soldOut) {
      toast.error("Sold out. Ask the owner to restore it.");
      return;
    }
    const unitPrice = size === "Large" && p.largePrice != null ? p.largePrice : p.sellingPrice;
    const key = p.id + "::" + size;
    setRemoved(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) return prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { key, productId: p.id, name: size === "Large" ? p.name + " (Large)" : p.name, size, quantity: 1, unitPrice, costPrice: p.costPrice, instructions: "" }];
    });
  };

  const updateQty = (key: string, delta: number) => {
    setRemoved(null);
    if (delta < 0) {
      const idx = cart.findIndex((i) => i.key === key);
      if (idx >= 0 && cart[idx].quantity === 1) {
        setRemoved({ item: cart[idx], index: idx });
        setCart((prev) => prev.filter((i) => i.key !== key));
        return;
      }
    }
    setCart((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + delta } : i)).filter((i) => i.quantity > 0));
  };

  const updateInstructions = (key: string, instructions: string) => setCart((prev) => prev.map((i) => (i.key === key ? { ...i, instructions } : i)));
  const removeFromCart = (key: string) => {
    const idx = cart.findIndex((i) => i.key === key);
    if (idx >= 0) setRemoved({ item: cart[idx], index: idx });
    setCart((prev) => prev.filter((i) => i.key !== key));
  };
  const undoRemove = () => {
    if (!removed) return;
    setCart((prev) => {
      const next = [...prev];
      next.splice(Math.min(removed.index, next.length), 0, removed.item);
      return next;
    });
    setRemoved(null);
  };
  const clearCart = () => {
    setCart([]);
    setRemoved(null);
    setConfirmClear(false);
  };

  const subtotal = cart.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const cardFee = paymentMethod === "CARD" && !isComplimentary ? Math.round(subtotal * cardFeePct / 100 * 100) / 100 : 0;
  const discountAmount = isComplimentary
    ? subtotal
    : discountMode === "percent"
      ? Math.min(subtotal, Math.round((subtotal * Math.max(0, Math.min(100, discount)) / 100) * 100) / 100)
      : Math.max(0, Math.min(subtotal, discount));
  const total = isComplimentary ? 0 : Math.max(0, subtotal - discountAmount + cardFee);
  const change = paymentMethod === "CASH" && !isComplimentary ? Math.max(0, cashReceived - total) : 0;
  const shortfall = paymentMethod === "CASH" && !isComplimentary && cashReceived > 0 && cashReceived < total;
  const totalUnits = cart.reduce((s, i) => s + i.quantity, 0);
  const canSave = !submitting && cart.length > 0 && !shortfall
    && (isComplimentary || paymentMethod !== "CASH" || cashReceived >= total)
    && (isComplimentary || paymentMethod === "CASH" || receiptConfirmed);

  const togglePreset = (pct: number) => {
    if (discountMode === "percent" && discount === pct) {
      setDiscount(0);
      setAdjustReason("");
    } else {
      setDiscountMode("percent");
      setDiscount(pct);
      setAdjustReason("");
    }
  };

  const applyAdjustment = () => {
    setAdjustPercent(25);
    setAdjustReason("");
    setAdjustmentOpen(true);
  };

  const sendAdjustment = async () => {
    const pct = Number(adjustPercent);
    if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) {
      toast.error("Enter a percentage between 1 and 99");
      return;
    }
    if (pct > 20 && !adjustReason.trim()) {
      toast.error("A reason is required for discounts above 20%");
      return;
    }
    if (pct > 20 && !canAuthorize) {
      toast.error("Discounts above 20% require an owner to approve and complete this sale.");
      return;
    }
    setDiscountMode("percent");
    setDiscount(pct);
    setAdjustmentOpen(false);
    toast.success(`Discount ${pct}% applied`);
  };

  const submit = async () => {
    if (!cart.length) { toast.error("Add at least one item to the order"); return; }
    if (submitLock.current) return;
    const name = cupName.trim();
    if (!name) { setCupError("Enter a name for the cup"); return; }
    if (name.length > 40 || !/^[\p{L}\p{N}\s'._-]+$/u.test(name)) { setCupError("Use a short printable name"); return; }
    if (shortfall) { toast.error("Cash received is less than total"); return; }
    submitLock.current = true;
    setSubmitting(true);
    const form = new FormData();
    form.append("discount", String(discountAmount));
    const effectivePercent = discountMode === "percent" ? discount : (subtotal ? discountAmount / subtotal * 100 : 0);
    const reason = effectivePercent > 20 ? adjustReason.trim() : "";
    if (effectivePercent > 20 && !reason) {
      submitLock.current = false;
      setSubmitting(false);
      toast.error("A reason is required for discounts above 20%");
      return;
    }
    form.append("discountPercent", String(effectivePercent));
    form.append("discountReason", reason);
    form.append("customerName", name);
    form.append("customerPhone", customerPhone.trim());
    form.append("paymentMethod", isComplimentary ? "OTHER" : paymentMethod);
    form.append("amountPaid", isComplimentary ? "0" : String(paymentMethod === "CASH" ? cashReceived : total));
    form.append("receiptConfirmed", String(receiptConfirmed));
    form.append("paymentStatus", "PAID");
    form.append("status", "COMPLETED");
    form.append("orderType", "DINE_IN");
    form.append("isComplimentary", String(isComplimentary));
    form.append("source", "WALK_IN");
    const notes = [
      "Cup: " + name,
      reason ? "Discount reason: " + reason : "",
    ].filter(Boolean).join(" | ");
    form.append("notes", notes);
    for (const item of cart) {
      form.append("itemName", item.name);
      form.append("itemQty", String(item.quantity));
      form.append("itemPrice", String(item.unitPrice));
      form.append("itemCost", String(item.costPrice));
      form.append("itemProductId", item.productId);
      form.append("itemInstructions", item.instructions);
    }
    const payload = {
      customerId: null,
      customerName: name,
      customerPhone: customerPhone.trim() || null,
      cupName: name,
      staffName,
      eventDayId: assignment.dayId ?? null,
      discount: discountAmount,
      paymentMethod: isComplimentary ? "OTHER" : paymentMethod,
      amountPaid: isComplimentary ? 0 : (paymentMethod === "CASH" ? cashReceived : total),
      receiptConfirmed,
      paymentStatus: "PAID",
      status: "COMPLETED",
      orderType: "DINE_IN",
      isComplimentary,
      source: "WALK_IN",
      notes,
      items: cart.map((item) => ({
        productId: item.productId,
        productName: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        costPrice: item.costPrice,
        instructions: item.instructions,
      })),
    };
    const operationContent = JSON.stringify(payload);
    let operationId = submitOperationId.current;
    if (!operationId && typeof window !== "undefined") {
      try {
        const saved = JSON.parse(sessionStorage.getItem("ith:pending-sale-operation") || "null") as { id?: string; content?: string } | null;
        if (saved?.id && saved.content === operationContent) operationId = saved.id;
      } catch {
        // Ignore corrupt or unavailable browser storage; a new ID is generated below.
      }
    }
    operationId ??= typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : null;
    if (!operationId) {
      submitLock.current = false;
      setSubmitting(false);
      toast.error("Secure operation IDs are unavailable on this device. Connect to a secure browser and retry.");
      return;
    }
    submitOperationId.current = operationId;
    try {
      sessionStorage.setItem("ith:pending-sale-operation", JSON.stringify({ id: operationId, content: operationContent }));
    } catch {
      // The in-memory ref still protects retries during this page lifetime.
    }
    form.append("operationId", operationId);

    const finish = () => {
      setCart([]);
      setRemoved(null);
      setCupName("");
      setCupError("");
      setCustomerPhone("");
      setDiscount(0);
      setAdjustReason("");
      setCashReceived(0);
      setIsComplimentary(false);
      setReceiptConfirmed(false);
      submitOperationId.current = null;
      try { sessionStorage.removeItem("ith:pending-sale-operation"); } catch {}
      setDrinksToday((v) => v + totalUnits);
    };

    const saveOffline = async () => {
      try {
        const store = await import("@/lib/offline/store");
        const snapshot = await store.getCachedStaffSnapshot();
        const pending = await store.getAllOutboxOrders();
        const lastMatch = /^#(\d+)$/.exec(snapshot?.lastOrderNumber ?? "");
        const nextNum = Math.max(1, (lastMatch ? Number(lastMatch[1]) : 0) + pending.filter((o) => !o.synced).length + 1);
        const orderNumber = `#${nextNum}`;
        const createdAt = new Date().toISOString();
        const saved = await store.queueOrder({
          localId: operationId,
          orderNumber,
          createdAt,
          payload,
        });
        const cupKey = normalizeCupName(name);
        if (cupKey) {
          setCupHistory((prev) => ({ ...prev, [cupKey]: { count: (prev[cupKey]?.count ?? 0) + 1, lastDate: createdAt, lastOrderNumber: orderNumber, lastOrderId: saved.localId } }));
        }
        const phoneKey = customerPhone.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
        if (phoneKey.length >= 7) {
          setPhoneHistory((prev) => ({ ...prev, [phoneKey]: { name, count: (prev[phoneKey]?.count ?? 0) + 1, lastDate: createdAt, lastOrderNumber: orderNumber, lastOrderId: saved.localId } }));
        }
        const printed = printOrder({
          orderNumber,
          dateTime: new Date().toLocaleString("en-PK", { timeZone: "Asia/Karachi" }),
          cashier: staffName,
          cupName: name,
          cart,
          subtotal,
          discountAmount,
          cardFee,
          total,
          paymentMethod,
          change,
          isComplimentary,
        });
        if (!printed) toast.error("Print window blocked — allow popups, or print from Recent orders.");
        toast.success(`Saved offline as ${orderNumber}. Will sync automatically when internet returns.`);
        finish();
        window.dispatchEvent(new Event("ith:sync-request"));
      } catch (e: unknown) {
        toast.error("Could not save this order on this device: " + (e instanceof Error ? e.message : "storage error"));
      }
    };

    if (!online || !navigator.onLine) {
      await saveOffline();
      setSubmitting(false);
      submitLock.current = false;
      return;
    }

    let res: ActionResult;
    try {
      res = await createOrderAction(null, form);
    } catch {
      await saveOffline();
      setSubmitting(false);
      submitLock.current = false;
      return;
    }
    setSubmitting(false);
    submitLock.current = false;
    if (res.ok) {
      const order = res.data as { id: string; orderNumber?: string; amountPaid?: number };
      const printed = printOrder({
        orderNumber: String(order.orderNumber ?? ""),
        dateTime: new Date().toLocaleString("en-PK", { timeZone: "Asia/Karachi" }),
        cashier: staffName,
        cupName: name,
        cart,
        subtotal,
        discountAmount,
        cardFee,
        total,
        paymentMethod,
        change,
        isComplimentary,
      });
      if (!printed) toast.error("Print window blocked — allow popups, or open the order and click Receipt.");
      toast.success(isComplimentary ? "Complimentary order recorded" : "Sale saved. Ready to print.");
      finish();
      router.push("/orders/" + order.id);
      router.refresh();
    } else {
      // Server rejected for a business reason (not a network problem): do not silently queue.
      submitOperationId.current = null;
      try { sessionStorage.removeItem("ith:pending-sale-operation"); } catch {}
      toast.error("Not saved. Check storage and retry. " + (res.error ?? ""));
    }
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <section className="min-w-0 flex-1">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.034em] text-[#31211a]">New order</h1>
          <div className="flex items-center gap-2 text-xs text-[#70584c]">
            <span>Drinks sold today <strong className="tabular-nums text-[#31211a]">{drinksToday}</strong></span>
            {!online && (
              <span className="rounded-full border border-[#f0c2aa] bg-[#fde8e3] px-2.5 py-1 font-medium text-[#992f27]">This device · Offline</span>
            )}
          </div>
        </div>

        <div className="mb-2 flex h-10 items-center gap-2 rounded-[8px] border border-[#d8b7a3] bg-[#fffbf7] px-3 focus-within:border-[#a83f21]">
          <Search className="h-4 w-4 shrink-0 text-[#806a5f]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search drinks..."
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-[#31211a] placeholder:text-[#806a5f] focus:outline-none"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="rounded p-0.5 text-[#806a5f] hover:bg-[#fbe7d8]">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          <CategoryChip active={selectedCat === "all"} onClick={() => setSelectedCat("all")}>All</CategoryChip>
          {categoryList.map((c) => (
            <CategoryChip key={c.id} active={selectedCat === c.id} onClick={() => setSelectedCat(c.id)}>{c.name}</CategoryChip>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {filtered.map((p) => (
            <div key={p.id} className="overflow-hidden rounded-[12px] border border-[#e6cfc0] bg-[#fffbf7] transition-all hover:border-[#c45a3a]">
              <div className="relative h-[148px] w-full overflow-hidden bg-[#fbe7d8]">
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#fbe7d8]">
                    <span className="text-3xl font-bold tracking-[-0.06em] text-[#a83f21]">iced.</span>
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a6a5a]">TEA HOUSE</span>
                  </div>
                )}
                {p.soldOut && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#31211a]/55">
                    <span className="rounded-md bg-[#fffbf7] px-3 py-1 text-xs font-bold text-[#992f27]">Sold out</span>
                  </div>
                )}
              </div>
              <div className="p-[10px]">
                <p className="line-clamp-2 min-h-[42px] text-[16px] font-semibold leading-[21px] text-[#31211a]">{p.name}</p>
                <div className="mt-auto grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={p.soldOut}
                    onClick={() => addToCart(p, "Regular")}
                    className={cn(
                      "flex min-h-[48px] flex-col items-center justify-center rounded-[8px] bg-[#fbe7d8] px-2 text-[15px] font-semibold text-[#31211a] transition-colors",
                      p.soldOut ? "cursor-not-allowed opacity-60" : "hover:bg-[#f0c2aa]"
                    )}
                  >
                    <span className="text-xs font-medium text-[#70584c]">{p.soldOut ? "Sold out" : "Regular"}</span>
                    <span className="tabular-nums">{formatCurrency(p.sellingPrice)}</span>
                  </button>
                  {p.largePrice != null && (
                    <button
                      type="button"
                      disabled={p.soldOut}
                      onClick={() => addToCart(p, "Large")}
                      className={cn(
                        "flex min-h-[48px] flex-col items-center justify-center rounded-[8px] bg-[#fbe7d8] px-2 text-[15px] font-semibold text-[#31211a] transition-colors",
                        p.soldOut ? "cursor-not-allowed opacity-60" : "hover:bg-[#f0c2aa]"
                      )}
                    >
                      <span className="text-xs font-medium text-[#70584c]">Large</span>
                      <span className="tabular-nums">{formatCurrency(p.largePrice)}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {filtered.length === 0 && <div className="col-span-full py-12 text-center text-sm text-[#806a5f]">No drinks found</div>}
        </div>
      </section>

      <aside className="w-full shrink-0 lg:w-[420px] xl:w-[440px]">
        <div className="sticky top-[72px] flex flex-col rounded-[16px] border border-[#e6cfc0] bg-[#fffbf7] shadow-[0_8px_30px_rgba(49,33,26,0.05)]">
          <div className="flex shrink-0 items-center justify-between border-b border-[#ead8cb] p-[14px]">
            <h2 className="text-base font-semibold text-[#31211a]">
              Current order <span className="ml-1 rounded-full bg-[#fbe7d8] px-2 py-0.5 text-xs font-medium text-[#7a2f1e]">{totalUnits} items</span>
            </h2>
            {cart.length > 0 && (
              <button type="button" onClick={() => setConfirmClear(true)} className="text-xs text-[#806a5f] hover:text-[#992f27]">Clear</button>
            )}
          </div>

          <div className="min-h-[180px]">
            {cart.length === 0 ? (
              <div className="py-9 text-center text-sm text-[#806a5f]">Tap a drink to add it to the order</div>
            ) : (
              cart.map((item) => (
                <div key={item.key} className="flex min-h-[48px] items-center gap-2 border-b border-[#ead8cb] px-[14px] py-2">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setEditingInstructions(editingInstructions === item.key ? null : item.key)}
                      className="flex w-full items-center gap-1 text-left text-[13px] font-medium text-[#31211a] hover:text-[#a83f21]"
                    >
                      <span className="truncate">{item.name}</span>
                      <MessageSquare className="h-3 w-3 shrink-0 text-[#806a5f]" />
                    </button>
                    <p className="text-[11px] text-[#70584c]">
                      {formatCurrency(item.unitPrice)}{item.instructions ? " · " + item.instructions : ""}
                    </p>
                    {editingInstructions === item.key && (
                      <input
                        type="text"
                        autoFocus
                        value={item.instructions}
                        onChange={(e) => updateInstructions(item.key, e.target.value)}
                        onBlur={() => setEditingInstructions(null)}
                        onKeyDown={(e) => e.key === "Enter" && setEditingInstructions(null)}
                        placeholder="e.g. less ice, no boba"
                        className="mt-1 h-8 w-full rounded border border-[#d99b7d] px-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#a83f21]"
                      />
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => updateQty(item.key, -1)} aria-label="Decrease quantity" className="flex h-8 w-8 items-center justify-center rounded-md border border-[#dcc3b2] hover:bg-[#fbe7d8]">
                      <Minus className="h-3 w-3 text-[#70584c]" />
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{item.quantity}</span>
                    <button type="button" onClick={() => updateQty(item.key, 1)} aria-label="Increase quantity" className="flex h-8 w-8 items-center justify-center rounded-md border border-[#dcc3b2] hover:bg-[#fbe7d8]">
                      <Plus className="h-3 w-3 text-[#70584c]" />
                    </button>
                  </div>
                  <span className="w-16 shrink-0 text-right text-[13px] font-semibold tabular-nums text-[#31211a]">{formatCurrency(item.quantity * item.unitPrice)}</span>
                  <button type="button" onClick={() => removeFromCart(item.key)} aria-label="Remove item" className="rounded p-1 text-[#806a5f] hover:bg-[#fde8e3] hover:text-[#992f27]">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>

          {removed && (
            <div className="flex shrink-0 items-center justify-between border-b border-[#ead8cb] bg-[#fff7e8] px-[14px] py-1.5 text-xs text-[#704000]">
              <span>Removed {removed.item.name}</span>
              <button type="button" onClick={undoRemove} className="font-semibold underline">Undo</button>
            </div>
          )}

          <div className="space-y-3 border-t border-[#ead8cb] p-[14px]">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cupName" className="mb-1 block text-xs font-medium text-[#70584c]">Name</label>
                <input
                  id="cupName"
                  type="text"
                  value={cupName}
                  onChange={(e) => { setCupName(e.target.value); setCupError(""); }}
                  placeholder="e.g. Ayesha"
                  className="h-10 w-full rounded-[8px] border border-[#d8b7a3] bg-white px-3 text-sm text-[#31211a] placeholder:text-[#806a5f] focus:border-[#a83f21] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="customerPhone" className="mb-1 block text-xs font-medium text-[#70584c]">Phone (optional)</label>
                <input
                  id="customerPhone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="03xx xxxxxxx"
                  className="h-10 w-full rounded-[8px] border border-[#d8b7a3] bg-white px-3 text-sm text-[#31211a] placeholder:text-[#806a5f] focus:border-[#a83f21] focus:outline-none"
                />
              </div>
            </div>
            {assignment.activeLabel && (
              <div className="rounded-[8px] border border-[#e6cfc0] bg-[#fff3e8] px-3 py-2 text-xs text-[#7a2f1e]">
                Automatically assigned to <span className="font-semibold">{assignment.activeLabel}</span> for today.
              </div>
            )}
            {assignment.closedLabel && (
              <div className="rounded-[8px] border border-[#e6cfc0] bg-[#fbf5ee] px-3 py-2 text-xs text-[#70584c]">
                {assignment.closedLabel} is closed today. New orders are recorded as regular orders.
              </div>
            )}
            {cupError && <p className="-mt-2 text-[11px] text-[#992f27]">{cupError}</p>}
            {(() => {
              const phoneKey = customerPhone.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
              const byPhone = phoneKey.length >= 7 ? phoneHistoryState[phoneKey] : null;
              const key = normalizeCupName(cupName);
              const byName = !byPhone && key && key.length >= 2 ? cupHistoryState[key] : null;
              const match = byPhone || byName;
              if (!match) return null;
              const last = new Date(match.lastDate).toLocaleDateString(undefined, { month: "short", day: "numeric" });
              return (
                <div className="-mt-1 flex flex-wrap items-center gap-2 rounded-[8px] border border-[#c6ddc0] bg-[#e5f3df] px-3 py-2 text-xs text-[#205d3a]">
                  <span className="font-semibold">Repeat customer{byPhone ? " (phone match)" : ""}</span>
                  <span>? {match.count} {match.count === 1 ? "order" : "orders"}</span>
                  <span>? last {last}</span>
                  <Link href={match.lastOrderId.startsWith("ord-") ? "/orders" : `/orders/${match.lastOrderId}`} className="font-semibold underline hover:text-[#123e26]">
                    #{match.lastOrderNumber}
                  </Link>
                </div>
              );
            })()}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium text-[#70584c]">Discount</span>
                <button
                  type="button"
                  onClick={() => {
                    if (!canAuthorize) { toast.error("PR / Comp needs owner approval"); return; }
                    setIsComplimentary((v) => !v);
                  }}
                  className={cn("inline-flex items-center gap-1 text-[11px] font-semibold", isComplimentary ? "text-[#a83f21]" : "text-[#70584c] hover:text-[#a83f21]")}
                >
                  <Lock className="h-3 w-3" /> PR / Comp
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {discountOptionsState.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    disabled={isComplimentary}
                    onClick={() => togglePreset(pct)}
                    className={cn(
                      "min-h-[36px] rounded-[8px] border text-xs font-semibold transition-colors disabled:opacity-50",
                      !isComplimentary && discountMode === "percent" && discount === pct
                        ? "border-[#a83f21] bg-[#a83f21] text-white"
                        : "border-[#dcc3b2] bg-white text-[#5a4339] hover:bg-[#fbe7d8]"
                    )}
                  >
                    {pct}%
                  </button>
                ))}
                <button
                  type="button"
                  disabled={isComplimentary}
                  onClick={applyAdjustment}
                  className={cn(
                    "min-h-[36px] rounded-[8px] border text-xs font-semibold transition-colors disabled:opacity-50",
                    !isComplimentary && discount > 20
                      ? "border-[#a83f21] bg-[#a83f21] text-white"
                      : "border-[#dcc3b2] bg-white text-[#5a4339] hover:bg-[#fbe7d8]"
                  )}
                >
                  &gt;20%
                </button>
              </div>
              {discountMode === "percent" && discount > 20 && adjustReason.trim() && <p className="mt-1 text-[11px] text-[#205d3a]">Reason: {adjustReason}</p>}
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-[#70584c]">Payment</p>
              <div className="grid grid-cols-3 gap-1.5">
                {visiblePayments.map(({ v, label, Icon }) => (
                  <button
                    key={v}
                    type="button"
                    disabled={isComplimentary}
                    onClick={() => { setPaymentMethod(v); setReceiptConfirmed(false); }}
                    className={cn(
                      "flex h-12 flex-col items-center justify-center gap-0.5 rounded-[8px] border text-[11px] font-semibold transition-colors disabled:opacity-50",
                      !isComplimentary && paymentMethod === v
                        ? "border-[#a83f21] bg-[#f0c2aa] text-[#31211a]"
                        : "border-[#dcc3b2] bg-white text-[#5a4339] hover:bg-[#fbe7d8]"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
              {paymentMethod === "CASH" && !isComplimentary ? (
                <div className="mt-2 flex h-10 items-end gap-2">
                  <label className="flex h-full min-w-0 flex-1 flex-col justify-end">
                    <span className="text-[10px] text-[#70584c]">Received</span>
                    <input type="number" min={0} value={cashReceived || ""} onChange={(e) => setCashReceived(Math.max(0, Number(e.target.value)))} placeholder="Rs 0" className="h-8 w-full rounded-[8px] border border-[#dcc3b2] bg-white px-2 text-sm text-[#31211a] focus:border-[#a83f21] focus:outline-none" />
                  </label>
                  <button type="button" onClick={() => setCashReceived(total)} className="h-8 rounded-[8px] border border-[#b28c79] bg-white px-2.5 text-xs font-medium text-[#31211a] hover:bg-[#fbe7d8]">Exact</button>
                  <div className="text-right">
                    <div className="text-[10px] text-[#70584c]">{shortfall ? "Short" : "Change"}</div>
                    <div className={cn("text-sm font-semibold tabular-nums", shortfall ? "text-[#992f27]" : "text-[#31211a]")}>{formatCurrency(shortfall ? total - cashReceived : change)}</div>
                  </div>
                </div>
              ) : !isComplimentary ? (
                <label className="mt-2 flex items-start gap-2 text-[11px] text-[#70584c]">
                  <input type="checkbox" checked={receiptConfirmed} onChange={(e) => setReceiptConfirmed(e.target.checked)} />
                  <span>Receipt confirmed separately on {paymentMethod.replaceAll("_", " ").toLowerCase()}. No transaction ID is recorded.</span>
                </label>
              ) : null}
            </div>

            <div className="space-y-1 border-t border-[#ead8cb] pt-2 text-xs text-[#70584c]">
              <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(subtotal)}</span></div>
              {discountAmount > 0 && !isComplimentary && <div className="flex justify-between text-[#992f27]"><span>Discount{discountMode === "percent" ? ` (${discount}%)` : ""}</span><span className="tabular-nums">-{formatCurrency(discountAmount)}</span></div>}
              {cardFee > 0 && <div className="flex justify-between text-[#a83f21]"><span>Card fee ({cardFeePct}%)</span><span className="tabular-nums">{formatCurrency(cardFee)}</span></div>}
            </div>

            <div className="flex items-center justify-between text-[15px] font-bold text-[#31211a]">
              <span>Total</span>
              <span className="tabular-nums">{isComplimentary ? "Complimentary" : formatCurrency(total)}</span>
            </div>

          </div>

          <div className="space-y-1.5 border-t border-[#ead8cb] p-[14px] pt-2.5">
            <button
              type="button"
              disabled={!canSave}
              onClick={() => submit()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[#a83f21] text-sm font-semibold text-white transition-colors hover:bg-[#90361d] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" /> {submitting ? "Saving..." : "Save & Print"}
            </button>
            <p className="text-[11px] text-[#806a5f]">One tender. Save once, then print.</p>
          </div>
        </div>
      </aside>

      {adjustmentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-[#31211a]/40" onClick={() => setAdjustmentOpen(false)}>
          <div className="flex h-full w-full max-w-[420px] flex-col border-l border-[#e6cfc0] bg-[#fffbf7] p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#ead8cb] pb-3">
              <h3 className="text-base font-semibold text-[#31211a]">Adjustment above 20%</h3>
              <button type="button" onClick={() => setAdjustmentOpen(false)} aria-label="Close" className="rounded-md p-1 text-[#806a5f] hover:bg-[#fbe7d8]"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 space-y-4">
              <label className="block text-xs font-medium text-[#70584c]">
                Percent (above 20, below 100)
                <input type="number" min={21} max={99} value={adjustPercent} onChange={(e) => setAdjustPercent(Number(e.target.value))} className="mt-1 h-10 w-full rounded-[8px] border border-[#d8b7a3] bg-white px-3 text-sm text-[#31211a] focus:border-[#a83f21] focus:outline-none" />
              </label>
              <label className="block text-xs font-medium text-[#70584c]">
                Reason (required)
                <textarea rows={3} value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} placeholder="Why this adjustment is needed" className="mt-1 w-full rounded-[8px] border border-[#d8b7a3] bg-white p-3 text-sm text-[#31211a] focus:border-[#a83f21] focus:outline-none" />
              </label>
              <div className="space-y-1 rounded-[8px] border border-[#ead8cb] bg-white p-3 text-xs">
                <div className="flex justify-between"><span>Before</span><span className="tabular-nums">{formatCurrency(subtotal)}</span></div>
                <div className="flex justify-between text-[#992f27]"><span>After ({adjustPercent || 0}%)</span><span className="tabular-nums">{formatCurrency(Math.max(0, subtotal - Math.round(subtotal * Math.max(0, Math.min(100, adjustPercent)) / 100)))}</span></div>
              </div>
            </div>
            <div className="mt-auto flex gap-2 pt-4">
              <button type="button" onClick={() => setAdjustmentOpen(false)} className="h-10 flex-1 rounded-[8px] border border-[#b28c79] bg-white text-sm font-medium text-[#31211a] hover:bg-[#fbe7d8]">Cancel</button>
              <button type="button" onClick={sendAdjustment} className="h-10 flex-1 rounded-[8px] bg-[#a83f21] text-sm font-semibold text-white hover:bg-[#90361d]">
                Apply discount
              </button>
            </div>
          </div>
        </div>
      )}
      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Clear all items?</DialogTitle>
            <DialogDescription>
              All {cart.length} item{cart.length === 1 ? "" : "s"} will be removed from this order.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" onClick={() => setConfirmClear(false)} className="h-9 rounded-lg border border-[#dcc3b2] px-4 text-sm font-medium text-[#5a4339] hover:bg-[#fbf5ee]">Cancel</button>
            <button type="button" onClick={clearCart} className="h-9 rounded-lg bg-[#a83f21] px-4 text-sm font-semibold text-white hover:bg-[#90361d]">Clear order</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CategoryChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-8 shrink-0 rounded-full border px-3 text-xs font-medium transition-all",
        active ? "border-[#a83f21] bg-[#a83f21] text-white" : "border-[#e6cfc0] bg-[#fffbf7] text-[#70584c] hover:border-[#d99b7d]"
      )}
    >
      {children}
    </button>
  );
}

function printOrder(o: {
  orderNumber: string;
  dateTime: string;
  cashier: string;
  cupName: string;
  cart: CartItem[];
  subtotal: number;
  discountAmount: number;
  cardFee: number;
  total: number;
  paymentMethod: string;
  change: number;
  isComplimentary: boolean;
}) {
  const rows = o.cart.map((i) =>
    `<tr><td>${escapeHtml(i.name)}${i.instructions ? `<br><small>${escapeHtml(i.instructions)}</small>` : ""}</td><td style="text-align:center">${i.quantity}</td><td class="r">Rs ${(i.quantity * i.unitPrice).toFixed(0)}</td></tr>`
  ).join("");
  const kitchenRows = o.cart.map((i) =>
    `<tr><td>${escapeHtml(i.name)}${i.instructions ? `<div style="font-weight:bold">${escapeHtml(i.instructions)}</div>` : ""}</td><td class="r" style="font-weight:bold">x${i.quantity}</td></tr>`
  ).join("");
  return printReceiptWindow(
    `Receipt ${o.orderNumber}`,
    `<h1>ICED TEA HOUSE</h1><hr>
     <div><b>Order #${escapeHtml(o.orderNumber)}</b></div>
     <div>${escapeHtml(o.dateTime)}</div>
     <div>Cashier: ${escapeHtml(o.cashier)} · Walk-in</div>
     <div style="font-size:13px;font-weight:bold;margin-top:4px">Cup: ${escapeHtml(o.cupName)}</div>
     <table>${rows}</table><hr>
     <div>Subtotal: <span class="r" style="float:right">Rs ${o.subtotal.toFixed(0)}</span></div>
     <div>Discount: <span class="r" style="float:right">Rs ${o.discountAmount.toFixed(0)}</span></div>
     ${o.cardFee > 0 ? `<div>Card fee: <span class="r" style="float:right">Rs ${o.cardFee.toFixed(0)}</span></div>` : ""}
     <div class="tot">Total: <span class="r" style="float:right">${o.isComplimentary ? "Complimentary" : "Rs " + o.total.toFixed(0)}</span></div>
     <div>Payment: ${escapeHtml(o.paymentMethod)}${o.change > 0 ? " · Change: Rs " + o.change.toFixed(0) : ""}</div>
     <hr><center>Thank you.</center>
     <div class="page-break"></div>
     <h2>KITCHEN</h2><div class="muted">Slip #${escapeHtml(o.orderNumber)} · ${escapeHtml(o.dateTime)}</div>
     <div style="font-weight:bold">Cup: ${escapeHtml(o.cupName)}</div>
     <table>${kitchenRows}</table>`
  );
}
