"use client";
import { useCallback, useEffect, useRef } from "react";

/** A value as it is when a toast's Undo is pressed, not as it was when the toast appeared. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => { ref.current = value; }, [value]);
  return useCallback(() => ref.current, []);
}
