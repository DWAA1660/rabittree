import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CERTIFICATE_LAYOUT, DEFAULT_CERTIFICATE_THEME } from '@rabbittree/shared';

export interface StatementWrapper {
  get: (...params: any[]) => any;
  all: (...params: any[]) => any[];
  run: (...params: any[]) => { changes: number; lastInsertRowid: number | bigint };
}

export interface DB {
  exec: (sql: string) => void;
  prepare: (sql: string) => StatementWrapper;
  registerTextFunction: (name: string, transform: (value: string | null) => string) => void;
  transaction: <T>(fn: () => T) => () => T;
  close: () => void;
}

function normalizeParams(params: any[]): any[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

export function createDatabase(dbPath: string): DB {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const db: DB = {
    exec(sql: string) {
      raw.exec(sql);
    },
    prepare(sql: string): StatementWrapper {
      const stmt = raw.prepare(sql);
      return {
        get(...params: any[]) {
          const row = stmt.get(...normalizeParams(params));
          return row ? { ...row } : undefined;
        },
        all(...params: any[]) {
          const rows = stmt.all(...normalizeParams(params));
          return rows.map((r: any) => ({ ...r }));
        },
        run(...params: any[]) {
          const res = stmt.run(...normalizeParams(params));
          return {
            changes: Number(res.changes),
            lastInsertRowid: res.lastInsertRowid,
          };
        },
      };
    },
    registerTextFunction(name, transform) {
      raw.function(name, { deterministic: true }, (value) => transform(typeof value === 'string' ? value : null));
    },
    transaction<T>(fn: () => T): () => T {
      return () => {
        raw.exec('BEGIN');
        try {
          const result = fn();
          raw.exec('COMMIT');
          return result;
        } catch (err) {
          raw.exec('ROLLBACK');
          throw err;
        }
      };
    },
    close() {
      raw.close();
    },
  };

  runMigrations(db, dbPath);
  return db;
}

interface VersionedMigration {
  version: number;
  name: string;
  up: (db: DB) => void;
}

// Register future one-time data/schema migrations here with monotonically increasing version numbers.
// Each migration runs inside a transaction exactly once and is recorded in `schema_migrations`.
const VERSIONED_MIGRATIONS: VersionedMigration[] = [
  {
    version: 1,
    name: 'baseline_schema_tracking',
    up: () => {
      // Establishes schema_migrations tracking on existing and fresh databases without altering data.
    },
  },
  {
    version: 2,
    name: 'link_health_follow_up_tasks',
    up: (db) => {
      // Older generated tasks share the exact creation timestamp and generated title
      // with their source. Link only one-to-one matches; never alter ambiguous tasks.
      db.exec(`
        WITH matches AS (
          SELECT t.id AS task_id, h.id AS record_id,
                 COUNT(*) OVER (PARTITION BY t.id) AS records_per_task,
                 COUNT(*) OVER (PARTITION BY h.id) AS tasks_per_record
          FROM tasks t
          JOIN health_records h ON h.user_id = t.user_id
            AND h.rabbit_id = t.rabbit_id AND h.created_at = t.created_at
            AND h.follow_up_date = t.due_date
          JOIN rabbits r ON r.id = h.rabbit_id
          WHERE t.health_record_id IS NULL AND t.category = 'health'
            AND t.recurrence = 'none'
            AND t.title = 'Health follow-up: ' || h.title || ' — ' || r.name
        )
        UPDATE tasks SET health_record_id = matches.record_id
          FROM matches
          WHERE tasks.id = matches.task_id
            AND matches.records_per_task = 1 AND matches.tasks_per_record = 1;
      `);
    },
  },
  {
    version: 3,
    name: 'link_health_expenses',
    up: (db) => {
      // Auto-created expenses used the same timestamp and deterministic
      // description. Never infer a link for changed or ambiguous legacy rows.
      db.exec(`
        WITH matches AS (
          SELECT t.id AS transaction_id, h.id AS record_id,
                 COUNT(*) OVER (PARTITION BY t.id) AS records_per_transaction,
                 COUNT(*) OVER (PARTITION BY h.id) AS transactions_per_record
          FROM transactions t
          JOIN health_records h ON h.user_id = t.user_id
            AND h.rabbit_id = t.rabbit_id AND h.created_at = t.created_at
            AND h.date = t.date AND h.cost_cents = t.amount_cents
          JOIN rabbits r ON r.id = h.rabbit_id
          WHERE t.health_record_id IS NULL AND t.type = 'expense' AND t.category = 'Medical & Vet'
            AND t.amount_cents > 0 AND t.litter_id IS NULL AND t.contact_id IS NULL
            AND t.description = h.title || ' (' || r.name || ')'
        )
        UPDATE transactions SET health_record_id = matches.record_id
          FROM matches WHERE transactions.id = matches.transaction_id
            AND matches.records_per_transaction = 1 AND matches.transactions_per_record = 1;
      `);
    },
  },
];

export function runMigrations(db: DB, dbPath?: string): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_session_versions (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      version INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      token_digest TEXT NOT NULL UNIQUE,
      issued_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rabbitry_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      prefix TEXT NOT NULL DEFAULT '',
      arba_number TEXT NOT NULL DEFAULT '',
      owner_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      cover_url TEXT,
      weight_unit TEXT NOT NULL DEFAULT 'lbs_oz',
      currency TEXT NOT NULL DEFAULT 'USD',
      public_profile_enabled INTEGER NOT NULL DEFAULT 1,
      calendar_token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rabbits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      prefix TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      tattoo TEXT NOT NULL DEFAULT '',
      registration_number TEXT NOT NULL DEFAULT '',
      gc_number TEXT NOT NULL DEFAULT '',
      sex TEXT NOT NULL DEFAULT 'unknown',
      breed TEXT NOT NULL DEFAULT '',
      variety TEXT NOT NULL DEFAULT '',
      genotype TEXT NOT NULL DEFAULT '',
      dob TEXT,
      acquired_date TEXT,
      weight_grams REAL,
      cage TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      origin TEXT NOT NULL DEFAULT 'born_here',
      sire_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      dam_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      litter_id TEXT,
      price_cents INTEGER,
      is_public_for_sale INTEGER NOT NULL DEFAULT 0,
      is_pedigree_public INTEGER NOT NULL DEFAULT 1,
      photo_url TEXT,
      notes TEXT NOT NULL DEFAULT '',
      share_token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rabbits_user ON rabbits(user_id);
    CREATE INDEX IF NOT EXISTS idx_rabbits_sire ON rabbits(sire_id);
    CREATE INDEX IF NOT EXISTS idx_rabbits_dam ON rabbits(dam_id);
    CREATE INDEX IF NOT EXISTS idx_rabbits_tattoo ON rabbits(user_id, tattoo);

    CREATE TABLE IF NOT EXISTS weight_logs (
      id TEXT PRIMARY KEY,
      rabbit_id TEXT NOT NULL REFERENCES rabbits(id) ON DELETE CASCADE,
      weight_grams REAL NOT NULL,
      recorded_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_weight_logs_rabbit ON weight_logs(rabbit_id, recorded_at);

    CREATE TABLE IF NOT EXISTS breed_chain_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      steps_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chains_user ON breed_chain_templates(user_id);

    CREATE TABLE IF NOT EXISTS litters (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      sire_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      dam_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      sire_name_snapshot TEXT NOT NULL DEFAULT '',
      dam_name_snapshot TEXT NOT NULL DEFAULT '',
      breed TEXT NOT NULL DEFAULT '',
      bred_date TEXT NOT NULL,
      fall_offs INTEGER NOT NULL DEFAULT 2,
      palpation_date TEXT,
      palpation_result TEXT NOT NULL DEFAULT 'pending',
      expected_due_date TEXT,
      kindle_date TEXT,
      wean_date TEXT,
      cage TEXT NOT NULL DEFAULT '',
      born_alive INTEGER NOT NULL DEFAULT 0,
      born_dead INTEGER NOT NULL DEFAULT 0,
      fostered_in INTEGER NOT NULL DEFAULT 0,
      fostered_out INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'bred',
      chain_template_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_litters_user ON litters(user_id);

    CREATE TABLE IF NOT EXISTS kits (
      id TEXT PRIMARY KEY,
      litter_id TEXT NOT NULL REFERENCES litters(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL DEFAULT '',
      tattoo TEXT NOT NULL DEFAULT '',
      sex TEXT NOT NULL DEFAULT 'unknown',
      variety TEXT NOT NULL DEFAULT '',
      genotype TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'growing',
      current_weight_grams REAL,
      live_weight_grams REAL,
      dressed_weight_grams REAL,
      sale_price_cents INTEGER,
      promoted_rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_kits_litter ON kits(litter_id);

    CREATE TABLE IF NOT EXISTS kit_foster_moves (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kit_id TEXT REFERENCES kits(id) ON DELETE SET NULL,
      source_litter_id TEXT REFERENCES litters(id) ON DELETE SET NULL,
      destination_litter_id TEXT REFERENCES litters(id) ON DELETE SET NULL,
      source_code TEXT NOT NULL,
      destination_code TEXT NOT NULL,
      kit_name TEXT NOT NULL,
      fostered_on TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      operation_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, operation_id)
    );
    CREATE INDEX IF NOT EXISTS idx_foster_moves_source ON kit_foster_moves(user_id, source_litter_id, fostered_on);
    CREATE INDEX IF NOT EXISTS idx_foster_moves_destination ON kit_foster_moves(user_id, destination_litter_id, fostered_on);

    CREATE TABLE IF NOT EXISTS kit_weight_logs (
      id TEXT PRIMARY KEY,
      kit_id TEXT NOT NULL REFERENCES kits(id) ON DELETE CASCADE,
      weight_grams REAL NOT NULL,
      age_days INTEGER,
      recorded_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_kit_weights_kit ON kit_weight_logs(kit_id, recorded_at);

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'chore',
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      priority TEXT NOT NULL DEFAULT 'normal',
      recurrence TEXT NOT NULL DEFAULT 'none',
      rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      litter_id TEXT REFERENCES litters(id) ON DELETE SET NULL,
      notes TEXT NOT NULL DEFAULT '',
      completed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_user_due ON tasks(user_id, due_date);

    CREATE TABLE IF NOT EXISTS health_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rabbit_id TEXT NOT NULL REFERENCES rabbits(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      medication TEXT NOT NULL DEFAULT '',
      dosage TEXT NOT NULL DEFAULT '',
      withdrawal_days INTEGER,
      follow_up_date TEXT,
      cost_cents INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_health_user ON health_records(user_id, date);

    CREATE TABLE IF NOT EXISTS show_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rabbit_id TEXT NOT NULL REFERENCES rabbits(id) ON DELETE CASCADE,
      show_name TEXT NOT NULL,
      show_date TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      judge TEXT NOT NULL DEFAULT '',
      rabbit_class TEXT NOT NULL DEFAULT 'Senior',
      placement TEXT NOT NULL DEFAULT '',
      rabbits_in_class INTEGER NOT NULL DEFAULT 1,
      exhibitors_in_class INTEGER NOT NULL DEFAULT 1,
      won_leg INTEGER NOT NULL DEFAULT 0,
      leg_number TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shows_user ON show_records(user_id, show_date);

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      rabbitry_name TEXT NOT NULL DEFAULT '',
      contact_type TEXT NOT NULL DEFAULT 'buyer',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_contacts_user ON contacts(user_id);

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      category TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      date TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      litter_id TEXT REFERENCES litters(id) ON DELETE SET NULL,
      contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date);

    CREATE TABLE IF NOT EXISTS community_posts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_type TEXT NOT NULL DEFAULT 'update',
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      photo_url TEXT,
      rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      breed_tag TEXT NOT NULL DEFAULT '',
      location_tag TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_posts_created ON community_posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_user ON community_posts(user_id);

    CREATE TABLE IF NOT EXISTS post_likes (
      post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_comments_post ON post_comments(post_id, created_at);

    CREATE TABLE IF NOT EXISTS rabbitry_connections (
      follower_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_user_id, following_user_id)
    );

    CREATE TABLE IF NOT EXISTS direct_messages (
      id TEXT PRIMARY KEY,
      sender_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      body TEXT NOT NULL,
      read_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dm_pair ON direct_messages(sender_user_id, recipient_user_id, created_at);

    CREATE TABLE IF NOT EXISTS delivery_routes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      route_type TEXT NOT NULL DEFAULT 'delivery_run',
      departure_date TEXT NOT NULL,
      return_date TEXT,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      stops_json TEXT NOT NULL DEFAULT '[]',
      total_spots INTEGER NOT NULL DEFAULT 6,
      booked_spots INTEGER NOT NULL DEFAULT 0,
      fee_per_hole_cents INTEGER,
      is_public INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'open',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_routes_user ON delivery_routes(user_id, departure_date);

    CREATE TABLE IF NOT EXISTS pickup_handoffs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      route_id TEXT REFERENCES delivery_routes(id) ON DELETE SET NULL,
      rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
      contact_name TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      pickup_type TEXT NOT NULL DEFAULT 'barn_pickup',
      scheduled_date TEXT NOT NULL,
      time_window TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL DEFAULT 0,
      deposit_cents INTEGER NOT NULL DEFAULT 0,
      paid_in_full INTEGER NOT NULL DEFAULT 0,
      pedigree_ready INTEGER NOT NULL DEFAULT 0,
      tattoo_checked INTEGER NOT NULL DEFAULT 0,
      carrier_ready INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'scheduled',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pickups_user ON pickup_handoffs(user_id, scheduled_date);

    CREATE TABLE IF NOT EXISTS litter_logs (
      id TEXT PRIMARY KEY,
      litter_id TEXT NOT NULL REFERENCES litters(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL DEFAULT 'note',
      event_date TEXT NOT NULL,
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_litter_logs_litter ON litter_logs(litter_id, event_date);

    CREATE TABLE IF NOT EXISTS barn_cages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'Main Barn',
      cage_type TEXT NOT NULL DEFAULT 'breeder_doe',
      dimensions TEXT NOT NULL DEFAULT '30" x 36"',
      last_sanitized_at TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cages_user ON barn_cages(user_id);

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'feed',
      quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'bags',
      reorder_level REAL NOT NULL DEFAULT 2,
      unit_cost_cents INTEGER,
      supplier TEXT NOT NULL DEFAULT '',
      last_restocked_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_inventory_user ON inventory_items(user_id);

    CREATE TABLE IF NOT EXISTS inventory_adjustments (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      quantity_before REAL NOT NULL,
      quantity_after REAL NOT NULL,
      unit TEXT NOT NULL,
      kind TEXT NOT NULL,
      reason TEXT NOT NULL,
      restocked_before TEXT,
      restocked_after TEXT,
      undo_of TEXT REFERENCES inventory_adjustments(id),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_inventory_adjustments_user_item ON inventory_adjustments(user_id, item_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS route_reservations (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES delivery_routes(id) ON DELETE CASCADE,
      requester_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      stop_city TEXT NOT NULL DEFAULT '',
      pickup_city TEXT NOT NULL DEFAULT '',
      spots_requested INTEGER NOT NULL DEFAULT 1,
      rabbit_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_route_res_route ON route_reservations(route_id);

    CREATE TABLE IF NOT EXISTS route_announcements (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES delivery_routes(id) ON DELETE CASCADE,
      sender_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_route_ann_route ON route_announcements(route_id, created_at);

    CREATE TABLE IF NOT EXISTS rabbit_route_pins (
      id TEXT PRIMARY KEY,
      rabbit_id TEXT NOT NULL REFERENCES rabbits(id) ON DELETE CASCADE,
      route_id TEXT NOT NULL REFERENCES delivery_routes(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      boarding_stop_index INTEGER NOT NULL DEFAULT 0,
      boarding_stop_city TEXT NOT NULL,
      boarding_stop_spot TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(rabbit_id, route_id)
    );
    CREATE INDEX IF NOT EXISTS idx_rabbit_route_pins_rabbit ON rabbit_route_pins(rabbit_id);
    CREATE INDEX IF NOT EXISTS idx_rabbit_route_pins_route ON rabbit_route_pins(route_id);

    CREATE TABLE IF NOT EXISTS public_inquiries (
      id TEXT PRIMARY KEY,
      recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL DEFAULT '',
      sender_phone TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      read_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_inquiries_recipient ON public_inquiries(recipient_user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS pedigree_transfers (
      id TEXT PRIMARY KEY,
      transfer_token TEXT UNIQUE NOT NULL,
      seller_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      buyer_name TEXT NOT NULL DEFAULT '',
      buyer_email TEXT NOT NULL DEFAULT '',
      source_rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      imported_rabbit_id TEXT REFERENCES rabbits(id) ON DELETE SET NULL,
      rabbit_name TEXT NOT NULL,
      rabbit_prefix TEXT NOT NULL DEFAULT '',
      rabbit_breed TEXT NOT NULL DEFAULT '',
      rabbit_variety TEXT NOT NULL DEFAULT '',
      rabbit_tattoo TEXT NOT NULL DEFAULT '',
      rabbit_sex TEXT NOT NULL DEFAULT 'unknown',
      rabbit_photo_url TEXT,
      sale_price_cents INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      snapshot_json TEXT NOT NULL,
      ancestors_count INTEGER NOT NULL DEFAULT 0,
      photos_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      accepted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_transfers_seller ON pedigree_transfers(seller_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_transfers_recipient ON pedigree_transfers(recipient_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_transfers_token ON pedigree_transfers(transfer_token);

    CREATE TABLE IF NOT EXISTS rabbit_photos (
      id TEXT PRIMARY KEY,
      rabbit_id TEXT NOT NULL REFERENCES rabbits(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      photo_url TEXT NOT NULL,
      taken_date TEXT NOT NULL,
      age_label TEXT NOT NULL DEFAULT '',
      tag TEXT NOT NULL DEFAULT 'general',
      caption TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rabbit_photos_rabbit ON rabbit_photos(rabbit_id, taken_date DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS backup_imports (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      fingerprint TEXT NOT NULL,
      imported_at TEXT NOT NULL,
      PRIMARY KEY (user_id, fingerprint)
    );

    CREATE TABLE IF NOT EXISTS upcoming_shows (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      club_name TEXT NOT NULL DEFAULT '',
      show_type TEXT NOT NULL DEFAULT 'arba_all_breed',
      start_date TEXT NOT NULL,
      end_date TEXT,
      city TEXT NOT NULL,
      venue_name TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      lat REAL,
      lon REAL,
      sanctioned_breeds_json TEXT NOT NULL DEFAULT '[]',
      entry_deadline TEXT,
      entry_fee_text TEXT NOT NULL DEFAULT '',
      secretary_name TEXT NOT NULL DEFAULT '',
      secretary_email TEXT NOT NULL DEFAULT '',
      catalog_url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_upcoming_shows_date ON upcoming_shows(start_date ASC);

    CREATE TABLE IF NOT EXISTS show_rsvps (
      show_id TEXT NOT NULL REFERENCES upcoming_shows(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'going',
      bringing_count INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      PRIMARY KEY (show_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS pellet_logs (
      id TEXT PRIMARY KEY,
      rabbit_id TEXT NOT NULL REFERENCES rabbits(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'oz',
      amount_oz REAL NOT NULL,
      recorded_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pellet_logs_rabbit ON pellet_logs(rabbit_id, recorded_at ASC, created_at ASC);

    CREATE TABLE IF NOT EXISTS show_entries (
      id TEXT PRIMARY KEY,
      show_id TEXT NOT NULL REFERENCES upcoming_shows(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rabbit_id TEXT NOT NULL REFERENCES rabbits(id) ON DELETE CASCADE,
      entry_class TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(show_id, user_id, rabbit_id)
    );
    CREATE INDEX IF NOT EXISTS idx_show_entries_user_show ON show_entries(user_id, show_id);
  `);

  // Safe additive column migrations for existing databases
  const ensureColumn = (table: string, col: string, ddl: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
    }
  };
  ensureColumn('barn_cages', 'sanitation_interval_days', 'INTEGER NOT NULL DEFAULT 14');
  ensureColumn('inventory_items', 'archived_at', 'TEXT');
  ensureColumn('kits', 'biological_litter_id', 'TEXT REFERENCES litters(id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_kits_biological_litter ON kits(biological_litter_id)');
  ensureColumn('rabbitry_settings', 'avatar_url', 'TEXT');
  ensureColumn('rabbitry_settings', 'cover_url', 'TEXT');
  ensureColumn('rabbitry_settings', 'certificate_layout_style', `TEXT NOT NULL DEFAULT '${DEFAULT_CERTIFICATE_LAYOUT}'`);
  ensureColumn('rabbitry_settings', 'certificate_theme_id', `TEXT NOT NULL DEFAULT '${DEFAULT_CERTIFICATE_THEME}'`);
  ensureColumn('rabbitry_settings', 'location_lat', 'REAL');
  ensureColumn('rabbitry_settings', 'location_lon', 'REAL');
  ensureColumn('rabbitry_settings', 'max_route_meet_miles', 'INTEGER NOT NULL DEFAULT 50');
  ensureColumn('rabbitry_settings', 'rabbitree_number', 'TEXT');
  ensureColumn('rabbitry_settings', 'species_mode', "TEXT NOT NULL DEFAULT 'rabbits'");
  ensureColumn('rabbits', 'is_pedigree_public', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('rabbits', 'breeder_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('rabbits', 'route_meet_miles', 'INTEGER');
  ensureColumn('rabbits', 'daily_pellet_oz', 'REAL');
  ensureColumn('rabbits', 'species', "TEXT NOT NULL DEFAULT 'rabbit'");
  ensureColumn('litters', 'species', "TEXT NOT NULL DEFAULT 'rabbit'");
  ensureColumn('pedigree_transfers', 'photos_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('delivery_routes', 'departure_time_zone', 'TEXT');
  ensureColumn('delivery_routes', 'origin_lat', 'REAL');
  ensureColumn('delivery_routes', 'origin_lon', 'REAL');
  ensureColumn('delivery_routes', 'destination_lat', 'REAL');
  ensureColumn('delivery_routes', 'destination_lon', 'REAL');
  ensureColumn('public_inquiries', 'rabbit_id', 'TEXT');
  ensureColumn('route_reservations', 'pickup_city', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('pickup_handoffs', 'task_id', 'TEXT REFERENCES tasks(id) ON DELETE SET NULL');
  ensureColumn('pickup_handoffs', 'route_reservation_id', 'TEXT REFERENCES route_reservations(id) ON DELETE SET NULL');
  ensureColumn('rabbitry_settings', 'time_zone', 'TEXT');
  ensureColumn('transactions', 'health_record_id', 'TEXT REFERENCES health_records(id) ON DELETE SET NULL');
  ensureColumn('transactions', 'health_expense_history', "TEXT NOT NULL DEFAULT '[]'");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_health_record ON transactions(health_record_id) WHERE health_record_id IS NOT NULL;');
  ensureColumn('rabbitry_settings', 'workspace_start_view', "TEXT NOT NULL DEFAULT 'barn' CHECK (workspace_start_view IN ('barn', 'shopping', 'transport'))");
  ensureColumn('tasks', 'health_record_id', 'TEXT REFERENCES health_records(id) ON DELETE SET NULL');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_health_record ON tasks(health_record_id, status) WHERE health_record_id IS NOT NULL;');
  ensureColumn('upcoming_shows', 'show_types_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('upcoming_shows', 'start_time', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('upcoming_shows', 'end_time', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('upcoming_shows', 'photo_url', 'TEXT');
  ensureColumn('upcoming_shows', 'publicly_listed', 'INTEGER NOT NULL DEFAULT 0 CHECK (publicly_listed IN (0, 1))');
  ensureColumn('upcoming_shows', 'cancelled', 'INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0, 1))');
  ensureColumn('delivery_routes', 'map_image_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('delivery_routes', 'accepted_species', "TEXT NOT NULL DEFAULT 'both'");
  ensureColumn('delivery_routes', 'rabbit_spots', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('delivery_routes', 'cavy_spots', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('delivery_routes', 'booked_rabbit_spots', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('delivery_routes', 'booked_cavy_spots', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('delivery_routes', 'max_detour_miles', 'INTEGER NOT NULL DEFAULT 25');
  ensureColumn('route_reservations', 'species', "TEXT NOT NULL DEFAULT 'rabbit'");
  ensureColumn('route_reservations', 'seller_user_id', 'TEXT');
  ensureColumn('route_reservations', 'rabbit_id', 'TEXT');
  ensureColumn('route_reservations', 'driver_approval', "TEXT NOT NULL DEFAULT 'pending'");
  ensureColumn('route_reservations', 'seller_approval', "TEXT NOT NULL DEFAULT 'not_required'");
  ensureColumn('route_reservations', 'workflow_stage', "TEXT NOT NULL DEFAULT 'transporter_review'");
  ensureColumn('route_reservations', 'proposed_dropoff_city', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('route_reservations', 'decline_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('route_reservations', 'declined_by', 'TEXT');

  // Additive audit history: triggers record only committed decision transitions,
  // including bulk route closure, without guessing states from older data.
  db.exec(`
    CREATE TABLE IF NOT EXISTS route_reservation_decisions (
      id INTEGER PRIMARY KEY,
      reservation_id TEXT NOT NULL REFERENCES route_reservations(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      stage TEXT,
      pickup_city TEXT,
      dropoff_city TEXT,
      proposed_dropoff_city TEXT,
      reason TEXT,
      denied_by TEXT,
      occurred_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_route_reservation_decisions_reservation
      ON route_reservation_decisions(reservation_id, id);

    CREATE TRIGGER IF NOT EXISTS route_reservation_decision_created
    AFTER INSERT ON route_reservations BEGIN
      INSERT INTO route_reservation_decisions (
        reservation_id, kind, status, stage, pickup_city, dropoff_city, proposed_dropoff_city, reason, denied_by, occurred_at
      ) VALUES (
        NEW.id, 'requested', NEW.status, NEW.workflow_stage, NEW.pickup_city, NEW.stop_city,
        NEW.proposed_dropoff_city, NULL, NULL, NEW.created_at
      );
    END;

    CREATE TRIGGER IF NOT EXISTS route_reservation_decision_changed
    AFTER UPDATE OF status, workflow_stage, pickup_city, stop_city, proposed_dropoff_city, driver_approval, seller_approval, decline_reason, declined_by
    ON route_reservations
    WHEN OLD.status IS NOT NEW.status OR OLD.workflow_stage IS NOT NEW.workflow_stage
      OR OLD.pickup_city IS NOT NEW.pickup_city OR OLD.stop_city IS NOT NEW.stop_city
      OR OLD.proposed_dropoff_city IS NOT NEW.proposed_dropoff_city OR OLD.driver_approval IS NOT NEW.driver_approval
      OR OLD.seller_approval IS NOT NEW.seller_approval OR OLD.decline_reason IS NOT NEW.decline_reason OR OLD.declined_by IS NOT NEW.declined_by
    BEGIN
      INSERT INTO route_reservation_decisions (
        reservation_id, kind, status, stage, pickup_city, dropoff_city, proposed_dropoff_city, reason, denied_by, occurred_at
      )
      SELECT OLD.id, 'legacy_snapshot', OLD.status, OLD.workflow_stage, OLD.pickup_city, OLD.stop_city,
        OLD.proposed_dropoff_city, OLD.decline_reason, OLD.declined_by, COALESCE(OLD.updated_at, OLD.created_at)
      WHERE NOT EXISTS (SELECT 1 FROM route_reservation_decisions WHERE reservation_id = OLD.id);

      INSERT INTO route_reservation_decisions (
        reservation_id, kind, status, stage, pickup_city, dropoff_city, proposed_dropoff_city, reason, denied_by, occurred_at
      ) VALUES (
        NEW.id,
        CASE
          WHEN NEW.status = 'declined' THEN 'denied'
          WHEN NEW.status = 'cancelled' THEN 'cancelled'
          WHEN NEW.status = 'approved' AND OLD.status IS NOT NEW.status THEN 'approved'
          WHEN NEW.proposed_dropoff_city IS NOT OLD.proposed_dropoff_city OR NEW.pickup_city IS NOT OLD.pickup_city
            OR NEW.stop_city IS NOT OLD.stop_city THEN 'revised'
          WHEN NEW.seller_approval = 'approved' AND OLD.seller_approval IS NOT NEW.seller_approval THEN 'seller_approved'
          ELSE 'updated'
        END,
        NEW.status, NEW.workflow_stage, NEW.pickup_city, NEW.stop_city, NEW.proposed_dropoff_city,
        CASE WHEN NEW.status = 'declined' THEN NEW.decline_reason ELSE NULL END,
        CASE WHEN NEW.status = 'declined' THEN NEW.declined_by ELSE NULL END,
        COALESCE(NEW.updated_at, NEW.created_at)
      );
    END;
  `);

  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_rt_number ON rabbitry_settings(rabbitree_number);');

  // Auto-assign a unique RabbitTree Number (RT-XXXXXX) to any existing rabbitry/caviary missing one
  const missingRt = db
    .prepare("SELECT id FROM rabbitry_settings WHERE rabbitree_number IS NULL OR rabbitree_number = ''")
    .all() as Array<{ id: string }>;
  const checkRt = db.prepare('SELECT 1 FROM rabbitry_settings WHERE rabbitree_number = ?');
  const setRt = db.prepare('UPDATE rabbitry_settings SET rabbitree_number = ? WHERE id = ?');
  for (const row of missingRt) {
    let candidate = '';
    for (let attempt = 0; attempt < 25; attempt++) {
      const num = 100000 + crypto.randomInt(900000);
      candidate = `RT-${num}`;
      if (!checkRt.get(candidate)) break;
    }
    setRt.run(candidate, row.id);
  }

  // Run any pending numbered transactional migrations (with an automatic on-disk backup first)
  const appliedVersions = new Set(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map((r) => r.version)
  );
  const pending = VERSIONED_MIGRATIONS
    .filter((m) => !appliedVersions.has(m.version))
    .sort((a, b) => a.version - b.version);

  if (pending.length > 0) {
    if (dbPath && dbPath !== ':memory:' && fs.existsSync(dbPath) && appliedVersions.size > 0) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = `${dbPath}.pre-v${pending[pending.length - 1].version}-${stamp}.bak`;
      try {
        fs.copyFileSync(dbPath, backupPath);
      } catch {
        // Non-fatal if filesystem is read-only; migration transaction still protects integrity
      }
    }

    const recordMigration = db.prepare(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
    );
    for (const migration of pending) {
      db.transaction(() => {
        migration.up(db);
        recordMigration.run(migration.version, migration.name, new Date().toISOString());
      })();
    }
  }
}
