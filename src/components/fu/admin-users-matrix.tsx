"use client";

import { Loader2, Save, Search, ShieldCheck, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/**
 * Matriz de roles (solo superadmin) — checkbox por recurso/rol.
 * Los roles sin asignar simplemente se desmarcan: al guardar se aplican
 * asignaciones y revocaciones de forma atómica (PATCH /api/admin/users).
 */

type MatrixRole = {
  id: string;
  name: string;
  description: string;
  permissions: Record<string, string[]>;
};

type MatrixUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  roles: string[];
  createdAt: string;
};

const RESOURCES: { id: string; label: string }[] = [
  { id: "products", label: "Productos" },
  { id: "orders", label: "Pedidos" },
  { id: "users", label: "Usuarios" },
  { id: "subscribers", label: "Suscriptores" },
  { id: "settings", label: "Configuración" },
  { id: "audit_logs", label: "Auditoría" },
];

const ACTION_LABEL: Record<string, string> = {
  read: "ver",
  create: "crear",
  update: "editar",
  delete: "eliminar",
  export: "exportar",
};

export function AdminUsersMatrix({ adminEmail }: { adminEmail: string }) {
  const [roles, setRoles] = useState<MatrixRole[]>([]);
  const [users, setUsers] = useState<MatrixUser[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "support",
  });

  const load = useCallback(async () => {
    try {
      const [rolesRes, usersRes] = await Promise.all([
        apiFetch("/api/admin/roles"),
        apiFetch("/api/admin/users"),
      ]);
      const rolesJson = await rolesRes.json();
      const usersJson = await usersRes.json();
      if (!rolesRes.ok || !rolesJson.ok) {
        throw new Error(rolesJson.error ?? "Error al cargar roles");
      }
      if (!usersRes.ok || !usersJson.ok) {
        throw new Error(usersJson.error ?? "Error al cargar usuarios");
      }
      setRoles(rolesJson.roles as MatrixRole[]);
      setUsers(usersJson.users as MatrixUser[]);
      setDrafts({});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(load);
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q)
    );
  }, [users, query]);

  const draftFor = (u: MatrixUser): string[] => drafts[u.id] ?? u.roles;

  const toggleRole = (userId: string, roleId: string) => {
    setDrafts((prev) => {
      const current = prev[userId] ?? users.find((u) => u.id === userId)?.roles ?? [];
      const next = current.includes(roleId)
        ? current.filter((r) => r !== roleId)
        : [...current, roleId];
      return { ...prev, [userId]: next };
    });
  };

  const isDirty = (u: MatrixUser): boolean => {
    const draft = draftFor(u);
    const same =
      draft.length === u.roles.length &&
      draft.every((r) => u.roles.includes(r));
    return !same;
  };

  const saveRoles = async (u: MatrixUser) => {
    setSavingId(u.id);
    try {
      const res = await apiFetch("/api/admin/users", {
        method: "PATCH",
        body: { userId: u.id, roles: draftFor(u) },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al guardar");
      }
      toast.success(`Roles de ${u.email} actualizados`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setSavingId(null);
    }
  };

  const createStaff = async () => {
    setCreating(true);
    try {
      const res = await apiFetch("/api/admin/users", {
        method: "POST",
        body: {
          name: form.name,
          email: form.email,
          phone: form.phone || null,
          password: form.password,
          role: form.role,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al crear");
      }
      toast.success(`${form.email} creado con rol ${form.role}`);
      setForm({ name: "", email: "", phone: "", password: "", role: "support" });
      setShowCreate(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al crear");
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="mt-10 flex min-h-[240px] items-center justify-center rounded-[2rem] border border-ink/8 bg-white/85">
        <Loader2 className="h-6 w-6 animate-spin text-gold-deep" />
      </div>
    );
  }

  const staffRoles = roles.filter((r) => r.id !== "customer");

  return (
    <div className="mt-10 space-y-8">
      {/* Barra de acciones */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o correo…"
            aria-label="Buscar usuarios"
            className="focusable h-11 w-full rounded-full border border-ink/15 bg-white pl-10 pr-4 text-[13px] text-ink"
          />
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-transparent bg-gold-gradient px-5 text-[13px] font-semibold text-ink transition-transform hover:scale-[1.02]"
        >
          <UserPlus className="h-4 w-4" />
          {showCreate ? "Cancelar" : "Nuevo miembro"}
        </button>
      </div>

      {/* Alta de miembro del equipo */}
      {showCreate && (
        <div className="grid gap-3 rounded-2xl border border-gold/30 bg-pearl-deep/40 p-5 sm:grid-cols-2">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nombre"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <input
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="correo@fuperfumes.com"
            type="email"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="Teléfono (opcional)"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            aria-label="Rol inicial"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          >
            {staffRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.id})
              </option>
            ))}
          </select>
          <input
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Contraseña temporal (12+, May., núm., símbolo)"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink sm:col-span-2"
          />
          <div className="sm:col-span-2">
            <button
              onClick={createStaff}
              disabled={creating}
              className="focusable inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-[13px] font-semibold text-pearl disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Crear con rol asignado
            </button>
          </div>
        </div>
      )}

      {/* Matriz de roles */}
      <section className="overflow-hidden rounded-[2rem] border border-ink/8 bg-white/85 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        {/* Cabecera */}
        <div className="hidden border-b border-ink/8 bg-pearl-deep/40 px-5 py-4 lg:block">
          <div className="grid grid-cols-[minmax(220px,1.4fr)_repeat(auto-fit,minmax(130px,1fr))] items-end gap-3">
            <span className="kicker text-[9px] text-muted-foreground">Usuario</span>
            {staffRoles.map((r) => (
              <div key={r.id} className="text-center" title={r.description}>
                <p className="text-[12px] font-semibold text-ink">{r.name}</p>
                <p className="mt-0.5 text-[9.5px] leading-tight text-muted-foreground">
                  {r.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="fu-scroll max-h-[640px] overflow-y-auto">
          {filtered.map((u) => {
            const draft = draftFor(u);
            const primary = u.email === adminEmail;
            const dirty = isDirty(u);
            return (
              <div
                key={u.id}
                className={cn(
                  "border-b border-ink/6 px-5 py-4 transition-colors last:border-0",
                  dirty ? "bg-gold/8" : "hover:bg-pearl-deep/20"
                )}
              >
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(220px,1.4fr)_repeat(auto-fit,minmax(130px,1fr))] lg:items-center">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-ink">
                      {u.name}
                      {primary && (
                        <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-pearl">
                          Primaria
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {u.email}
                    </p>
                  </div>
                  {staffRoles.map((r) => {
                    const checked = draft.includes(r.id);
                    const locked =
                      primary || u.email === adminEmail; // cuenta primaria / propio usuario
                    return (
                      <label
                        key={r.id}
                        className={cn(
                          "flex cursor-pointer items-center justify-center gap-2 rounded-lg px-2 py-1.5 transition-colors lg:justify-center",
                          checked && "bg-gold/15"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={() => toggleRole(u.id, r.id)}
                          aria-label={`${r.name} para ${u.email}`}
                          className="h-4 w-4 accent-gold"
                        />
                        <span className="text-[11px] text-ink/70 lg:hidden">
                          {r.name}
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Detalle de permisos efectivos + guardar */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10.5px] leading-relaxed text-muted-foreground">
                    {staffRoles
                      .filter((r) => draft.includes(r.id))
                      .flatMap((r) =>
                        Object.entries(r.permissions).map(
                          ([res, acts]) =>
                            `${RESOURCES.find((x) => x.id === res)?.label ?? res}: ${acts
                              .map((a) => ACTION_LABEL[a] ?? a)
                              .join(", ")}`
                        )
                      )
                      .join(" · ") || "Sin permisos administrativos (solo cliente)"}
                  </p>
                  {dirty && (
                    <button
                      onClick={() => saveRoles(u)}
                      disabled={savingId === u.id}
                      className="focusable inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[12px] font-semibold text-pearl transition-opacity hover:opacity-85 disabled:opacity-60"
                    >
                      {savingId === u.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Guardar roles
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="px-5 py-10 text-center text-[12.5px] text-muted-foreground">
              Sin resultados para «{query}».
            </p>
          )}
        </div>
      </section>

      {/* Referencia de matriz por rol */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        <h3 className="font-serif text-lg font-semibold text-ink">
          Referencia rápida de permisos
        </h3>
        {/* AUDITORÍA A2 — la matriz rol×recursos también desplaza en <lg */}
        <div className="fu-scroll mt-4 max-h-72 overflow-auto">
          <table className="w-full min-w-[640px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-ink/10 text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-3">Rol</th>
                {RESOURCES.map((r) => (
                  <th key={r.id} className="py-2 pr-3 font-medium">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {staffRoles.map((r) => (
                <tr key={r.id} className="border-b border-ink/6 last:border-0">
                  <td className="py-2.5 pr-3 font-semibold text-ink">
                    {r.name}
                    <span className="block text-[9.5px] font-normal text-muted-foreground">
                      {r.id}
                    </span>
                  </td>
                  {RESOURCES.map((res) => {
                    const acts = r.permissions[res.id];
                    return (
                      <td key={res.id} className="py-2.5 pr-3">
                        {acts ? (
                          <span className="font-mono text-[10px] text-success">
                            {acts.map((a) => ACTION_LABEL[a] ?? a).join("·")}
                          </span>
                        ) : (
                          <span className="text-ink/25">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
