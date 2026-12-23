import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

const DATA_DIR = path.join(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const sqlite = new Database(path.join(DATA_DIR, "forge.db"));
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

// Bootstrap DDL idempoten (aditif, non-destruktif) — tidak menghapus/menimpa data lama.
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS page_prototypes (
    id text PRIMARY KEY NOT NULL,
    project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    page_key text NOT NULL,
    title text NOT NULL,
    route text DEFAULT '',
    summary text DEFAULT '',
    html_content text DEFAULT '',
    last_instruction text,
    version_no integer DEFAULT 0 NOT NULL,
    model text,
    created_at integer NOT NULL,
    updated_at integer NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS page_prototypes_project_key_uq ON page_prototypes (project_id, page_key);
  CREATE INDEX IF NOT EXISTS page_prototypes_project_idx ON page_prototypes (project_id);
`);

export const db = drizzle(sqlite, { schema });
