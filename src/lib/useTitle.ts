import { useEffect } from 'react'
import { useStore } from '../context/StoreContext'

/** The browser tab's title: "Page · Store name" (just the store name with no page) */
export function pageTitle(page?: string | null, storeName?: string | null): string {
  return [page, storeName].filter(Boolean).join(' · ')
}

export default function useTitle(page?: string | null): void {
  const { store } = useStore()
  const name = store?.store_name
  useEffect(() => { if (name || page) document.title = pageTitle(page, name) }, [page, name])
}
