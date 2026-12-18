"use client";

import {
  LayoutDashboard,
  Calendar,
  Database,
  Layers,
  Settings,
} from "lucide-react";

export type AdminNavView =
  | "dashboard"
  | "calendar"
  | "management_data"
  | "management_class"
  | "pengaturan";

interface AdminSidebarProps {
  isOpen?: boolean;
  activeView: AdminNavView;
  onSelectView: (view: AdminNavView) => void;
  onCloseMobile?: () => void;
}

export default function AdminSidebar({
  isOpen = true,
  activeView,
  onSelectView,
  onCloseMobile,
}: AdminSidebarProps) {
  if (!isOpen) return null;

  const handleSelect = (view: AdminNavView) => {
    if (onCloseMobile) onCloseMobile();
    onSelectView(view);
  };

  const navItems: Array<{
    id: AdminNavView;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    {
      id: "dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
    },
    {
      id: "calendar",
      label: "Calendar",
      icon: Calendar,
    },
    {
      id: "management_data",
      label: "Management Data",
      icon: Database,
    },
    {
      id: "management_class",
      label: "Management Class",
      icon: Layers,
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
              className={`w-full flex items-center gap-4 px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
                isActive
                  ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
                  : "text-[#444746] hover:bg-slate-100/80"
              }`}
            >
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  isActive ? "text-[#041E49]" : "text-[#444746]"
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
