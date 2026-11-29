"use client";

import { Box } from "lucide-react";
import { useEffect, useState } from "react";
import {
  FeatureEmptyState,
  FeaturePageBody,
  FeaturePageShell,
  TradePageHeader,
} from "@/components/FeaturePageUi";

export default function ConnectedAppsPage() {
  const [user, setUser] = useState(null);

  useEffect(() => {
    try {
      const u = localStorage.getItem("user");
      if (u) setUser(JSON.parse(u));
    } catch {}
  }, []);

  if (!user) return null;

  return (
    <FeaturePageShell>
      <TradePageHeader title="Connected apps" subtitle="Manage integrations" backHref="/dashboard/profile" />
      <FeaturePageBody>
        <FeatureEmptyState
          icon={Box}
          title="Coming soon"
          subtitle="Manage connected apps and integrations from here."
        />
      </FeaturePageBody>
    </FeaturePageShell>
  );
}
