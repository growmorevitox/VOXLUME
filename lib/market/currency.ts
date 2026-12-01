import type { WatchItem } from "@/lib/types";

export const currencyFor = (exchange: WatchItem["exchange"]) => (exchange === "US" ? "$" : "₹");
