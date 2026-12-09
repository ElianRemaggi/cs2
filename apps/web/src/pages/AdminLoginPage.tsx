import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { useAdmin, type Admin } from "../lib/admin";

export function AdminLoginPage() {
  const admin = useAdmin();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: () => api<Admin>("/auth/login", { method: "POST", json: { email, password } }),
    onSuccess: (data) => {
      queryClient.setQueryData(["admin-me"], data);
      navigate("/admin");
    },
  });

  if (admin.data) return <Navigate to="/admin" replace />;

  function submit(event: FormEvent) {
    event.preventDefault();
    login.mutate();
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-10 max-w-sm space-y-4 rounded-lg border border-zinc-800 bg-zinc-900 p-6">
      <h1 className="text-xl font-bold">Ingreso de administrador</h1>
      <label className="block space-y-1 text-sm">
        <span>Email</span>
        <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2" />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Contraseña</span>
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2" />
      </label>
      {login.error && (
        <p className="text-sm text-red-400" role="alert">
          {login.error instanceof ApiError ? login.error.message : "No se pudo ingresar"}
        </p>
      )}
      <button disabled={login.isPending} className="w-full rounded bg-accent px-3 py-2 font-semibold text-zinc-950 disabled:opacity-50">
        {login.isPending ? "Ingresando…" : "Ingresar"}
      </button>
    </form>
  );
}
