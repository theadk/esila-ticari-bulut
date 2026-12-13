import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  PieChart as PieIcon,
  Award,
  Users,
  BarChart3,
  Package,
} from 'lucide-react';
import { Order, OrderStatus, Product } from '../types';

interface SatislarAnalyticsProps {
  orders: Order[];
  products: Product[];
  eInvoices: any[];
  activeStatusFilter: string;
  onSelectStatusFilter: (status: string) => void;
  onSelectCustomerSearch: (customerName: string) => void;
}

const STATUS_COLORS: Record<string, string> = {
  [OrderStatus.COMPLETED]: '#059669',
  [OrderStatus.PENDING]: '#d97706',
  [OrderStatus.PREPARED]: '#2563eb',
  [OrderStatus.SHIPPED]: '#7c3aed',
  [OrderStatus.CANCELLED]: '#dc2626',
};

const formatCurrencyCompact = (val: number): string => {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `₺${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `₺${(val / 1_000).toFixed(1)}B`;
  return `₺${Math.round(val)}`;
};

const formatCurrencyFull = (val: number): string =>
  (Number(val) || 0).toLocaleString('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    maximumFractionDigits: 2,
  });

export const SatislarAnalytics: React.FC<SatislarAnalyticsProps> = ({
  orders,
  products,
  activeStatusFilter,
  onSelectStatusFilter,
  onSelectCustomerSearch,
}) => {
  const [chartMetric, setChartMetric] = useState<'revenue' | 'count' | 'cumulative'>('revenue');

  // 1. Time-series sales trend grouped by day (or month if span > 90 days)
  const trendData = useMemo(() => {
    const validOrders = (orders || []).filter((o) => Boolean(o.date));
    if (validOrders.length === 0) return [];

    const timestamps = validOrders
      .map((o) => new Date(o.date).getTime())
      .filter((t) => !Number.isNaN(t));
    if (timestamps.length === 0) return [];

    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);
    const spanDays = (maxTs - minTs) / (1000 * 60 * 60 * 24);
    const groupByMonth = spanDays > 90;

    const bucketMap = new Map<
      string,
      { key: string; label: string; netRevenue: number; cancelledRevenue: number; count: number }
    >();

    for (const o of validOrders) {
      const d = new Date(o.date);
      if (Number.isNaN(d.getTime())) continue;
      const key = groupByMonth
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = groupByMonth
        ? d.toLocaleDateString('tr-TR', { month: 'short', year: '2-digit' })
        : d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });

      const existing = bucketMap.get(key) || {
        key,
        label,
        netRevenue: 0,
        cancelledRevenue: 0,
        count: 0,
      };
      const amount = Number(o.total) || 0;
      if (o.status === OrderStatus.CANCELLED) {
        existing.cancelledRevenue += amount;
      } else {
        existing.netRevenue += amount;
        existing.count += 1;
      }
      bucketMap.set(key, existing);
    }

    const sorted = Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
    let running = 0;
    return sorted.map((row) => {
      running += row.netRevenue;
      return {
        ...row,
        netRevenue: Number(row.netRevenue.toFixed(2)),
        cancelledRevenue: Number(row.cancelledRevenue.toFixed(2)),
        cumulative: Number(running.toFixed(2)),
      };
    });
  }, [orders]);

  // 2. Status breakdown for Donut Chart
  const statusData = useMemo(() => {
    const map = new Map<string, { name: string; count: number; revenue: number; color: string }>();
    for (const st of Object.values(OrderStatus)) {
      map.set(st, { name: st, count: 0, revenue: 0, color: STATUS_COLORS[st] || '#64748b' });
    }
    for (const o of orders || []) {
      const entry = map.get(o.status) || {
        name: o.status,
        count: 0,
        revenue: 0,
        color: '#64748b',
      };
      entry.count += 1;
      entry.revenue += Number(o.total) || 0;
      map.set(o.status, entry);
    }
    return Array.from(map.values()).filter((x) => x.count > 0);
  }, [orders]);

  // 3. Top 5 Products by Net Sales Revenue
  const topProducts = useMemo(() => {
    const prodMap = new Map<
      string,
      { id: string; name: string; image?: string; qty: number; revenue: number }
    >();
    const activeOrders = (orders || []).filter((o) => o.status !== OrderStatus.CANCELLED);
    let totalProdRevenue = 0;

    for (const o of activeOrders) {
      for (const item of o.items || []) {
        const key = String(item.productId || item.productName || 'unknown');
        const catalogProduct = (products || []).find((p) => String(p.id) === String(item.productId));
        const name = item.productName || catalogProduct?.name || 'Ürün';
        const lineRev = (Number(item.price) || 0) * (Number(item.quantity) || 0);
        totalProdRevenue += lineRev;
        const curr = prodMap.get(key) || {
          id: key,
          name,
          image: catalogProduct?.image,
          qty: 0,
          revenue: 0,
        };
        curr.qty += Number(item.quantity) || 0;
        curr.revenue += lineRev;
        prodMap.set(key, curr);
      }
    }

    const list = Array.from(prodMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
    const maxRev = list[0]?.revenue || 1;
    return list.map((item) => ({
      ...item,
      sharePct: totalProdRevenue > 0 ? Math.round((item.revenue / totalProdRevenue) * 100) : 0,
      barPct: Math.max(6, Math.round((item.revenue / maxRev) * 100)),
    }));
  }, [orders, products]);

  // 4. Top 5 Customers by Net Sales Revenue
  const topCustomers = useMemo(() => {
    const custMap = new Map<string, { name: string; count: number; revenue: number }>();
    const activeOrders = (orders || []).filter((o) => o.status !== OrderStatus.CANCELLED);
    let totalNet = 0;

    for (const o of activeOrders) {
      const name = (o.customerName || 'Perakende Müşteri').trim();
      const amount = Number(o.total) || 0;
      totalNet += amount;
      const curr = custMap.get(name) || { name, count: 0, revenue: 0 };
      curr.count += 1;
      curr.revenue += amount;
      custMap.set(name, curr);
    }

    const list = Array.from(custMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
    const maxRev = list[0]?.revenue || 1;
    return list.map((c) => ({
      ...c,
      sharePct: totalNet > 0 ? Math.round((c.revenue / totalNet) * 100) : 0,
      barPct: Math.max(6, Math.round((c.revenue / maxRev) * 100)),
    }));
  }, [orders]);

  return (
    <div className="space-y-4">
      {/* Row 1: Primary Trend Chart (8 cols) + Status Donut (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Trend Chart Card */}
        <div className="xl:col-span-8 bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Satış Performans Trendi
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Seçili dönemdeki net satış cirosu, işlem hacmi ve kümülatif büyüme
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setChartMetric('revenue')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMetric === 'revenue'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Net Ciro (₺)
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('count')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMetric === 'count'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Satış Adedi
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('cumulative')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMetric === 'cumulative'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kümülatif
              </button>
            </div>
          </div>

          <div className="h-[250px] w-full">
            {trendData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
                <BarChart3 className="w-8 h-8 mb-2 opacity-60" />
                <div className="text-sm font-medium text-slate-600">Seçili aralıkta satış verisi bulunmuyor</div>
                <div className="text-xs text-slate-400 mt-0.5">Yeni satış eklendiğinde trend grafiği otomatik oluşur.</div>
              </div>
            ) : chartMetric === 'count' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: any) => [`${value} adet`, 'Tamamlanan Satış']}
                  />
                  <Bar dataKey="count" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="satisNetGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCurrencyCompact}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: any, name: any) => [
                      formatCurrencyFull(Number(value) || 0),
                      name === 'cumulative' ? 'Kümülatif Net Ciro' : 'Net Ciro',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey={chartMetric === 'cumulative' ? 'cumulative' : 'netRevenue'}
                    stroke="#059669"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#satisNetGrad)"
                    activeDot={{ r: 5, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Status Distribution Donut Card */}
        <div className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <PieIcon className="w-4 h-4 text-slate-600" />
                Sipariş Durum Dağılımı
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Filtrelemek için bir duruma tıklayın
              </p>
            </div>
            {activeStatusFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onSelectStatusFilter('all')}
                className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
              >
                Tümü
              </button>
            )}
          </div>

          {statusData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              Kayıtlı sipariş bulunmuyor.
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-3">
              <div className="relative h-[160px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusData}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={70}
                      paddingAngle={2}
                      onClick={(entry: any) => {
                        if (entry?.name) {
                          onSelectStatusFilter(activeStatusFilter === entry.name ? 'all' : entry.name);
                        }
                      }}
                    >
                      {statusData.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={entry.color}
                          className="cursor-pointer outline-none"
                          opacity={activeStatusFilter === 'all' || activeStatusFilter === entry.name ? 1 : 0.35}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      formatter={(val: any, _name: any, item: any) => [
                        `${val} satış · ${formatCurrencyFull(item?.payload?.revenue || 0)}`,
                        item?.payload?.name || '',
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xl font-bold text-slate-900 tabular-nums">{orders.length}</span>
                  <span className="text-[11px] text-slate-500">Toplam</span>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                {statusData.map((st) => {
                  const isActive = activeStatusFilter === st.name;
                  return (
                    <button
                      key={st.name}
                      type="button"
                      onClick={() => onSelectStatusFilter(isActive ? 'all' : st.name)}
                      className={`w-full flex items-center justify-between px-2 py-1 rounded-lg text-xs transition-colors ${
                        isActive ? 'bg-slate-100 font-semibold text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: st.color }}
                        />
                        <span className="truncate">{st.name}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="text-slate-500">{st.count} ad.</span>
                        <span className="font-semibold text-slate-900">{formatCurrencyCompact(st.revenue)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Top Products (6 cols) + Top Customers (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Products */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-600" />
                En Çok Ciro Getiren Ürünler
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Aktif satışlara göre ilk 5 ürün / hizmet
              </p>
            </div>
          </div>

          {topProducts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Ürün bazlı satış verisi bulunmuyor.
            </div>
          ) : (
            <div className="space-y-3">
              {topProducts.map((prod, idx) => (
                <div key={prod.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 text-[11px] font-mono text-slate-400 shrink-0">
                        0{idx + 1}
                      </span>
                      {prod.image ? (
                        <img
                          src={prod.image}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                          <Package className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <span className="font-medium text-slate-800 truncate">{prod.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="text-slate-500">{prod.qty} ad.</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-semibold text-slate-900">{formatCurrencyFull(prod.revenue)}</span>
                      <span className="text-[11px] text-emerald-700 font-medium w-8 text-right">
                        %{prod.sharePct}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                      style={{ width: `${prod.barPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Customers */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-600" />
                En Yüksek Hacimli Müşteriler
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Müşterinin satışlarını filtrelemek için satıra tıklayın
              </p>
            </div>
          </div>

          {topCustomers.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Müşteri bazlı satış verisi bulunmuyor.
            </div>
          ) : (
            <div className="space-y-3">
              {topCustomers.map((cust, idx) => (
                <button
                  key={cust.name}
                  type="button"
                  onClick={() => onSelectCustomerSearch(cust.name)}
                  className="w-full text-left space-y-1 group"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 text-[11px] font-mono text-slate-400 shrink-0">
                        0{idx + 1}
                      </span>
                      <div className="w-6 h-6 rounded-md bg-slate-100 group-hover:bg-emerald-50 group-hover:text-emerald-700 text-slate-600 flex items-center justify-center text-[11px] font-bold shrink-0 transition-colors">
                        {cust.name.slice(0, 1).toUpperCase()}
                      </div>
                      <span className="font-medium text-slate-800 group-hover:text-emerald-700 truncate transition-colors">
                        {cust.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="text-slate-500">{cust.count} işlem</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-semibold text-slate-900">{formatCurrencyFull(cust.revenue)}</span>
                      <span className="text-[11px] text-slate-500 font-medium w-8 text-right">
                        %{cust.sharePct}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-800 group-hover:bg-emerald-600 rounded-full transition-all duration-300"
                      style={{ width: `${cust.barPct}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
