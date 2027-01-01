import React from "react";
import {
  X,
  Wrench,
  Printer,
  Truck,
  FileText,
  Trash2,
  CheckCircle2,
  Clock,
  PackageCheck,
  XCircle,
  Loader2,
  User,
  Phone,
  MapPin,
  Calendar,
  Receipt,
  StickyNote,
} from "lucide-react";
import { Customer, Order, OrderStatus } from "../types";

interface OrderDetailDrawerProps {
  order: Order | null;
  customer?: Customer | null;
  existingInvoice?: any;
  existingDespatch?: any;
  isInvoicing: boolean;
  onClose: () => void;
  onUpdateStatus: (orderId: string, status: OrderStatus) => void;
  onPrint: (order: Order, existingInv?: any) => void;
  onOpenDespatch: (order: Order) => void;
  onIssueEArsiv: (order: Order) => void;
  onCancel: (order: Order) => void;
  onDelete: (order: Order) => void;
}

const PIPELINE_STEPS: {
  status: OrderStatus;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { status: OrderStatus.PENDING, label: "Bekliyor", icon: Clock },
  { status: OrderStatus.PREPARED, label: "Hazır", icon: PackageCheck },
  { status: OrderStatus.SHIPPED, label: "Kargolandı", icon: Truck },
  { status: OrderStatus.COMPLETED, label: "Tamamlandı", icon: CheckCircle2 },
];

const formatDateSafe = (val?: string) => {
  if (!val) return "-";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("tr-TR");
};

