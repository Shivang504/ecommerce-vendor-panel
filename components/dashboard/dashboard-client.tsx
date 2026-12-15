'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  ArrowUpRight,
  ArrowDownRight,
  Download,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  Layers3,
  MoreVertical,
  Package,
  ShoppingBag,
  ShoppingCart,
  XCircle,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import { canGoToNextMonth, shiftDashboardMonth } from '@/lib/dashboard-month';
import { toast } from '@/hooks/use-toast';
import {
  Area,
  Line,
  ComposedChart,
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useSettings } from '@/components/settings/settings-provider';

import { VENDOR_GREEN, VENDOR_GREEN_SOFT, VENDOR_PURPLE, VENDOR_PURPLE_SOFT } from '@/lib/vendor-ui-theme';

const BRAND_WEB = VENDOR_PURPLE;
const BRAND_GREEN = VENDOR_GREEN;

interface DashboardData {
  stats: {
    totalOrders: { value: string; change: string; trend: 'up' | 'down' };
    pendingOrders: { value: string; change: string; trend: 'up' | 'down' };
    cancelledOrders: { value: string; change: string; trend: 'up' | 'down' };
    returnedItems: { value: string; change: string; trend: 'up' | 'down' };
  };
  revenueData: Array<{ month: string; income: number; expense: number }>;
  categoryDistribution: Array<{ name: string; value: number; color: string; count?: number }>;
  topProducts: Array<{
    supplier: string;
    products: string;
    nextShipment: string;
    contact: string;
    rating: number;
    revenue?: number;
  }>;
  recentOrders: Array<{ id: string; customer: string; product: string; price: number; status: string }>;
  topDeals?: Array<{ name: string; category: string; price: string; icon?: string; sales?: number }>;
  summary: {
    totalProducts: number;
    totalCustomers: number;
    totalVendors: number;
    totalOrders: number;
  };
}

