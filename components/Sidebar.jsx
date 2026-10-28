'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';

const BUSINESS_NAV = [
  { href: '/dashboard',    label: 'Dashboard'      },
  { href: '/pos',          label: 'POS'             },
  { href: '/receipts',     label: 'Receipts'        },
  { href: '/credit-notes', label: 'Credit Notes'    },
  { href: '/debit-notes',  label: 'Debit Notes'     },
  { href: '/print',        label: 'Print'           },
  { href: '/reports',      label: 'Reports'         },
  { href: '/taxes',        label: 'Tax Management'  },
  { href: '/submit-file',  label: 'Submit File'     },
  { href: '/devices',      label: 'Devices'         },
  { href: '/users',        label: 'Users'           },
  { href: '/settings',     label: 'Settings'        },
];

const SUPERADMIN_NAV = [
  { href: '/superadmin', label: 'Businesses' },
  { href: '/settings',   label: 'Settings'   },
];

// Settings is available to ALL roles — only admin sees Devices + Users
const ROLE_LIMITS = {
  cashier: ['/dashboard', '/pos', '/receipts', '/credit-notes', '/debit-notes', '/print', '/settings'],
  manager: ['/dashboard', '/pos', '/receipts', '/credit-notes', '/debit-notes', '/print', '/reports', '/taxes', '/submit-file', '/settings'],
  admin:   null, // all items
};

export default function Sidebar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();

  const isSuperAdmin = user?.role === 'superadmin';

  let navItems;
  if (isSuperAdmin) {
    navItems = SUPERADMIN_NAV;
  } else {
    const limit = ROLE_LIMITS[user?.role];
    navItems = limit ? BUSINESS_NAV.filter(n => limit.includes(n.href)) : BUSINESS_NAV;
  }

  return (
    <>
      <style>{`
        .sidebar-nav::-webkit-scrollbar { display: none; }
        .sidebar-nav { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      <aside className="w-64 bg-brand-800 text-white flex flex-col fixed top-0 left-0 h-screen z-40">
        <div className="px-6 py-5 border-b border-brand-700 shrink-0">
          <h1 className="text-xl font-bold tracking-tight">Novabridge</h1>
          <p className="text-brand-200 text-xs mt-0.5">
            {isSuperAdmin ? 'Platform Management' : 'POS & Fiscalisation'}
          </p>
        </div>

        {!isSuperAdmin && user?.businessName && (
          <div className="px-6 py-2 bg-brand-900 text-xs text-brand-200 truncate shrink-0">
            {user.businessName}
          </div>
        )}

        <nav className="sidebar-nav flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {navItems.map(item => {
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link key={item.href} href={item.href}
                className={`flex items-center px-3 py-2 rounded-lg text-sm font-medium transition-colors
                  ${active ? 'bg-brand-600 text-white' : 'text-brand-100 hover:bg-brand-700 hover:text-white'}`}>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-brand-700 px-4 py-4 shrink-0">
          <div className="text-sm font-medium">{user?.firstName} {user?.lastName}</div>
          <div className="text-xs text-brand-300 capitalize mb-3">
            {isSuperAdmin ? 'Novabridge Admin' : user?.role}
          </div>
          <button onClick={logout} className="text-xs text-brand-300 hover:text-white transition-colors">
            Sign out →
          </button>
        </div>
      </aside>
    </>
  );
}