export const OrderDetailDrawer: React.FC<OrderDetailDrawerProps> = ({
  order,
  customer,
  existingInvoice,
  existingDespatch,
  isInvoicing,
  onClose,
  onUpdateStatus,
  onPrint,
  onOpenDespatch,
  onIssueEArsiv,
  onCancel,
  onDelete,
}) => {
  if (!order) return null;

  const isCancelled = order.status === OrderStatus.CANCELLED;
  const activeStepIdx = PIPELINE_STEPS.findIndex((s) => s.status === order.status);
  const itemCount = (order.items || []).reduce(
    (sum, i) => sum + (Number(i.quantity) || 0),
    0,
  );

  return (
    <div
      className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/80 shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-sm font-bold text-slate-900">
                  {order.id}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                    order.status === OrderStatus.COMPLETED
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : order.status === OrderStatus.CANCELLED
                        ? "bg-rose-50 text-rose-700 border-rose-200"
                        : order.status === OrderStatus.SHIPPED
                          ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                          : order.status === OrderStatus.PREPARED
                            ? "bg-sky-50 text-sky-700 border-sky-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                  }`}
                >
                  {order.status}
                </span>
                {order.serviceTicketId && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                    <Wrench size={11} />
                    Arıza: {order.serviceTicketId}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 tabular-nums flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1">
                  <Calendar size={12} />
                  Sipariş: {formatDateSafe(order.date)}
                </span>
                {order.expectedDeliveryDate && (
                  <>
                    <span>·</span>
                    <span>
                      Teslim Hedefi: {formatDateSafe(order.expectedDeliveryDate)}
                    </span>
                  </>
                )}
                <span>·</span>
                <span>
                  {order.items?.length || 0} kalem ({itemCount} birim)
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              title="Kapat"
            >
              <X size={20} />
            </button>
          </div>

          {/* Interactive Order Fulfillment Pipeline */}
          {!isCancelled ? (
            <div className="mt-4 pt-4 border-t border-slate-200/80">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Sipariş Süreci (Durumu değiştirmek için tıklayın)
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {PIPELINE_STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  const reached = activeStepIdx >= idx;
                  const isCurrent = activeStepIdx === idx;
                  return (
                    <button
                      key={step.status}
                      type="button"
                      onClick={() => onUpdateStatus(order.id, step.status)}
                      className={`px-2 py-2 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                        isCurrent
                          ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                          : reached
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                            : "bg-white border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-800"
                      }`}
                    >
                      <Icon size={15} />
                      <span className="text-[11px] font-semibold leading-none">
                        {step.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs text-rose-800 font-medium">
              <XCircle size={16} className="text-rose-600 shrink-0" />
              Bu sipariş iptal edilmiş ve cari bakiye iadesi uygulanmıştır.
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Customer & Document Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-slate-200 p-4 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <User size={12} /> Müşteri Bilgileri
              </p>
              <p className="text-sm font-bold text-slate-900">
                {order.customerName}
              </p>
              {customer?.companyName && (
                <p className="text-xs text-slate-600">{customer.companyName}</p>
              )}
              {customer?.phone && (
                <p className="text-xs text-slate-500 tabular-nums flex items-center gap-1.5">
                  <Phone size={12} className="text-slate-400" />
                  {customer.phone}
                </p>
              )}
              {(customer?.address || customer?.city) && (
                <p className="text-xs text-slate-500 flex items-start gap-1.5">
                  <MapPin size={12} className="text-slate-400 shrink-0 mt-0.5" />
                  <span className="line-clamp-2">
                    {[customer.address, customer.district, customer.city]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Receipt size={12} /> Resmi Belgeler
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Fatura / Fiş</span>
                  {existingInvoice ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold font-mono">
                      {existingInvoice.id}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                      Bilgi Fişi
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">E-İrsaliye</span>
                  {existingDespatch ? (
                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold font-mono">
                      {existingDespatch.id}
                    </span>
                  ) : (
                    <span className="text-slate-400">Kesilmedi</span>
                  )}
                </div>
                {order.cargoProvider && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Kargo</span>
                    <span className="font-medium text-slate-700">
                      {order.cargoProvider}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Sipariş Kalemleri
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                {(order.items || []).length} satır
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/50 border-b border-slate-100 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">
                      Ürün / Hizmet
                    </th>
                    <th className="px-4 py-2.5 text-center font-semibold">
                      Miktar
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Birim
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">KDV</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Tutar
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(order.items || []).map((item, idx) => (
                    <tr key={`${item.productId || idx}-${idx}`}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.productName}
                      </td>
                      <td className="px-4 py-3 text-center text-slate-600 tabular-nums">
                        {item.quantity} {item.unit || "Adet"}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                        {(Number(item.price) || 0).toLocaleString("tr-TR", {
                          minimumFractionDigits: 2,
                        })}{" "}
                        ₺
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500 tabular-nums">
                        %{item.taxRate ?? 20}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                        {(
                          (Number(item.price) || 0) *
                          (Number(item.quantity) || 1)
                        ).toLocaleString("tr-TR", {
                          minimumFractionDigits: 2,
                        })}{" "}
                        ₺
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals Breakdown */}
          <div className="flex justify-end">
            <div className="w-full sm:w-72 rounded-xl bg-slate-900 text-white p-4 space-y-2 text-xs">
              {order.subTotal != null && (
                <div className="flex justify-between text-slate-300 tabular-nums">
                  <span>Ara Toplam</span>
                  <span>
                    {Number(order.subTotal).toLocaleString("tr-TR", {
                      minimumFractionDigits: 2,
                    })}{" "}
                    ₺
                  </span>
                </div>
              )}
              {order.taxTotal != null && (
                <div className="flex justify-between text-slate-300 tabular-nums">
                  <span>KDV Toplamı</span>
                  <span>
                    {Number(order.taxTotal).toLocaleString("tr-TR", {
                      minimumFractionDigits: 2,
                    })}{" "}
                    ₺
                  </span>
                </div>
              )}
              <div className="flex justify-between items-baseline font-bold text-base pt-2 border-t border-white/15 tabular-nums">
                <span>Genel Toplam</span>
                <span className="text-emerald-400">
                  {(Number(order.total) || 0).toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                  })}{" "}
                  ₺
                </span>
              </div>
            </div>
          </div>

          {/* Notes */}
          {order.notes && (
            <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-4 text-xs text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <StickyNote size={13} className="text-amber-600" />
                Sipariş Notu
              </div>
              <p className="whitespace-pre-wrap leading-relaxed">
                {order.notes}
              </p>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onPrint(order, existingInvoice)}
              className="px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 transition-colors"
            >
              <Printer size={14} />
              Yazdır
            </button>
            {!isCancelled && (
              <button
                type="button"
                onClick={() => onOpenDespatch(order)}
                className="px-3 py-2 rounded-lg text-xs font-semibold bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-1.5 transition-colors"
              >
                <Truck size={14} />
                {existingDespatch ? "Yeni E-İrsaliye" : "E-İrsaliye Kes"}
              </button>
            )}
            {!isCancelled && !existingInvoice && (
              <button
                type="button"
                disabled={isInvoicing}
                onClick={() => onIssueEArsiv(order)}
                className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                {isInvoicing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileText size={14} />
                )}
                E-Arşiv Kes
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isCancelled && (
              <button
                type="button"
                onClick={() => onCancel(order)}
                className="px-3 py-2 rounded-lg text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100 inline-flex items-center gap-1.5 transition-colors"
              >
                <XCircle size={14} />
                İptal Et
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(order)}
              className="px-3 py-2 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 size={14} />
              Siparişi Sil
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
