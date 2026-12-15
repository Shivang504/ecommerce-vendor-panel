'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { useSettings } from '@/components/settings/settings-provider';
import {
  LogOut,
  LayoutDashboard,
  Package,
  Tag,
  Store,
  Users,
  Search,
  ChevronLeft,
  ChevronRight,
  Settings,
  ChevronDown,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Ticket,
  FileText,
  Image,
  BookOpen,
  FileCheck,
  Truck,
  RotateCcw,
  X,
  ImageIcon,
  Star,
  ShoppingCart,
  CreditCard,
  MessageCircle,
  Wallet,
  Warehouse as WarehouseIcon,
  BarChart3,
  ClipboardList,
  User,
  Megaphone,
  Boxes,
} from 'lucide-react';


export function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { settings, loading } = useSettings();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(true);
  const [vendorsOpen, setVendorsOpen] = useState(pathname.startsWith('/supplier/vendors'));
  const [pendingVendorCount, setPendingVendorCount] = useState(0);
  const [usersOpen, setUsersOpen] = useState(pathname.startsWith('/supplier/users') || pathname.startsWith('/supplier/roles'));
  const [productsOpen, setProductsOpen] = useState(
    pathname.startsWith('/supplier/products') ||
      pathname.startsWith('/supplier/attributes') ||
      pathname.startsWith('/supplier/categories') ||
      pathname.startsWith('/supplier/subcategories') ||
      pathname.startsWith('/supplier/child-categories') ||
      pathname.startsWith('/supplier/brands') ||
      pathname.startsWith('/supplier/tags')
  );
  const [cmsOpen, setCmsOpen] = useState(
    pathname.startsWith('/supplier/cms') ||
      pathname.startsWith('/supplier/banners') ||
      pathname.startsWith('/supplier/policies') ||
      pathname.startsWith('/supplier/blog')
  );
  const [userData, setUserData] = useState<{
    name: string;
    email: string;
    role?: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
    const savedOpen = localStorage.getItem('sidebarOpen');
    setIsOpen(savedOpen === null ? window.matchMedia('(min-width: 768px)').matches : savedOpen === 'true');

    const userStr = localStorage.getItem('adminUser');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        setUserData(user);
        console.log('[v0] User data loaded:', user.name);
      } catch (error) {
        console.error('[v0] Error parsing user data:', error);
      }
    }

    const fetchPendingVendorCount = async () => {
      try {
        const userStr = localStorage.getItem('adminUser');
        if (userStr) {
          try {
            const u = JSON.parse(userStr);
            if (u?.role === 'vendor') return;
          } catch {
            /* ignore */
          }
        }
        const token = localStorage.getItem('adminToken');
        const response = await fetch('/api/admin/vendors?status=pending', {
          headers: {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` }),
          },
          credentials: 'include',
        });
        const data = await response.json();
        setPendingVendorCount(data.vendors?.filter((v: any) => v.status === 'pending').length || 0);
      } catch (error) {
        console.error('[v0] Failed to fetch pending vendors:', error);
      }
    };

    fetchPendingVendorCount();
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUser');
    router.push('/login');
  };

  const toggleSidebar = () => {
    const newState = !isOpen;
    setIsOpen(newState);
    localStorage.setItem('sidebarOpen', String(newState));
  };

  const primaryColor = settings.primaryColor || '#5C2D91';
  const accentColor = settings.accentColor || '#8B5CF6';

  const brandBadgeStyle = useMemo(
    () => ({
      background: `${primaryColor}`,
    }),
    [primaryColor, accentColor]
  );

  const menuItems = useMemo(
    () => [
    { label: 'Dashboard', href: '/supplier', badge: null, icon: LayoutDashboard, allowedRoles: ['superadmin', 'admin', 'vendor'] },
    {
      label: 'Products',
      href: '/supplier/products',
      badge: null,
      icon: Package,
      submenu: true,
      type: 'products',
      allowedRoles: ['superadmin', 'admin', 'vendor'],
    },
    { label: 'Orders', href: '/supplier/orders', badge: null, icon: ShoppingCart, allowedRoles: ['superadmin', 'admin', 'vendor'] },
    { label: 'Inventory', href: '/supplier/inventory', badge: null, icon: Boxes, allowedRoles: ['vendor', 'superadmin', 'admin'] },
    { label: 'Advertise', href: '/supplier/ads', badge: null, icon: Megaphone, allowedRoles: ['vendor'] },
    { label: 'Referral Orders', href: '/supplier/referral-orders', badge: null, icon: Megaphone, allowedRoles: ['vendor'] },
    { label: 'Wallet', href: '/supplier/wallet', badge: null, icon: Wallet, allowedRoles: ['vendor'] },
    {
      label: 'Vendor Reports & Analytics',
      href: '/supplier/vendor-reports',
      badge: null,
      icon: BarChart3,
      allowedRoles: ['vendor'],
    },
    {
      label: userData?.role === 'vendor' ? 'Requests to admin' : 'Vendor requests',
      href: '/supplier/vendor-requests',
      badge: null,
      icon: ClipboardList,
      allowedRoles: ['vendor', 'superadmin', 'admin'],
    },
    { label: 'Payments', href: '/supplier/payments', badge: null, icon: CreditCard, allowedRoles: ['superadmin', 'admin'] },
    { label: 'Warehouses', href: '/supplier/warehouses', badge: null, icon: WarehouseIcon, allowedRoles: ['superadmin', 'admin'] },
    { label: 'Support Tickets', href: '/supplier/support/tickets', badge: null, icon: Ticket, allowedRoles: ['superadmin', 'admin'] },
    { label: 'Live Chat', href: '/supplier/chat', badge: null, icon: MessageCircle, allowedRoles: ['superadmin', 'admin'] },
    { label: 'Coupons', href: '/supplier/coupons', badge: null, icon: Ticket, allowedRoles: ['superadmin', 'admin', 'vendor'] },
    {
      label: 'Users',
      href: '/supplier/users',
      badge: null,
      icon: Users,
      submenu: true,
      type: 'users',
      allowedRoles: ['superadmin', 'admin', 'vendor'],
    },
    { label: 'Customers', href: '/supplier/customers', badge: null, icon: Users, allowedRoles: ['superadmin', 'admin'] },
    { label: 'Reviews', href: '/supplier/reviews', badge: null, icon: Star, allowedRoles: ['superadmin', 'admin', 'vendor'] },
    {
      label: 'Vendors',
      href: '/supplier/vendors',
      badge: null,
      icon: Store,
      submenu: true,
      type: 'vendors',
      allowedRoles: ['superadmin', 'admin'],
    },
    { label: 'Withdrawals', href: '/supplier/withdrawals', badge: null, icon: Wallet, allowedRoles: ['superadmin', 'admin'] },
    {
      label: 'Reports',
      href: '/supplier/reports',
      badge: null,
      icon: BarChart3,
      allowedRoles: ['vendor', 'superadmin', 'admin'],
    },
    {
      label: 'SEO',
      href: '/supplier/seo',
      badge: null,
      icon: Search,
      allowedRoles: ['superadmin', 'admin', 'vendor'],
    },
    {
      label: 'CMS',
      href: '/supplier/cms',
      badge: null,
      icon: FileText,
      submenu: true,
      type: 'cms',
      allowedRoles: ['superadmin', 'admin'],
    },
    {
      label: 'Profile',
      href: '/supplier/profile',
      badge: null,
      icon: User,
      allowedRoles: ['vendor'],
    },
    {
      label: 'Settings',
      href: '/supplier/settings',
      badge: null,
      icon: Settings,
      allowedRoles: ['superadmin', 'admin'],
    },
  ],
    [userData?.role]
  );

  // Filter menu items based on user role
  const filteredMenuItems = menuItems.filter(item => {
    const userRole = userData?.role || 'admin';
    return item.allowedRoles?.includes(userRole);
  });

  const vendorSubmenu = [
    {
      label: 'Add Vendor',
      href: '/supplier/vendors/add',
    },
    {
      label: 'All Vendors',
      href: '/supplier/vendors',
    },
    {
      label: 'Approved',
      href: '/supplier/vendors?status=approved',
    },
    {
      label: 'Pending',
      href: '/supplier/vendors?status=pending',
    },
    {
      label: 'Rejected',
      href: '/supplier/vendors?status=rejected',
    },
    {
      label: 'Suspended',
      href: '/supplier/vendors?status=suspended',
    },
  ];

  const usersSubmenu = [
    {
      label: 'Add User',
      href: '/supplier/users/add',
    },
    {
      label: 'All Users',
      href: '/supplier/users',
    },
    {
      label: 'Role',
      href: '/supplier/roles',
    },
  ];

  const [categoryPosition, setCategoryPosition] = useState<number | null>(null);
  const [subcategoryPosition, setSubcategoryPosition] = useState<number | null>(null);
  const [childCategoryPosition, setChildCategoryPosition] = useState<number | null>(null);

  useEffect(() => {
    // Fetch positions for categories, subcategories, and child categories
    const fetchPositions = async () => {
      try {
        // Fetch category position count
        const token = localStorage.getItem('adminToken');
        const catResponse = await fetch('/api/admin/categories', {
          headers: {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` }),
          },
          credentials: 'include',
        });
        if (catResponse.ok) {
          const catData = await catResponse.json();
          const categories = Array.isArray(catData.categories) ? catData.categories : [];
          const maxCatPosition = categories.length > 0 
            ? Math.max(...categories.map((cat: any) => cat.position || 0), 0)
            : 0;
          setCategoryPosition(maxCatPosition + 1);
        }

        // Fetch subcategory position count
        const subcatResponse = await fetch('/api/admin/subcategories', {
          headers: {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` }),
          },
          credentials: 'include',
        });
        if (subcatResponse.ok) {
          const subcatData = await subcatResponse.json();
          const subcategories = Array.isArray(subcatData.subcategories) ? subcatData.subcategories : [];
          const maxSubcatPosition = subcategories.length > 0
            ? Math.max(...subcategories.map((subcat: any) => subcat.position || 0), 0)
            : 0;
          setSubcategoryPosition(maxSubcatPosition + 1);
        }

        // Fetch child category position count
        const childResponse = await fetch('/api/admin/child-categories', {
          headers: {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` }),
          },
          credentials: 'include',
        });
        if (childResponse.ok) {
          const childData = await childResponse.json();
          const childCategories = Array.isArray(childData.childCategories) ? childData.childCategories : [];
          const maxChildPosition = childCategories.length > 0
            ? Math.max(...childCategories.map((child: any) => child.position || 0), 0)
            : 0;
          setChildCategoryPosition(maxChildPosition + 1);
        }
      } catch (error) {
        console.error('Failed to fetch positions:', error);
      }
    };

    if (mounted) {
      fetchPositions();
    }
  }, [mounted]);

  const productsSubmenu = [
    {
      label: 'Add Product',
      href: '/supplier/products/add',
    },
    {
      label: 'All Products',
      href: '/supplier/products',
    },
    {
      label: 'Attributes',
      href: '/supplier/attributes',
    },
    {
      label: 'Category',
      href: '/supplier/categories',
      showPosition: true,
      position: categoryPosition,
      hideForVendor: true,
    },
    {
      label: 'Subcategory',
      href: '/supplier/subcategories',
      showPosition: true,
      position: subcategoryPosition,
      hideForVendor: true,
    },
    {
      label: 'Child Category',
      href: '/supplier/child-categories',
      showPosition: true,
      position: childCategoryPosition,
      hideForVendor: true,
    },
    {
      label: 'Position',
      href: '/supplier/positions',
      hideForVendor: true,
    },
    {
      label: 'Brand',
      href: '/supplier/brands',
      hideForVendor: true,
    },
    {
      label: 'Tag',
      href: '/supplier/tags',
      hideForVendor: true,
    },
  ];

  // Filter productsSubmenu based on user role
  const filteredProductsSubmenu = useMemo(() => {
    const userRole = userData?.role || 'admin';
    if (userRole === 'vendor') {
      return productsSubmenu.filter(item => !item.hideForVendor);
    }
    return productsSubmenu;
  }, [userData?.role]);

  const cmsSubmenu = [
    {
      label: 'Hero Banners',
      href: '/supplier/cms/hero-banners',
    },
    {
      label: 'Quality Banners',
      href: '/supplier/cms/quality-banners',
    },
    {
      label: 'Seasonal Banners',
      href: '/supplier/cms/seasonal-banners',
    },
    {
      label: 'Monthly Banners',
      href: '/supplier/cms/monthly-banners',
    },
    {
      label: 'Testimonial Slides',
      href: '/supplier/cms/testimonial-slides',
    },
    {
      label: 'Promo Section',
      href: '/supplier/cms/promo-section',
    },
    {
      label: 'Privacy Policy',
      href: '/supplier/cms/privacy-policy',
    },
    {
      label: 'Terms & Conditions',
      href: '/supplier/cms/terms-conditions',
    },
    {
      label: 'Refund & Return Policy',
      href: '/supplier/cms/refund-return',
    },
    {
      label: 'Cancellation Policy',
      href: '/supplier/cms/cancellation',
    },
    {
      label: 'Shipping Policy',
      href: '/supplier/cms/shipping',
    },
    {
      label: 'Blog',
      href: '/supplier/cms/blog',
    },
    {
      label: 'Footer Pages',
      href: '/supplier/cms/footer-pages',
    },
    {
      label: 'SEO Settings',
      href: '/supplier/cms/seo',
    },
  ];

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const brandName = settings.siteName || 'E-commerce';
  const brandLogo = settings.logo;
  const brandInitials = useMemo(() => getInitials(brandName), [brandName]);

  if (!mounted) {
    return null;
  }

  return (
    <aside
      className={`app-sidebar ${isOpen ? 'w-64' : 'w-20'} z-40 flex min-h-screen shrink-0 flex-col border-r border-violet-100 bg-white shadow-[4px_0_24px_rgba(47,27,67,0.04)] transition-all duration-300`}>
      <div className='flex min-h-16 items-center justify-between border-b border-violet-100 p-4'>
        {isOpen ? (
          <>
            <div className='flex min-w-0 items-center gap-2.5'>
              <div
                className='flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-base font-bold text-white'
                style={brandBadgeStyle}>
                {loading ? <div className='h-full w-full animate-pulse bg-gray-200' /> : null}

                {brandLogo ? (
                  <img
                    src={brandLogo}
                    alt={brandName}
                    className={`h-full w-full object-contain transition-opacity duration-300 ${loading ? 'opacity-0' : 'opacity-100'}`}
                  />
                ) : (
                  !loading && <span>{brandInitials}</span>
                )}
              </div>
              {loading ? (
                <div className='h-4 w-24 animate-pulse rounded bg-gray-200' />
              ) : (
                <div className='sidebar-brand-copy min-w-0'>
                  <p className='truncate text-base font-bold text-violet-800'>{brandName || 'TRYVVO'}</p>
                  <p className='truncate text-[11px] font-medium text-slate-500'>E-Commerce Supplier</p>
                </div>
              )}
            </div>
            <button onClick={toggleSidebar} className='p-1.5 rounded-lg hover:bg-gray-50 transition-colors' aria-label='Collapse sidebar'>
              <ChevronLeft className='w-5 h-5 text-gray-600' />
            </button>
          </>
        ) : (
          <button onClick={toggleSidebar} className='w-full flex flex-col items-center gap-2' aria-label='Expand sidebar'>
            <div
              className='w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold text-base overflow-hidden relative'
             >
              {/* Skeleton Loader */}
              {loading && <div className='absolute inset-0 bg-gray-200 animate-pulse' />}

              {brandLogo ? (
                <img
                  src={brandLogo}
                  alt={brandName}
                  className={`h-full w-full object-contain transition-opacity duration-300 ${loading ? 'opacity-0' : 'opacity-100'}`}
                />
              ) : (
                !loading && <span>{brandInitials}</span>
              )}
            </div>

            <ChevronRight className='w-4 h-4 text-gray-600' />
          </button>
        )}
      </div>

      {isOpen && <div className='sidebar-section-label px-5 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400'>Workspace</div>}

      <nav className='scrollbar-thin flex-1 space-y-1 overflow-y-auto px-3 py-2'>
        {filteredMenuItems.map(item => {
          const isActive = item.href === '/supplier' ? pathname === '/supplier' : pathname === item.href || pathname.startsWith(item.href + '/');
          const IconComponent = item.icon;

          if (item.submenu && item.type === 'vendors') {
            return (
              <div key={item.href} className='relative'>
                <button
                  onClick={() => {
                    if (isOpen) {
                      setVendorsOpen(!vendorsOpen);
                    }
                  }}
                  className={`w-full relative flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 group ${
                    isOpen ? '' : 'justify-center'
                  } ${pathname.startsWith('/supplier/vendors') ? 'text-white font-medium' : 'text-gray-700 hover:bg-gray-50'}`}
                  style={
                    pathname.startsWith('/supplier/vendors')
                      ? {
                          backgroundColor: primaryColor,
                        }
                      : undefined
                  }
                  title={!isOpen ? item.label : undefined}>
                  <IconComponent className='w-5 h-5 flex-shrink-0' />

                  {isOpen && (
                    <>
                      <span className=' truncate text-sm'>{item.label}</span>

                      {pendingVendorCount > 0 && (
                        <Badge className='bg-red-500 hover:bg-red-600 text-white px-2 py-0.5 text-xs font-bold rounded-full flex-shrink-0'>
                          {pendingVendorCount}
                        </Badge>
                      )}

                      <ChevronDown className={`w-4 h-4 flex-shrink-0 transition-transform ${vendorsOpen ? 'rotate-180' : ''}`} />
                    </>
                  )}
                </button>

                {isOpen && vendorsOpen && (
                  <div className='mt-2 space-y-0 relative pl-4'>
                    <div className='absolute left-0 top-0 bottom-0 w-0.5 border-l-2 border-dashed' style={{ borderColor: primaryColor }}></div>
                    {vendorSubmenu.map((subItem, index) => {
                      const subHref = subItem.href.split('?')[0];
                      const subParams = subItem.href.includes('?') ? subItem.href.split('?')[1] : '';
                      const currentStatus = searchParams.get('status') || '';

                      let isSubActive = false;
                      if (subItem.href.includes('?status=')) {
                        const statusParam = subItem.href.split('status=')[1];
                        isSubActive = pathname === subHref && currentStatus === statusParam;
                      } else {
                        isSubActive = pathname === subHref && !currentStatus;
                      }

                      return (
                        <Link
                          key={subItem.href}
                          href={subItem.href}
                          className={`relative flex items-center gap-3 py-2.5 pl-6 transition-all duration-200 text-sm font-medium ${
                            isSubActive 
                              ? 'text-gray-900 font-semibold' 
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                          style={isSubActive ? { color: primaryColor } : undefined}>
                          <div className='absolute left-0 top-1/2 -translate-y-1/2 w-3 h-0.5' style={{ backgroundColor: primaryColor }}></div>
                          <span className='flex-1 truncate text-left'>{subItem.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          if (item.submenu && item.type === 'users') {
            return (
              <div key={item.href} className='relative'>
                <button
                  onClick={() => {
                    if (isOpen) {
                      setUsersOpen(!usersOpen);
                    }
                  }}
                  className={`w-full relative flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 group ${
                    isOpen ? '' : 'justify-center'
                  } ${
                    pathname.startsWith('/supplier/users') || pathname.startsWith('/supplier/roles')
                      ? 'text-white font-medium'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                  style={
                    pathname.startsWith('/supplier/users') || pathname.startsWith('/supplier/roles')
                      ? {
                          backgroundColor: primaryColor,
                        }
                      : undefined
                  }
                  title={!isOpen ? item.label : undefined}>
                  <IconComponent className='w-5 h-5 flex-shrink-0' />

                  {isOpen && (
                    <>
                      <span className=' truncate text-sm'>{item.label}</span>
                      <ChevronDown className={`w-4 h-4 flex-shrink-0 transition-transform ${usersOpen ? 'rotate-180' : ''}`} />
                    </>
                  )}
                </button>

                {isOpen && usersOpen && (
                  <div className='mt-2 space-y-0 relative pl-4'>
                    <div className='absolute left-0 top-0 bottom-0 w-0.5 border-l-2 border-dashed' style={{ borderColor: primaryColor }}></div>
                    {usersSubmenu.map((subItem, index) => {
                      const isSubActive = pathname === subItem.href;

                      return (
                        <Link
                          key={subItem.href}
                          href={subItem.href}
                          className={`relative flex items-center gap-3 py-2.5 pl-6 transition-all duration-200 text-sm font-medium ${
                            isSubActive 
                              ? 'text-gray-900 font-semibold' 
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                          style={isSubActive ? { color: primaryColor } : undefined}>
                          <div className='absolute left-0 top-1/2 -translate-y-1/2 w-3 h-0.5' style={{ backgroundColor: primaryColor }}></div>
                          <span className='flex-1 truncate text-left'>{subItem.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          if (item.submenu && item.type === 'products') {
            const isProductsActive =
              pathname.startsWith('/supplier/products') ||
              pathname.startsWith('/supplier/attributes') ||
              pathname.startsWith('/supplier/categories') ||
              pathname.startsWith('/supplier/subcategories') ||
              pathname.startsWith('/supplier/child-categories') ||
              pathname.startsWith('/supplier/positions') ||
              pathname.startsWith('/supplier/brands') ||
              pathname.startsWith('/supplier/tags');
            return (
              <div key={item.href} className='relative'>
                <button
                  onClick={() => {
                    if (isOpen) setProductsOpen(!productsOpen);
                  }}
                  className={`w-full relative flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 group ${
                    isOpen ? '' : 'justify-center'
                  } ${isProductsActive ? 'text-white font-medium' : 'text-gray-700 hover:bg-gray-50'}`}
                  style={
                    isProductsActive
                      ? {
                          backgroundColor: primaryColor,
                        }
                      : undefined
                  }
                  title={!isOpen ? item.label : undefined}>
                  <IconComponent className='w-5 h-5 flex-shrink-0' />
                  {isOpen && (
                    <>
                      <span className=' truncate text-sm'>{item.label}</span>
                      <ChevronDown className={`w-4 h-4 flex-shrink-0 transition-transform ${productsOpen ? 'rotate-180' : ''}`} />
                    </>
                  )}
                </button>

                {isOpen && productsOpen && (
                  <div className='mt-2 space-y-0 relative pl-4'>
                    <div className='absolute left-0 top-0 bottom-0 w-0.5 border-l-2 border-dashed' style={{ borderColor: primaryColor }}></div>
                    {filteredProductsSubmenu.map((subItem, index) => {
                      const isSubActive = subItem.href === '/supplier/products' ? pathname === '/supplier/products' : pathname === subItem.href;

                      return (
                        <Link
                          key={subItem.href}
                          href={subItem.href}
                          className={`relative flex items-center justify-between gap-3 py-2.5 pl-6 transition-all duration-200 text-sm font-medium ${
                            isSubActive 
                              ? 'text-gray-900 font-semibold' 
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                          style={isSubActive ? { color: primaryColor } : undefined}>
                          <div className='absolute left-0 top-1/2 -translate-y-1/2 w-3 h-0.5' style={{ backgroundColor: primaryColor }}></div>
                          <span className='flex-1 truncate text-left'>{subItem.label}</span>
                          {subItem.showPosition && subItem.position !== null && (
                            <Badge 
                              variant="secondary" 
                              className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 font-normal"
                            >
                              Pos: {subItem.position}
                            </Badge>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          if (item.submenu && item.type === 'cms') {
            const isCmsActive =
              pathname.startsWith('/supplier/cms') ||
              pathname.startsWith('/supplier/banners') ||
              pathname.startsWith('/supplier/policies') ||
              pathname.startsWith('/supplier/blog');
            return (
              <div key={item.href} className='relative'>
                <button
                  onClick={() => {
                    if (isOpen) setCmsOpen(!cmsOpen);
                  }}
                  className={`w-full relative flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 group ${
                    isOpen ? '' : 'justify-center'
                  } ${isCmsActive ? 'text-white font-medium' : 'text-gray-700 hover:bg-gray-50'}`}
                  style={
                    isCmsActive
                      ? {
                          backgroundColor: primaryColor,
                        }
                      : undefined
                  }
                  title={!isOpen ? item.label : undefined}>
                  <IconComponent className='w-5 h-5 flex-shrink-0' />
                  {isOpen && (
                    <>
                      <span className=' truncate text-sm'>{item.label}</span>
                      <ChevronDown className={`w-4 h-4 flex-shrink-0 transition-transform ${cmsOpen ? 'rotate-180' : ''}`} />
                    </>
                  )}
                </button>

                {isOpen && cmsOpen && (
                  <div className='mt-2 space-y-0 relative pl-4'>
                    <div className='absolute left-0 top-0 bottom-0 w-0.5 border-l-2 border-dashed' style={{ borderColor: primaryColor }}></div>
                    {cmsSubmenu.map((subItem) => {
                      const isSubActive = pathname === subItem.href || pathname.startsWith(subItem.href + '/');

                      return (
                        <Link
                          key={subItem.href}
                          href={subItem.href}
                          className={`relative flex items-center gap-3 py-2.5 pl-6 transition-all duration-200 text-sm font-medium ${
                            isSubActive 
                              ? 'text-gray-900 font-semibold' 
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                          style={isSubActive ? { color: primaryColor } : undefined}>
                          <div className='absolute left-0 top-1/2 -translate-y-1/2 w-3 h-0.5' style={{ backgroundColor: primaryColor }}></div>
                          <span className='flex-1 truncate text-left'>{subItem.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 group ${
                isOpen ? '' : 'justify-center'
              } ${isActive ? 'text-white font-medium' : 'text-gray-700 hover:bg-gray-50'}`}
              style={
                isActive
                  ? {
                      backgroundColor: primaryColor,
                    }
                  : undefined
              }
              title={!isOpen ? item.label : undefined}>
              <IconComponent className='w-5 h-5 flex-shrink-0' />

              {isOpen && (
                <>
                  <span className='flex-1 truncate text-sm'>{item.label}</span>

                  {item.badge && (
                    <Badge className='ml-auto bg-red-500 hover:bg-red-600 text-white px-2 py-0.5 text-xs font-bold rounded-full flex-shrink-0'>
                      {item.badge}
                    </Badge>
                  )}
                </>
              )}
            </Link>
          );
        })}
      </nav>

      <div className='border-t border-[#EDE7F6] p-3'>
        <div
          className={`flex items-center gap-3 rounded-xl px-3 py-3 transition-all ${
            isOpen ? 'bg-[#F6F1FC]' : 'hover:bg-[#F6F1FC]'
          }`}>
          <div
            className='flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold text-white'
            style={brandBadgeStyle}>
            {userData ? getInitials(userData.name) : brandInitials}
          </div>

          {isOpen && (
            <div className='sidebar-profile-copy min-w-0 flex-1 cursor-pointer'>
              <p className='truncate text-sm font-semibold text-[#1F1535]'>{userData?.name || 'Admin'}</p>
              <p className='text-[11px] font-medium text-[#6B6480]'>Seller Account</p>
              <button
                onClick={handleLogout}
                className='mt-1 flex cursor-pointer items-center gap-2 text-xs font-medium text-[#6B6480] transition-colors hover:text-red-600'>
                <LogOut className='h-3.5 w-3.5' />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
