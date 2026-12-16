"use client";

import { useState, useEffect, useRef } from "react";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { useActivePoll } from "@/lib/use-active-poll";
import Link from "next/link";

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  link: string | null;
  createdAt: string;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const { t, locale, dir } = useI18n();

  // Lightweight periodic poll: just the unread badge count.
  const fetchCount = () => {
    fetch("/api/notifications?countOnly=true")
      .then((r) => r.json())
      .then((data) => setUnreadCount(data.unreadCount || 0))
      .catch(() => {});
  };

  // Full list — loaded only when the dropdown is opened.
  const fetchList = () => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((data) => {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      })
      .catch(() => {});
  };

  // Poll the badge count every 5 min, but sleep while the tab is idle/hidden.
  useActivePoll(fetchCount, 300000);

  // Load the actual notifications only when the user opens the dropdown.
  useEffect(() => {
    if (open) fetchList();
  }, [open]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  const markRead = async (id: string) => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  const timeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return t("now");
    if (mins < 60) {
      return locale === "ar" ? `${t("ago")} ${mins} ${t("minutesAgo")}` : `${mins}${t("minutesAgo")}`;
    }
    const hours = Math.floor(mins / 60);
    if (hours < 24) {
      return locale === "ar" ? `${t("ago")} ${hours} ${t("hoursAgo")}` : `${hours}${t("hoursAgo")}`;
    }
    const days = Math.floor(hours / 24);
    return locale === "ar" ? `${t("ago")} ${days} ${t("daysAgo")}` : `${days}${t("daysAgo")}`;
  };

  const typeColor: Record<string, string> = {
    info: "bg-blue-100 text-blue-700",
    success: "bg-green-100 text-green-700",
    warning: "bg-yellow-100 text-yellow-700",
    error: "bg-red-100 text-red-700",
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 text-gray-500 hover:text-gray-700 transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -left-0.5 w-4.5 h-4.5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className={cn(
          "absolute top-full mt-2 w-80 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-50",
          dir === "rtl" ? "left-0" : "right-0"
        )}>
          <div className="flex items-center justify-between p-3 border-b border-gray-100 dark:border-gray-700">
            <h3 className="font-bold text-sm">{t("notificationsTitle")}</h3>
            {unreadCount > 0 && (
              <button onClick={markAllRead} className="text-xs text-blue-600 hover:text-blue-800 font-semibold">
                {t("readAll")}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="text-center text-sm text-gray-400 py-8">{t("noNotifications")}</p>
            ) : (
              notifications.map((n) => {
                const inner = (
                  <div
                    key={n.id}
                    onClick={() => !n.isRead && markRead(n.id)}
                    className={cn(
                      "p-3 border-b border-gray-50 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer transition-colors",
                      !n.isRead && "bg-blue-50/50 dark:bg-blue-900/20"
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-bold mt-0.5", typeColor[n.type] || typeColor.info)}>
                        {n.type === "success" ? "✓" : n.type === "warning" ? "!" : n.type === "error" ? "✕" : "i"}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold truncate">{n.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                        <p className="text-[10px] text-gray-400 mt-1">{timeAgo(n.createdAt)}</p>
                      </div>
                      {!n.isRead && <span className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 shrink-0" />}
                    </div>
                  </div>
                );
                return n.link ? <Link key={n.id} href={n.link}>{inner}</Link> : <div key={n.id}>{inner}</div>;
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
