"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import IsoLanding from "@/components/iso/IsoLanding";
import { getHomePathForRole, validateStoredSession } from "@/lib/authSession";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    validateStoredSession().then((session) => {
      if (cancelled || !session?.user?.role) return;
      router.replace(getHomePathForRole(session.user.role));
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return <IsoLanding />;
}
