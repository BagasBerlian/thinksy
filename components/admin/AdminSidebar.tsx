"use client";

import {
  Home,
  Users,
  Layers,
  Settings,
} from "lucide-react";

export type AdminNavView =
  | "home"
  | "kelola_guru"
  | "kelola_kelas"
  | "pengaturan";

interface AdminSidebarProps {
  isOpen?: boolean;
  activeView: AdminNavView;
  onSelectView: (view: AdminNavView) => void;
  onCloseMobile?: () => void;
  guruCount?: number;
  kelasCount?: number;
}

export default function AdminSidebar({
  isOpen = true,
  activeView,
  onSelectView,
  onCloseMobile,
  guruCount,
  kelasCount,
}: AdminSidebarProps) {
  if (!isOpen) return null;

  const handleSelect = (view: AdminNavView) => {
    if (onCloseMobile) onCloseMobile();
    onSelectView(view);
  };

  const navItems: Array<{
    id: AdminNavView;
    label: string;
    icon: typeof Home;
    badge?: string;
    badgeClass?: string;
  }> = [
    {
      id: "home",
      label: "Home",
      icon: Home,
    },
    {
      id: "kelola_guru",
      label: "Kelola Guru",
      icon: Users,
      badge: typeof guruCount === "number" ? String(guruCount) : "Supabase",
      badgeClass: "bg-[#E8F0FE] text-[#1967D2]",
    },
    {
      id: "kelola_kelas",
      label: "Kelola Kelas",
      icon: Layers,
      badge: typeof kelasCount === "number" ? `${kelasCount} Kelas` : "Aktif",
      badgeClass: "bg-[#E6F4EA] text-[#137333]",
    },
    {
      id: "pengaturan",
      label: "Pengaturan",
      icon: Settings,
    },
  ];

  return (
    <aside className="fixed top-16 left-0 bottom-0 w-68 sm:w-72 bg-white border-r border-slate-200/80 z-30 flex flex-col py-3 select-none overflow-y-auto">
      <div className="space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
                isActive
                  ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
                  : "text-[#444746] hover:bg-slate-100/80"
              }`}
            >
              <div className="flex items-center gap-4 min-w-0">
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    isActive ? "text-[#041E49]" : "text-[#444746]"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </div>
              {item.badge && (
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                    item.badgeClass || "bg-slate-100 text-slate-700"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
