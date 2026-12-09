import { QueryClient } from '@tanstack/react-query'

/** The app's server-data cache (App.tsx provides it). Emptied on sign-out, so the next account never sees this one's data. */
export const queryClient = new QueryClient()
