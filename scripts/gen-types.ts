/**
 * Generates src/lib/supabase/database.types.ts from the migrations, offline.
 * Applies every migration to an in-process Postgres (PGlite) and introspects it,
 * emitting the same shape as `supabase gen types typescript`, with one deliberate
 * difference: NUMERIC maps to `string`, because money must never pass through a
 * JS float. Always select numeric columns as `col::text`.
 *
 *   npm run db:gen-types
 */
import { writeFileSync } from "node:fs"
import { join } from "node:path"

import { createTestDatabase } from "../supabase/tests/helpers/db"

type Col = {
  table_name: string
  column_name: string
  udt_name: string
  data_type: string
  is_nullable: string
  column_default: string | null
  is_identity: string
  is_generated: string
}

const SCALAR: Record<string, string> = {
  uuid: "string",
  text: "string",
  varchar: "string",
  bpchar: "string",
  citext: "string",
  date: "string",
  timestamptz: "string",
  timestamp: "string",
  time: "string",
  timetz: "string",
  interval: "string",
  int2: "number",
  int4: "number",
  int8: "number",
  float4: "number",
  float8: "number",
  oid: "number",
  numeric: "string",
  bool: "boolean",
  json: "Json",
  jsonb: "Json",
  bytea: "string",
  inet: "string",
}

