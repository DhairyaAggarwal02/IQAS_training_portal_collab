import { useSearchParams } from "react-router-dom";
import { useRef } from "react";

// Collect related navigation changes into one URL update (for example opening
// a course and selecting its payments section in the same click).
export default function useQueryState() {
  const [params, setParams] = useSearchParams();
  const pending = useRef(null);
  const state = (key, fallback) => [
    params.get(key) ?? fallback,
    (value) => {
      if (!pending.current) {
        pending.current = new URLSearchParams(params);
        queueMicrotask(() => {
          const next = pending.current;
          pending.current = null;
          setParams(next);
        });
      }
      if (value === null || value === undefined || value === "")
        pending.current.delete(key);
      else pending.current.set(key, String(value));
    },
  ];
  return state;
}
