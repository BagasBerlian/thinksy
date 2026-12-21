"use client";

import { useState } from "react";
import {
  LayoutDashboard,
  Calendar,
  Database,
  Layers,
  Settings,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Users,
} from "lucide-react";

export type AdminNavView =
  | "dashboard"
  | "calendar"
  | "data_siswa"
  | "data_guru"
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
  const [isManagementDataOpen, setIsManagementDataOpen] = useState(true);

  if (!isOpen) return null;

  const handleSelect = (view: AdminNavView) => {
    if (onCloseMobile) onCloseMobile();
    onSelectView(view);
  };

  const isDataActive = activeView === "data_siswa" || activeView === "data_guru";

  const renderItem = (
    id: AdminNavView,
    label: string,
    Icon: typeof LayoutDashboard
  ) => {
    const isActive = activeView === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => handleSelect(id)}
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
        <span className="truncate">{label}</span>
      </button>
    );
  };

  return (
    <aside className="fixed top-16 left-0 bottom-0 w-68 sm:w-72 bg-white border-r border-slate-200/80 z-30 flex flex-col py-3 select-none overflow-y-auto">
      <div className="space-y-1">
        {renderItem("dashboard", "Dashboard", LayoutDashboard)}
        {renderItem("calendar", "Calendar", Calendar)}

        {/* Management Data (Accordion dengan sub-tab menjorok ke dalam) */}
        <div className="pt-0.5">
          <button
            type="button"
            onClick={() => {
              const nextOpen = !isManagementDataOpen;
              setIsManagementDataOpen(nextOpen);
              if (nextOpen && !isDataActive) {
                handleSelect("data_siswa");
              }
            }}
            className={`w-full flex items-center justify-between px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
              isDataActive && !isManagementDataOpen
                ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
                : "text-[#444746] hover:bg-slate-100/80"
            }`}
          >
            <div className="flex items-center gap-4 min-w-0">
              <Database
                className={`w-5 h-5 shrink-0 ${
                  isDataActive ? "text-[#041E49]" : "text-[#444746]"
                }`}
              />
              <span className="truncate">Management Data</span>
            </div>
            {isManagementDataOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {isManagementDataOpen && (
            <div className="space-y-1 pt-0.5">
              <button
                type="button"
                onClick={() => handleSelect("data_siswa")}
                className={`w-full flex items-center gap-3.5 pl-12 pr-6 py-2.5 rounded-r-full mr-3 text-sm transition cursor-pointer text-left ${
                  activeView === "data_siswa"
                    ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
                    : "text-[#444746] hover:bg-slate-100/80 font-medium"
                }`}
              >
                <GraduationCap
                  className={`w-4 h-4 shrink-0 ${
                    activeView === "data_siswa" ? "text-[#041E49]" : "text-[#444746]"
                  }`}
                />
                <span className="truncate">Data Siswa</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelect("data_guru")}
                className={`w-full flex items-center gap-3.5 pl-12 pr-6 py-2.5 rounded-r-full mr-3 text-sm transition cursor-pointer text-left ${
                  activeView === "data_guru"
                    ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
                    : "text-[#444746] hover:bg-slate-100/80 font-medium"
                }`}
              >
                <Users
                  className={`w-4 h-4 shrink-0 ${
                    activeView === "data_guru" ? "text-[#041E49]" : "text-[#444746]"
                  }`}
                />
                <span className="truncate">Data Guru</span>
              </button>
            </div>
          )}
        </div>

        {renderItem("management_class", "Management Class", Layers)}
        {renderItem("pengaturan", "Pengaturan", Settings)}
      </div>
    </aside>
  );
}