async function main() {
  const db = await createTestDatabase()
  const q = async <T>(sql: string) => (await db.query<T>(sql)).rows

  const enums = await q<{ name: string; values: string[] }>(`
    select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as values
    from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' group by t.typname order by 1`)
  const enumNames = new Set(enums.map((e) => e.name))

  const tsType = (udt: string): string => {
    if (udt.startsWith("_")) return `${tsType(udt.slice(1))}[]`
    if (enumNames.has(udt)) return `Database["public"]["Enums"]["${udt}"]`
    return SCALAR[udt] ?? "unknown"
  }

  const tables = await q<{ name: string }>(`
    select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`)
  const cols = await q<Col>(`
    select table_name, column_name, udt_name, data_type, is_nullable, column_default, is_identity, is_generated
    from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position`)
  const fks = await q<{
    name: string
    table: string
    columns: string[]
    ref_table: string
    ref_columns: string[]
    one_to_one: boolean
  }>(`
    select con.conname as name, cl.relname as table,
      array(select a.attname from unnest(con.conkey) with ordinality k(n, i) join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.n order by k.i) as columns,
      rcl.relname as ref_table,
      array(select a.attname from unnest(con.confkey) with ordinality k(n, i) join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.n order by k.i) as ref_columns,
      exists (select 1 from pg_index ix where ix.indrelid = con.conrelid and ix.indisunique and ix.indpred is null
              and (select array_agg(x order by x) from unnest(ix.indkey::int2[]) x) = (select array_agg(x order by x) from unnest(con.conkey) x)) as one_to_one
    from pg_constraint con
    join pg_class cl on cl.oid = con.conrelid join pg_namespace n on n.oid = cl.relnamespace
    join pg_class rcl on rcl.oid = con.confrelid join pg_namespace rn on rn.oid = rcl.relnamespace
    where con.contype = 'f' and n.nspname = 'public' and rn.nspname = 'public' order by 2, 1`)
  const fns = await q<{
    name: string
    args: string | null
    arg_names: string[] | null
    arg_types: string[] | null
    n_defaults: number
    ret: string
    retset: boolean
    out_names: string[] | null
    out_types: string[] | null
    ret_udt: string
  }>(`
    select p.proname as name, p.proargnames as arg_names,
      array(select format_type(t, null) from unnest(p.proargtypes) t) as arg_types,
      p.pronargdefaults as n_defaults, p.proretset as retset, rt.typname as ret_udt,
      case when p.proallargtypes is not null then
        array(select pn from unnest(p.proargnames, p.proargmodes) with ordinality x(pn, pm, i) where pm = 't')
      end as out_names,
      case when p.proallargtypes is not null then
        array(select t.typname from unnest(p.proallargtypes, p.proargmodes) with ordinality x(ty, pm, i) join pg_type t on t.oid = x.ty where pm = 't')
      end as out_types,
      null as args, '' as ret
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type rt on rt.oid = p.prorettype
    where n.nspname = 'public' and p.prokind = 'f' order by 1`)
  const argUdts = await q<{ name: string; udts: string[] }>(`
    select p.proname as name, array(select t.typname from unnest(p.proargtypes) a join pg_type t on t.oid = a) as udts
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f'`)
  const udtByFn = new Map(argUdts.map((r) => [r.name, r.udts]))
  const tableNames = new Set(tables.map((t) => t.name))

  const out: string[] = []
  out.push("/* eslint-disable */")
  out.push(
    "/**\n * GENERATED by scripts/gen-types.ts from supabase/migrations — do not edit.\n * Regenerate: npm run db:gen-types. NUMERIC columns are `string` (select them as `col::text`).\n */",
  )
  out.push("export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]\n")
  out.push('export type Database = {\n  __InternalSupabase: { PostgrestVersion: "13" }\n  public: {\n    Tables: {')
  for (const t of tables) {
    const tc = cols.filter((c) => c.table_name === t.name)
    const row = tc.map(
      (c) => `          ${c.column_name}: ${tsType(c.udt_name)}${c.is_nullable === "YES" ? " | null" : ""}`,
    )
    const ins = tc
      .filter((c) => c.is_generated !== "ALWAYS" && !(c.is_identity === "YES"))
      .map((c) => {
        const optional = c.is_nullable === "YES" || c.column_default !== null
        return `          ${c.column_name}${optional ? "?" : ""}: ${tsType(c.udt_name)}${c.is_nullable === "YES" ? " | null" : ""}`
      })
    const upd = tc
      .filter((c) => c.is_generated !== "ALWAYS" && !(c.is_identity === "YES"))
      .map((c) => `          ${c.column_name}?: ${tsType(c.udt_name)}${c.is_nullable === "YES" ? " | null" : ""}`)
    const rels = fks
      .filter((f) => f.table === t.name)
      .map(
        (f) =>
          `          {\n            foreignKeyName: "${f.name}"\n            columns: [${f.columns.map((c) => `"${c}"`).join(", ")}]\n            isOneToOne: ${f.one_to_one}\n            referencedRelation: "${f.ref_table}"\n            referencedColumns: [${f.ref_columns.map((c) => `"${c}"`).join(", ")}]\n          },`,
      )
    out.push(
      `      ${t.name}: {\n        Row: {\n${row.join("\n")}\n        }\n        Insert: {\n${ins.join("\n")}\n        }\n        Update: {\n${upd.join("\n")}\n        }\n        Relationships: [\n${rels.join("\n")}\n        ]\n      }`,
    )
  }
  out.push("    }\n    Views: { [_ in never]: never }\n    Functions: {")
  for (const f of fns) {
    const names = (f.arg_names ?? []).slice(0, f.arg_types?.length ?? 0)
    const udts = udtByFn.get(f.name) ?? []
    const nArgs = udts.length
    const args = udts.map((u, i) => `${names[i] ?? `arg${i}`}${i >= nArgs - f.n_defaults ? "?" : ""}: ${tsType(u)}`)
    let ret: string
    if (f.out_names && f.out_names.length) {
      const fields = f.out_names.map((n, i) => `${n}: ${tsType(f.out_types![i]!)}`).join("; ")
      ret = `{ ${fields} }[]`
    } else if (f.ret_udt === "void") ret = "undefined"
    else if (tableNames.has(f.ret_udt))
      ret = `Database["public"]["Tables"]["${f.ret_udt}"]["Row"]${f.retset ? "[]" : ""}`
    else ret = `${tsType(f.ret_udt)}${f.retset ? "[]" : ""}`
    out.push(
      `      ${f.name}: { Args: ${args.length ? `{ ${args.join("; ")} }` : "Record<PropertyKey, never>"}; Returns: ${ret} }`,
    )
  }
  out.push("    }\n    Enums: {")
  for (const e of enums) out.push(`      ${e.name}: ${e.values.map((v) => `"${v}"`).join(" | ")}`)
  out.push("    }\n    CompositeTypes: { [_ in never]: never }\n  }\n}\n")
  out.push(`type PublicSchema = Database["public"]
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
`)
  const file = join(__dirname, "..", "src", "lib", "supabase", "database.types.ts")
  writeFileSync(file, out.join("\n"))
  await db.close()
  console.log(`Wrote ${file}: ${tables.length} tables, ${fns.length} functions, ${enums.length} enums`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
