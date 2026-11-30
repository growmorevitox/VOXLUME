import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { StocksView } from "@/components/modules/stocks/StocksView";

export const metadata: Metadata = { title: "Stocks" };

export default function StocksPage() {
  return (
    <>
      <PageHeader title="Stocks" sub="Research dashboard · NSE · BSE · US" />
      <StocksView />
    </>
  );
}
