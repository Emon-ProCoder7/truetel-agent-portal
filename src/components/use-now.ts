"use client";
import { useEffect, useState } from "react";

// Returns 0 until mounted so nothing time-based is baked into the prerendered page.
export function useNow(every = 15_000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
