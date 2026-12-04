import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import { getUserFromRequest, isVendor } from '@/lib/auth';
import { parseDashboardMonth } from '@/lib/dashboard-month';
import { getDashboardAnalytics } from '@/lib/dashboard-data';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { db } = await connectToDatabase();
    const currentUser = getUserFromRequest(request);
    if (!currentUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (!isVendor(currentUser)) {
      return NextResponse.json({ error: 'Vendor access required' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);

    const monthRange = parseDashboardMonth(
      searchParams.get('year'),
      searchParams.get('month')
    );

    const data = await getDashboardAnalytics(db, currentUser, monthRange);

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Dashboard API] Error:', error);
    return NextResponse.json(
      {
        error: 'Failed to fetch dashboard data',
        detail: message,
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
        topDeals: [],
        summary: { totalProducts: 0, totalCustomers: 0, totalVendors: 0, totalOrders: 0 },
      },
      { status: 500 }
    );
  }
}
