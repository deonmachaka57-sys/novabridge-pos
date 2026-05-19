'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';

const NAV = [
  { href: '/dashboard',    label: 'Dashboard',      icon: '📊', roles: ['superadmin','admin','manager','cashier'] },
  { href: '/pos',          label: 'POS',             icon: '🛒', roles: ['superadmin','admin','manager','cashier'] },
  { href: '/receipts',     label: 'Receipts',        icon: '🧾', roles: ['superadmin','admin','manager','cashier'] },
  { href: '/credit-notes', label: 'Credit Notes',    icon: '↩️', roles: ['superadmin','admin','manager','cashier'] },
  { href: '/debit-notes',  label: 'Debit Notes',     icon: '↪️', roles: ['superadmin','admin','manager','cashier'] },
  { href: '/print',        label: 'Print',           icon: '🖨️', roles: ['superadmin','admin','manager','cashier'] },
  { href: '/reports',      label: 'Reports',         icon: '📈', roles: ['superadmin','admin','manager'] },
  { href: '/taxes',        label: 'Tax Management',  icon: '💰', roles: ['superadmin','admin','manager'] },
  { href: '/submit-file',  label: 'Submit File',     icon: '📤', roles: ['superadmin','admin','manager'] },
  { href: '/devices',      label: 'Devices',         icon: '🖥️',  roles: ['superadmin','admin','manager'] },
  { href: '/users',        label: 'Users',           icon: '👥', roles: ['superadmin','admin','manager'] },
  { href: '/settings',     label: 'Settings',        icon: '⚙️',  roles: ['superadmin','admin'] },
];

export default function Sidebar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const allowed  = NAV.filter(n => n.roles.includes(user?.role));

  return (
    <>
      {/* Hide scrollbar globally for sidebar nav */}
      <style>{`
        .sidebar-nav::-webkit-scrollbar { display: none; }
        .sidebar-nav { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      <aside className="w-64 bg-brand-800 text-white flex flex-col fixed top-0 left-0 h-screen z-40">
        {/* Logo */}
        <div className="px-6 py-5 border-b border-brand-700 shrink-0">
          <h1 className="text-xl font-bold tracking-tight">Novabridge</h1>
          <p className="text-brand-200 text-xs mt-0.5">POS & Fiscalisation</p>
        </div>

        {/* Business */}
        {user?.businessName && (
          <div className="px-6 py-2 bg-brand-900 text-xs text-brand-200 truncate shrink-0">
            🏢 {user.businessName}
          </div>
        )}

        {/* Nav — scrollable but no visible scrollbar */}
        <nav className="sidebar-nav flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {allowed.map(item => {
            const active = pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors
                  ${active ? 'bg-brand-600 text-white' : 'text-brand-100 hover:bg-brand-700 hover:text-white'}`}>
                <span className="text-base">{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* User — pinned to bottom */}
        <div className="border-t border-brand-700 px-4 py-4 shrink-0">
          <div className="text-sm font-medium">{user?.firstName} {user?.lastName}</div>
          <div className="text-xs text-brand-300 capitalize mb-3">{user?.role}</div>
          <button onClick={logout} className="text-xs text-brand-300 hover:text-white transition-colors">
            Sign out →
          </button>
        </div>
      </aside>
    </>
  );
}
