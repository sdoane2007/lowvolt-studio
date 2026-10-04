"use client";
import { useCallback, useMemo, useState, type SetStateAction } from "react";
import { pageItems, replacePageItems, type PageItem } from "./print-pages";
export function usePageItems<T extends PageItem>(page: number) {
  const [all, setAll] = useState<T[]>([]);
  const current = useMemo(() => pageItems(all, page), [all, page]);
  const setCurrent = useCallback((action: SetStateAction<T[]>) => {
    setAll(items => replacePageItems(items, page, typeof action === "function" ? action(pageItems(items, page)) : action));
  }, [page]);
  return [current, setCurrent, all, setAll] as const;
}
