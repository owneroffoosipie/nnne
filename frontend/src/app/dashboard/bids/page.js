"use client";

import { Tag } from "lucide-react";
import {
  FeatureEmptyState,
  FeaturePageBody,
  FeaturePageShell,
  TradePageHeader,
} from "@/components/FeaturePageUi";

export default function BidsPage() {
  return (
    <FeaturePageShell>
      <TradePageHeader title="Bids" subtitle="Your option bids and alerts" backHref="/dashboard/portfolio" />
      <FeaturePageBody>
        <FeatureEmptyState
          icon={Tag}
          title="No active bids"
          subtitle="Your option bids and alerts will appear here."
        />
      </FeaturePageBody>
    </FeaturePageShell>
  );
}
