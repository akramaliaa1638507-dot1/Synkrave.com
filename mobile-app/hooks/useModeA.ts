import { useEffect, useState } from "react";
import { probeModeA } from "@/lib/buildApi";

/** True only for Mode A testers. Everyone else keeps the screens exactly as they were. */
export function useModeA(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    probeModeA()
      .then((ok) => alive && setAvailable(ok))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return available;
}