function getInitialMonth() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function DashboardClient() {
  const { settings } = useSettings();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [{ year, month }, setSelectedMonth] = useState(getInitialMonth);
  const [periodLabel, setPeriodLabel] = useState('This Month');

  const siteLabel = settings.siteName?.trim() || 'Tryvvo';
  const [welcomeName, setWelcomeName] = useState('Seller');

  useEffect(() => {
    try {
      const raw = localStorage.getItem('adminUser');
      if (!raw) return;
      const user = JSON.parse(raw);
      const name = String(user?.storeName || user?.name || 'Seller').trim();
      setWelcomeName(name.split(' ')[0] || 'Seller');
    } catch {
      /* ignore */
    }
  }, []);

  const fetchDashboard = useCallback(async (selectedYear: number, selectedMonth: number) => {
    try {
      setLoading(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('adminToken') : null;
      const params = new URLSearchParams({
        year: String(selectedYear),
        month: String(selectedMonth),
      });
      const response = await fetch(`/api/admin/dashboard?${params}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        credentials: 'include',
      });

      if (!response.ok) throw new Error('Failed to fetch dashboard data');

      const dashboardData = await response.json();

      const transformedData: DashboardData = {
        stats: dashboardData.stats || {
          totalOrders: { value: '0', change: '0%', trend: 'up' },
          pendingOrders: { value: '0', change: '0%', trend: 'up' },
          cancelledOrders: { value: '0', change: '0%', trend: 'up' },
          returnedItems: { value: '0', change: '0%', trend: 'up' },
        },
        revenueData: dashboardData.revenueData || [],
        categoryDistribution: dashboardData.categoryDistribution || [],
        topProducts: dashboardData.topProducts || [],
        recentOrders: dashboardData.recentOrders || [],
        topDeals: dashboardData.topDeals || [],
        summary: dashboardData.summary || {
          totalProducts: 0,
          totalCustomers: 0,
          totalVendors: 0,
          totalOrders: 0,
        },
      };

      setData(transformedData);
      setPeriodLabel(dashboardData.period?.label || 'This Month');
    } catch (error) {
      console.error('[Dashboard] Failed to fetch:', error);
      setData({
        stats: {
          totalOrders: { value: '0', change: '0%', trend: 'up' },
          pendingOrders: { value: '0', change: '0%', trend: 'up' },
          cancelledOrders: { value: '0', change: '0%', trend: 'up' },
          returnedItems: { value: '0', change: '0%', trend: 'up' },
        },
        revenueData: [],
        categoryDistribution: [],
        topProducts: [],
        recentOrders: [],
        summary: {
          totalProducts: 0,
          totalCustomers: 0,
          totalVendors: 0,
          totalOrders: 0,
        },
      });
      toast({
        title: 'Could not load dashboard',
        description: 'Please try again or pick a different month.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard(year, month);
  }, [year, month, fetchDashboard]);

  const goToPreviousMonth = () => {
    setSelectedMonth(prev => shiftDashboardMonth(prev.year, prev.month, -1));
  };

  const goToNextMonth = () => {
    if (!canGoToNextMonth(year, month)) return;
    setSelectedMonth(prev => shiftDashboardMonth(prev.year, prev.month, 1));
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('adminToken') : null;
      const params = new URLSearchParams({ year: String(year), month: String(month) });
      const response = await fetch(`/api/admin/dashboard/export?${params}`, {
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        credentials: 'include',
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || err.error || 'Export failed');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `dashboard-${year}-${String(month).padStart(2, '0')}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      toast({
        title: 'Export complete',
        description: `Dashboard report for ${periodLabel} downloaded.`,
      });
    } catch (error) {
      console.error('[Dashboard] Export failed:', error);
      toast({
        title: 'Export failed',
        description: error instanceof Error ? error.message : 'Could not generate PDF.',
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className='flex min-h-[50vh] items-center justify-center'>
        <div className='text-center'>
          <div
            className='mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-transparent'
            style={{ borderTopColor: BRAND_WEB }}
          />
          <p className='text-sm text-slate-600'>Loading dashboard…</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className='py-12 text-center text-destructive'>Failed to load dashboard</div>;
  }

  const formatNumber = (amount: number) => amount.toLocaleString('en-IN');

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    return (
      <div className='rounded-lg border border-slate-200 bg-white p-3 shadow-lg'>
        <p className='mb-2 text-xs font-semibold text-slate-500'>{label}</p>
        {payload.map((entry: any) => (
          <p key={entry.dataKey} className='text-sm font-semibold' style={{ color: entry.color }}>
            {entry.name} ₹{formatNumber(entry.value || 0)}
          </p>
        ))}
      </div>
    );
  };

  const kpiItems = [
    {
      label: 'Total Orders',
      stat: data.stats.totalOrders,
      icon: ShoppingCart,
      iconBg: VENDOR_PURPLE_SOFT,
      accent: BRAND_WEB,
    },
    {
      label: 'Pending',
      stat: data.stats.pendingOrders,
      icon: Package,
      iconBg: VENDOR_GREEN_SOFT,
      accent: BRAND_GREEN,
    },
    {
      label: 'Cancelled',
      stat: data.stats.cancelledOrders,
      icon: XCircle,
      iconBg: VENDOR_PURPLE_SOFT,
      accent: BRAND_WEB,
    },
    {
      label: 'Returns',
      stat: data.stats.returnedItems,
      icon: RotateCcw,
      iconBg: VENDOR_GREEN_SOFT,
      accent: BRAND_GREEN,
    },
  ];

  const categoryData =
    data.categoryDistribution.length > 0
      ? data.categoryDistribution
      : [{ name: 'No data', value: 100, color: '#EAE2F9' }];

  return (
    <div className='min-h-full pb-12'>
      <div className='mx-auto max-w-[1600px] space-y-4 px-1 sm:px-2'>
        {/* Section: welcome */}
        <div className='relative isolate grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-center'>
          <svg
            aria-hidden='true'
            viewBox='0 0 480 100'
            preserveAspectRatio='none'
            className='pointer-events-none absolute bottom-0 left-1/2 -z-10 hidden h-20 w-1/2 -translate-x-1/2 lg:block'>
            <path d='M0 100C94 76 138 8 235 8s155 74 245 92Z' fill='url(#dashboard-welcome-wave)' />
            <defs>
              <linearGradient id='dashboard-welcome-wave' x2='0' y2='1'>
                <stop stopColor='#B7E5CF' stopOpacity='.85' />
                <stop offset='1' stopColor='#DFF0E9' stopOpacity='0' />
              </linearGradient>
            </defs>
          </svg>
          <div className='min-w-0 py-2'>
            <p className='text-xs font-semibold uppercase tracking-[0.14em]' style={{ color: BRAND_WEB }}>
              Overview
            </p>
            <h1 className='mt-1 break-words text-2xl font-bold tracking-tight text-[#171128] xl:text-3xl'>
              Welcome back, <span style={{ color: BRAND_WEB }}>{welcomeName}</span> 👋
            </h1>
            <p className='mt-1 text-sm text-[#5A5270]'>Here&apos;s what&apos;s happening with your store on {siteLabel}.</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src='/vendor-sell/dash-welcome-decor.jpg'
            alt=''
            width={720}
            height={405}
            className='hidden h-24 w-auto object-contain mix-blend-multiply lg:block xl:h-28'
          />

          <div className='flex flex-wrap items-center gap-2 lg:justify-end'>
            <div className='flex max-w-full items-center rounded-full border border-[#E4DFF0] bg-white shadow-sm'>
              <button
                type='button'
                onClick={goToPreviousMonth}
                disabled={loading}
                className='rounded-l-full p-2 text-[#5A5270] transition hover:bg-[#F6F1FC] disabled:opacity-50'
                aria-label='Previous month'>
                <ChevronLeft className='h-4 w-4' />
              </button>
              <span className='min-w-0 truncate px-2 text-center text-sm font-medium text-[#1F1535] sm:min-w-[120px]'>
                {periodLabel}
              </span>
              <button
                type='button'
                onClick={goToNextMonth}
                disabled={loading || !canGoToNextMonth(year, month)}
                className='rounded-r-full p-2 text-[#5A5270] transition hover:bg-[#F6F1FC] disabled:opacity-50'
                aria-label='Next month'>
                <ChevronRight className='h-4 w-4' />
              </button>
            </div>
            <button
              type='button'
              onClick={handleExport}
              disabled={exporting || loading || !data}
              className='inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60'
              style={{ backgroundColor: BRAND_WEB }}>
              {exporting ? <Loader2 className='h-4 w-4 animate-spin' /> : <Download className='h-4 w-4' />}
              {exporting ? 'Exporting…' : 'Export'}
            </button>
          </div>
        </div>

        {/* KPI artwork contains only vector shapes, never a dashboard screenshot. */}
        <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'>
          {kpiItems.map(item => (
            <Card
              key={item.label}
              className='relative isolate overflow-hidden rounded-2xl border border-[#EDE7F6] bg-white p-4 shadow-[0_10px_30px_rgba(74,34,117,0.06)]'>
              <svg
                aria-hidden='true'
                viewBox='0 0 112 42'
                className='pointer-events-none absolute bottom-0 right-0 -z-10 h-8 w-auto lg:h-6 xl:h-8'
                style={{ color: item.accent }}>
                <path d='M7 42C43 39 43 22 69 23c22 1 33-9 43-23v42Z' fill='currentColor' opacity='.2' />
                <path d='M20 42C45 38 53 26 72 26c22 0 31-9 40-21v37Z' fill='currentColor' opacity='.85' />
              </svg>
              <div className='relative z-10 flex items-start gap-3'>
                <span
                  className='flex h-12 w-12 shrink-0 items-center justify-center rounded-xl'
                  style={{ backgroundColor: item.iconBg, color: item.accent }}>
                  <item.icon className='h-5 w-5' />
                </span>
                <div className='min-w-0 flex-1'>
                  <p className='text-sm font-semibold text-[#3A3350]'>{item.label}</p>
                  <p className='mt-1 text-3xl font-bold tabular-nums text-[#1F1535]'>{item.stat.value}</p>
                  <div className='mt-2 flex items-center gap-1'>
                    {item.stat.trend === 'down' ? (
                      <ArrowDownRight className='h-4 w-4 text-red-500' />
                    ) : (
                      <ArrowUpRight className='h-4 w-4' style={{ color: BRAND_GREEN }} />
                    )}
                    <span
                      className={`text-xs font-semibold ${item.stat.trend === 'down' ? 'text-red-600' : ''}`}
                      style={item.stat.trend === 'down' ? undefined : { color: BRAND_GREEN }}>
                      {item.stat.change === '0%' || !item.stat.change ? 'No prior data' : item.stat.change}
                    </span>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>

        {/* Charts — Figma: revenue 2/3 + category 1/3 */}
        <div className='grid grid-cols-1 gap-5 lg:grid-cols-3'>
          <Card className='min-w-0 overflow-hidden rounded-2xl border border-[#EDE7F6] bg-white shadow-[0_10px_30px_rgba(74,34,117,0.06)] lg:col-span-2'>
            <div className='p-5 sm:p-6'>
              <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
                <h3 className='flex items-center gap-2 text-lg font-bold' style={{ color: BRAND_WEB }}>
                  <BarChart3 className='h-5 w-5' aria-hidden />
                  Revenue &amp; Shipping
                </h3>
                <div className='flex flex-wrap items-center gap-4'>
                  <div className='flex items-center gap-2'>
                    <span className='h-2.5 w-2.5 rounded-full bg-emerald-500' />
                    <span className='text-xs font-medium text-slate-600'>Order Value</span>
                  </div>
                  <div className='flex items-center gap-2'>
                    <span className='h-2.5 w-2.5 rounded-full bg-amber-400' />
                    <span className='text-xs font-medium text-slate-600'>Shipping Fee</span>
                  </div>
                  <select className='rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 focus:outline-none'>
                    <option>Monthly</option>
                  </select>
                </div>
              </div>
              <ResponsiveContainer width='100%' height={300} minWidth={0}>
                <ComposedChart data={data.revenueData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id='colorIncome' x1='0' y1='0' x2='0' y2='1'>
                      <stop offset='5%' stopColor='#10b981' stopOpacity={0.35} />
                      <stop offset='95%' stopColor='#10b981' stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray='3 3' stroke='#f1f5f9' vertical={false} />
                  <XAxis dataKey='month' stroke='#94a3b8' style={{ fontSize: 12 }} />
                  <YAxis stroke='#94a3b8' style={{ fontSize: 12 }} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(64, 29, 93, 0.04)' }} />
                  <Area
                    type='monotone'
                    dataKey='income'
                    name='Order Value'
                    stroke='#10b981'
                    fillOpacity={1}
                    fill='url(#colorIncome)'
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type='monotone'
                    dataKey='expense'
                    name='Shipping Fee'
                    stroke='#FBBF24'
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className='min-w-0 overflow-hidden rounded-2xl border border-[#EDE7F6] bg-white shadow-[0_10px_30px_rgba(74,34,117,0.06)]'>
            <div className='p-5 sm:p-6'>
              <div className='mb-2 flex items-center justify-between'>
                <h3 className='flex items-center gap-2 text-lg font-bold' style={{ color: BRAND_WEB }}>
                  <Layers3 className='h-5 w-5' aria-hidden />
                  Catalog by Category
                </h3>
                <MoreVertical className='h-4 w-4 text-slate-400' />
              </div>
              <div className='relative'>
                <ResponsiveContainer width='100%' height={220} minWidth={0}>
                  <PieChart>
                    <Pie
                      data={categoryData}
                      cx='50%'
                      cy='50%'
                      innerRadius='58%'
                      outerRadius='86%'
                      dataKey='value'
                      stroke='none'>
                      {categoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className='pointer-events-none absolute inset-0 flex items-center justify-center'>
                  <ShoppingBag className='h-8 w-8 text-[#5C2D91]/70' aria-hidden />
                </div>
              </div>
              {data.categoryDistribution.length > 0 ? (
                <div className='mt-2 grid grid-cols-1 gap-2 text-xs'>
                  {data.categoryDistribution.slice(0, 4).map((cat, index) => (
                    <div key={index} className='flex items-center gap-2 rounded-md px-1 py-1'>
                      <div className='h-2.5 w-2.5 shrink-0 rounded-full' style={{ backgroundColor: cat.color }} />
                      <span className='truncate font-medium text-slate-700'>{cat.name}</span>
                      <span className='ml-auto font-bold text-slate-900'>{cat.value}%</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className='mt-1 text-center text-xs text-slate-500'>No category data yet</p>
              )}
            </div>
          </Card>
        </div>

        {/* Lower sections + cart decor */}
        <div className='grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end'>
          <div className='grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2'>
            <Card className='rounded-2xl border border-[#EDE7F6] bg-white shadow-[0_10px_30px_rgba(74,34,117,0.06)]'>
              <div className='p-5 sm:p-6'>
                <div className='mb-4 flex items-center gap-2'>
                  <ShoppingBag className='h-5 w-5' style={{ color: BRAND_WEB }} />
                  <h3 className='text-base font-bold text-slate-900'>Your store snapshot</h3>
                </div>
                <div className='grid grid-cols-2 gap-3'>
                  <div className='rounded-xl bg-[#F6F1FC] p-4'>
                    <p className='text-xs font-medium text-[#6B6480]'>Active products</p>
                    <p className='mt-2 text-2xl font-bold tabular-nums text-[#1F1535]'>
                      {data.summary.totalProducts.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className='rounded-xl bg-[#EEF9F2] p-4'>
                    <p className='text-xs font-medium text-[#48725A]'>Orders in period</p>
                    <p className='mt-2 text-2xl font-bold tabular-nums text-[#173E28]'>
                      {data.summary.totalOrders.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
                <div className='mt-4 flex items-center justify-between border-t border-slate-100 pt-4'>
                  <Button variant='ghost' size='sm' className='text-slate-600' asChild>
                    <a href='/supplier/products'>Manage products</a>
                  </Button>
                  <Button variant='ghost' size='sm' className='text-slate-600' asChild>
                    <a href='/supplier/orders'>View orders</a>
                  </Button>
                </div>
              </div>
            </Card>

            <Card className='rounded-2xl border border-[#EDE7F6] bg-white shadow-[0_10px_30px_rgba(74,34,117,0.06)]'>
              <div className='p-5 sm:p-6'>
                <div className='mb-4 flex items-center justify-between'>
                  <h3 className='text-base font-bold text-slate-900'>Best selling products</h3>
                  <Button
                    variant='link'
                    className='h-auto p-0 text-sm font-medium text-[#401d5d] hover:text-[#401d5d]/90'
                    asChild>
                    <a href='/supplier/products'>See catalog →</a>
                  </Button>
                </div>
                <div className='space-y-3'>
                  {data.topDeals && data.topDeals.length > 0 ? (
                    data.topDeals.slice(0, 4).map((item: any, index: number) => (
                      <div key={index} className='flex items-center justify-between gap-3 rounded-lg py-1'>
                        <div className='min-w-0'>
                          <p className='truncate text-sm font-medium text-slate-900'>{item.name}</p>
                          <p className='text-xs text-slate-500'>
                            {item.sales != null ? `${item.sales} sold` : item.category}
                          </p>
                        </div>
                        <p className='shrink-0 text-sm font-semibold text-slate-900'>{item.price}</p>
                      </div>
                    ))
                  ) : (
                    <div className='py-6 text-center text-sm text-slate-500'>No sales data for this period</div>
                  )}
                </div>
              </div>
            </Card>
          </div>

          {/* Section: cart decor */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src='/vendor-sell/dash-cart-decor.jpg'
            alt=''
            width={720}
            height={405}
            className='hidden h-auto w-56 object-contain mix-blend-multiply xl:block 2xl:w-64'
          />
        </div>

        <Card className='rounded-2xl border border-[#EDE7F6] bg-white shadow-[0_10px_30px_rgba(74,34,117,0.06)]'>
          <div className='p-5 sm:p-6'>
            <div className='mb-5 flex items-center justify-between'>
              <h3 className='text-base font-bold text-slate-900'>Recent orders</h3>
              <Button variant='outline' size='sm' asChild>
                <a href='/supplier/orders'>Open orders</a>
              </Button>
            </div>
            <div className='overflow-x-auto'>
              <table className='w-full text-sm'>
                <thead>
                  <tr className='border-b border-slate-200'>
                    <th className='px-4 py-3 text-left text-xs font-semibold text-slate-600'>Order ID</th>
                    <th className='px-4 py-3 text-left text-xs font-semibold text-slate-600'>Customer</th>
                    <th className='px-4 py-3 text-left text-xs font-semibold text-slate-600'>Product</th>
                    <th className='px-4 py-3 text-left text-xs font-semibold text-slate-600'>Price</th>
                    <th className='px-4 py-3 text-left text-xs font-semibold text-slate-600'>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.length > 0 ? (
                    data.recentOrders.map((order, index) => (
                      <tr key={index} className='border-b border-slate-100 transition hover:bg-slate-50/80'>
                        <td className='px-4 py-4 font-medium text-slate-900'>{order.id}</td>
                        <td className='px-4 py-4 text-slate-600'>{order.customer}</td>
                        <td className='px-4 py-4 text-slate-600'>{order.product}</td>
                        <td className='px-4 py-4 font-medium text-slate-900'>
                          ₹{order.price.toLocaleString('en-IN')}
                        </td>
                        <td className='px-4 py-4'>
                          {(() => {
                            const displayStatus = order.status === 'completed' ? 'delivered' : order.status;
                            return (
                              <span
                                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                  displayStatus === 'delivered'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : displayStatus === 'cancelled'
                                      ? 'bg-red-100 text-red-800'
                                      : 'bg-amber-100 text-amber-800'
                                }`}>
                                {displayStatus.charAt(0).toUpperCase() + displayStatus.slice(1)}
                              </span>
                            );
                          })()}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className='py-10 text-center text-slate-500'>
                        No recent orders
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
