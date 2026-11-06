import { createContext, useContext } from 'react'
import type { Me, Section } from '../shared/types'

// The signed-in person, set once by the sign-in gate in main.tsx.
export const MeContext = createContext<Me | null>(null)

export function useMe(): Me {
  const me = useContext(MeContext)
  if (!me) throw new Error('useMe outside the signed-in app')
  return me
}

export const can = (me: Me, section: Section) => me.access.includes(section)
