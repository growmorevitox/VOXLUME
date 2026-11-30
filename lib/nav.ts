import { Brain, CalendarClock, CandlestickChart, Cpu, ListChecks, MonitorPlay, Phone, Settings } from "lucide-react";

export const NAV = [
  { href: "/core", label: "Core", icon: Cpu },
  { href: "/youtube", label: "YouTube", icon: MonitorPlay },
  { href: "/meetings", label: "Meetings", icon: CalendarClock },
  { href: "/calls", label: "Calls", icon: Phone },
  { href: "/stocks", label: "Stocks", icon: CandlestickChart },
  { href: "/memory", label: "Memory", icon: Brain },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;
