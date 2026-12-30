import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { DEPARTMENTS, liveDepartments } from '../lib/departments'
import type { DepartmentRow } from '../types'

interface DepartmentsValue {
  rows: DepartmentRow[] | null
  live: typeof DEPARTMENTS
}

const DepartmentsContext = createContext<DepartmentsValue>({ rows: null, live: [] })

/** Men, Women and Kids with their categories and counts; `live` only those with something on sale */
export function DepartmentsProvider({ children }: { children: ReactNode }) {
  const [rows, setRows] = useState<DepartmentRow[] | null>(null)
  useEffect(() => { api<DepartmentRow[]>('/api/departments').then(setRows).catch(() => setRows([])) }, [])
  return <DepartmentsContext.Provider value={{ rows, live: liveDepartments(rows) }}>{children}</DepartmentsContext.Provider>
}

export const useDepartments = () => useContext(DepartmentsContext)
