"use client";

import { useState, useRef, useEffect } from "react";
import { Check, ChevronDown, Loader2, X } from "lucide-react";

export interface AutocompleteOption {
  id: string;
  label: string;
  sublabel?: string | null;
  badge?: string | null;
  meta?: Record<string, any>;
}

interface RealtimeAutocompleteInputProps {
  id?: string;
  label: string;
  required?: boolean;
  value: string;
  selectedId: string;
  placeholder: string;
  icon: React.ReactNode;
  options: AutocompleteOption[];
  isLoading?: boolean;
  emptyMessage?: string;
  onChangeText: (text: string) => void;
  onSelect: (option: AutocompleteOption) => void;
  onClear?: () => void;
  onFocusOpen?: () => void;
  rightBadge?: React.ReactNode;
}

export default function RealtimeAutocompleteInput({
  id,
  label,
  required = false,
  value,
  selectedId,
  placeholder,
  icon,
  options,
  isLoading = false,
  emptyMessage = "Tidak ada data yang cocok.",
  onChangeText,
  onSelect,
  onClear,
  onFocusOpen,
  rightBadge,
}: RealtimeAutocompleteInputProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleSelectOption = (opt: AutocompleteOption) => {
    onSelect(opt);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setIsOpen(true);
      setHighlightedIndex(0);
      return;
    }

    if (!isOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1 < options.length ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : options.length - 1));
    } else if (e.key === "Enter" && highlightedIndex >= 0 && options[highlightedIndex]) {
      e.preventDefault();
      handleSelectOption(options[highlightedIndex]);
    } else if (e.key === "Escape") {
      setIsOpen(false);
      setHighlightedIndex(-1);
    }
  };

  const isSelected = Boolean(selectedId);

  return (
    <div className="space-y-1.5 relative" ref={containerRef}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-bold text-slate-700 tracking-wide">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
        {rightBadge ? (
          rightBadge
        ) : isSelected ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            <Check className="w-3 h-3" /> Terverifikasi DB
          </span>
        ) : value.trim().length > 0 ? (
          <span className="text-[11px] font-medium text-amber-600">
            Pilih dari daftar rekomendasi
          </span>
        ) : null}
      </div>

      <div className="relative flex items-center">
        <div className="absolute left-4 pointer-events-none flex items-center">{icon}</div>

        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          autoComplete="off"
          value={value}
          required={required}
          placeholder={placeholder}
          onFocus={() => {
            setIsOpen(true);
            if (onFocusOpen) onFocusOpen();
          }}
          onChange={(e) => {
            onChangeText(e.target.value);
            setIsOpen(true);
            setHighlightedIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          className={`w-full pl-12 pr-16 py-3.5 bg-slate-50/70 hover:bg-slate-50 border focus:bg-white rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none transition-all duration-200 shadow-xs ${
            isSelected
              ? "border-emerald-300 focus:border-emerald-500"
              : "border-slate-200 focus:border-blue-500"
          }`}
        />

        <div className="absolute right-3 flex items-center gap-1">
          {isLoading && <Loader2 className="w-4 h-4 animate-spin text-blue-500" />}

          {!isLoading && value.length > 0 && (
            <button
              type="button"
              aria-label={`Hapus ${label}`}
              onClick={() => {
                if (onClear) onClear();
                else onChangeText("");
                setIsOpen(true);
              }}
              className="w-6 h-6 rounded-full hover:bg-slate-200/80 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            aria-label={`Tampilkan daftar ${label}`}
            onClick={() => {
              const next = !isOpen;
              setIsOpen(next);
              if (next && onFocusOpen) onFocusOpen();
            }}
            className="w-6 h-6 rounded-full hover:bg-slate-200/80 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {isLoading && options.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Mencari data di database...</span>
            </div>
          ) : options.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">{emptyMessage}</div>
          ) : (
            <ul role="listbox" className="max-h-56 overflow-y-auto divide-y divide-slate-100 py-1">
              {options.map((opt, idx) => {
                const active = opt.id === selectedId;
                const highlighted = idx === highlightedIndex;
                return (
                  <li key={opt.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseDown={(e) => {
                        // Gunakan onMouseDown agar tidak terpotong blur input
                        e.preventDefault();
                        handleSelectOption(opt);
                      }}
                      className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                        active
                          ? "bg-blue-50 text-blue-900"
                          : highlighted
                          ? "bg-slate-100 text-slate-900"
                          : "hover:bg-slate-50 text-slate-800"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-semibold truncate">
                            {opt.label}
                          </span>
                          {opt.badge && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.sublabel && (
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {opt.sublabel}
                          </p>
                        )}
                      </div>
                      {active && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
