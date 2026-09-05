// GENERATED — regenerate with `pnpm db:types` after every Supabase migration.
// This placeholder exists so the workspace typechecks before Supabase is running.
// Real types will be emitted here by `supabase gen types typescript`.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
