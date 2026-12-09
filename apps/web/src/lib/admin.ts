import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "./api";

export type Admin = { id: number; email: string };

/** Sesión del admin: null si no está logueado. */
export function useAdmin() {
  return useQuery({
    queryKey: ["admin-me"],
    queryFn: () => api<Admin>("/auth/me").catch((err) => {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }),
    staleTime: 5 * 60_000,
  });
}
