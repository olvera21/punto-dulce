import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, ShoppingCart, Package, Boxes, Tags, Truck,
  Wallet, Percent, Undo2, RefreshCw, ClipboardList, Calculator,
  TrendingUp, ShoppingBasket, Candy, History, PiggyBank,
} from 'lucide-react';

const NAV = [
  {
    section: 'General',
    items: [
      { to: '/', label: 'Panel general', icon: LayoutDashboard, end: true },
      { to: '/ventas', label: 'Punto de venta', icon: ShoppingCart },
    ],
  },
  {
    section: 'Catálogo',
    items: [
      { to: '/productos', label: 'Productos', icon: Package },
      { to: '/inventario', label: 'Inventario', icon: Boxes },
      { to: '/categorias', label: 'Categorías', icon: Tags },
      { to: '/proveedores', label: 'Proveedores', icon: Truck },
      { to: '/promociones', label: 'Promociones', icon: Percent },
    ],
  },
  {
    section: 'Operación',
    items: [
      { to: '/deudores', label: 'Fiados', icon: Wallet },
      { to: '/devoluciones', label: 'Devoluciones', icon: Undo2 },
      { to: '/recompras', label: 'Recompras', icon: RefreshCw },
      { to: '/solicitados', label: 'Solicitados', icon: ClipboardList },
      { to: '/lista-compras', label: 'Lista de compras', icon: ShoppingBasket },
    ],
  },
  {
    section: 'Reportes',
    items: [
      { to: '/cortes', label: 'Cortes de caja', icon: Calculator },
      { to: '/reinversion', label: 'Reinversión', icon: PiggyBank },
      { to: '/historial-ventas', label: 'Historial de ventas', icon: History },
      { to: '/ganancias', label: 'Ganancias', icon: TrendingUp },
    ],
  },
];

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="sidebar-brand-mark"><Candy size={18} strokeWidth={2} /></div>
        <div className="sidebar-brand-text">
          <h1>El Rincón Dulce</h1>
          <span>Punto de venta</span>
        </div>
      </div>

      {NAV.map((group) => (
        <div key={group.section}>
          <div className="sidebar-section-label">{group.section}</div>
          <nav className="sidebar-nav">
            {group.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
              >
                <Icon size={17} strokeWidth={2} />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      ))}
    </aside>
  );
}
