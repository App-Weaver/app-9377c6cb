// App-owned schema migrations (public schema only; never touches neon_auth).
// Each migration is a list of idempotent statements applied in a single transaction.
export const migrations = [
  {
    id: "001_init",
    statements: [
      `CREATE TABLE IF NOT EXISTS profiles (
        user_id text PRIMARY KEY,
        cat_name text NOT NULL DEFAULT 'Mochi',
        coins integer NOT NULL DEFAULT 25 CHECK (coins >= 0),
        health double precision NOT NULL DEFAULT 90,
        happiness double precision NOT NULL DEFAULT 80,
        fullness double precision NOT NULL DEFAULT 70,
        timezone text NOT NULL DEFAULT 'UTC',
        coat text NOT NULL DEFAULT 'ginger',
        accessory text NOT NULL DEFAULT 'none',
        last_decay_at timestamptz NOT NULL DEFAULT now(),
        last_chore_at timestamptz,
        last_pet_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS chores (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id text NOT NULL,
        parent_id uuid REFERENCES chores(id) ON DELETE CASCADE,
        title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
        notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
        difficulty smallint NOT NULL DEFAULT 2 CHECK (difficulty BETWEEN 1 AND 4),
        points integer NOT NULL DEFAULT 10 CHECK (points BETWEEN 1 AND 100),
        recurrence text NOT NULL DEFAULT 'once' CHECK (recurrence IN ('once', 'daily')),
        completed_at timestamptz,
        last_completed_on date,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS chores_user_idx ON chores (user_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS chores_parent_idx ON chores (parent_id)`,
      `CREATE TABLE IF NOT EXISTS completions (
        id bigserial PRIMARY KEY,
        user_id text NOT NULL,
        chore_id uuid REFERENCES chores(id) ON DELETE SET NULL,
        coins integer NOT NULL,
        completed_on date NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS completions_user_idx ON completions (user_id, completed_on)`,
      `CREATE TABLE IF NOT EXISTS inventory (
        user_id text NOT NULL,
        item_id text NOT NULL,
        quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
        PRIMARY KEY (user_id, item_id)
      )`,
      `CREATE TABLE IF NOT EXISTS owned_cosmetics (
        user_id text NOT NULL,
        item_id text NOT NULL,
        acquired_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, item_id)
      )`,
    ],
  },
  {
    id: "002_habitat_objects",
    statements: [
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bowl_item text`,
      `CREATE TABLE IF NOT EXISTS habitat_toys (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id text NOT NULL,
        item_id text NOT NULL,
        health integer NOT NULL DEFAULT 100 CHECK (health BETWEEN 0 AND 100),
        last_hit_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS habitat_toys_user_idx ON habitat_toys (user_id, created_at)`,
    ],
  },
  {
    id: "003_weekly_chores",
    statements: [
      `ALTER TABLE chores DROP CONSTRAINT IF EXISTS chores_recurrence_check`,
      `ALTER TABLE chores ADD CONSTRAINT chores_recurrence_check CHECK (recurrence IN ('once', 'daily', 'weekly'))`,
      `ALTER TABLE chores ADD COLUMN IF NOT EXISTS weekday smallint CHECK (weekday BETWEEN 0 AND 6)`,
    ],
  },
  {
    id: "004_habitat_decor",
    statements: [
      `CREATE TABLE IF NOT EXISTS habitat_decor (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id text NOT NULL,
        item_id text NOT NULL,
        x real NOT NULL DEFAULT 50 CHECK (x BETWEEN 0 AND 100),
        y real NOT NULL DEFAULT 20 CHECK (y BETWEEN 0 AND 100),
        placed boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS habitat_decor_user_idx ON habitat_decor (user_id, created_at)`,
    ],
  },
  {
    id: "005_habitat_layout",
    statements: [`ALTER TABLE profiles ADD COLUMN IF NOT EXISTS layout jsonb NOT NULL DEFAULT '{}'::jsonb`],
  },
  {
    id: "006_chore_priority_order_stacks",
    statements: [
      `ALTER TABLE chores ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3)`,
      `ALTER TABLE chores ADD COLUMN IF NOT EXISTS sort_order double precision`,
      `ALTER TABLE chores ADD COLUMN IF NOT EXISTS stack_id uuid`,
      `ALTER TABLE chores ADD COLUMN IF NOT EXISTS stack_pos integer`,
      `CREATE INDEX IF NOT EXISTS chores_stack_idx ON chores (stack_id) WHERE stack_id IS NOT NULL`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS chore_sort jsonb NOT NULL DEFAULT '{}'::jsonb`,
    ],
  },
  {
    id: "007_decor_scale",
    statements: [`ALTER TABLE habitat_decor ADD COLUMN IF NOT EXISTS scale real NOT NULL DEFAULT 1 CHECK (scale BETWEEN 0.4 AND 2.5)`],
  },
  {
    id: "008_daily_login_bonus",
    statements: [`ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_login_bonus_on date`],
  },
  {
    id: "009_wallpaper_floor",
    statements: [
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS wallpaper text NOT NULL DEFAULT 'peach'`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS floor text NOT NULL DEFAULT 'oak'`,
    ],
  },
{
    id: "010_achievements_history",
    statements: [
      `CREATE TABLE IF NOT EXISTS achievements (
        user_id text NOT NULL,
        achievement_id text NOT NULL,
        unlocked_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, achievement_id)
      )`,
      `CREATE TABLE IF NOT EXISTS toy_tries (
        user_id text NOT NULL,
        item_id text NOT NULL,
        PRIMARY KEY (user_id, item_id)
      )`,
      `CREATE TABLE IF NOT EXISTS meter_days (
        user_id text NOT NULL,
        day date NOT NULL,
        min_fullness real NOT NULL,
        last_fullness real NOT NULL,
        PRIMARY KEY (user_id, day)
      )`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS stacks_finished integer NOT NULL DEFAULT 0`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_hungry_at timestamptz`,
      `CREATE INDEX IF NOT EXISTS completions_user_day_idx ON completions (user_id, completed_on)`,
      `CREATE TABLE IF NOT EXISTS weekly_recaps (
        user_id text NOT NULL,
        week_start date NOT NULL,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, week_start)
      )`,
    ],
  },
  {
    id: "011_households",
    statements: [
      `CREATE TABLE IF NOT EXISTS households (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL,
        invite_code text NOT NULL UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE IF NOT EXISTS household_members (
        household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
        user_id text NOT NULL UNIQUE,
        display_name text NOT NULL,
        joined_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (household_id, user_id)
      )`,
      `CREATE TABLE IF NOT EXISTS household_chores (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
        title text NOT NULL,
        difficulty smallint NOT NULL CHECK (difficulty BETWEEN 1 AND 4),
        points integer NOT NULL,
        recurrence text NOT NULL CHECK (recurrence IN ('once', 'daily', 'weekly')),
        weekday smallint CHECK (weekday BETWEEN 0 AND 6),
        assignee text,
        created_by text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        completed_at timestamptz,
        last_completed_on date,
        completed_by text
      )`,
      `CREATE INDEX IF NOT EXISTS household_chores_household_idx ON household_chores (household_id)`,
      `CREATE TABLE IF NOT EXISTS household_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
        user_id text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('complete', 'join', 'leave', 'bonus', 'playdate', 'create')),
        chore_id uuid,
        detail text NOT NULL DEFAULT '',
        coins integer NOT NULL DEFAULT 0,
        on_day date NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS household_events_household_idx ON household_events (household_id, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS household_bonuses (
        household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE,
        day date NOT NULL,
        PRIMARY KEY (household_id, day)
      )`,
    ],
  },
  {
    id: "012_levels_push",
    statements: [
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS xp integer NOT NULL DEFAULT 0`,
      // Existing cats start from the XP their past chores would have earned.
      `UPDATE profiles p SET xp = COALESCE((SELECT sum(c.coins) FROM completions c WHERE c.user_id = p.user_id), 0) WHERE xp = 0`,
      `CREATE TABLE IF NOT EXISTS push_subscriptions (
        endpoint text PRIMARY KEY,
        user_id text NOT NULL,
        p256dh text NOT NULL,
        auth text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id)`,
      `CREATE TABLE IF NOT EXISTS push_settings (
        user_id text PRIMARY KEY,
        enabled boolean NOT NULL DEFAULT false,
        hungry boolean NOT NULL DEFAULT true,
        weekly boolean NOT NULL DEFAULT true,
        household boolean NOT NULL DEFAULT true,
        quiet_start smallint NOT NULL DEFAULT 22 CHECK (quiet_start BETWEEN 0 AND 23),
        quiet_end smallint NOT NULL DEFAULT 8 CHECK (quiet_end BETWEEN 0 AND 23),
        daily_limit smallint NOT NULL DEFAULT 2 CHECK (daily_limit BETWEEN 1 AND 5)
      )`,
      `CREATE TABLE IF NOT EXISTS push_log (
        user_id text NOT NULL,
        day date NOT NULL,
        kind text NOT NULL,
        sent_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, day, kind)
      )`,
      `CREATE TABLE IF NOT EXISTS app_kv (
        key text PRIMARY KEY,
        value text NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  },
  {
    id: "013_household_multi_assign",
    statements: [
      `ALTER TABLE household_chores ADD COLUMN IF NOT EXISTS assignees text[] NOT NULL DEFAULT '{}'`,
      `UPDATE household_chores SET assignees = ARRAY[assignee] WHERE assignee IS NOT NULL AND cardinality(assignees) = 0`,
      `ALTER TABLE household_chores ADD COLUMN IF NOT EXISTS stack_id uuid`,
      `ALTER TABLE household_chores ADD COLUMN IF NOT EXISTS stack_pos integer`,
      // One row per person per cycle for chores assigned to people; done once every assignee has a row.
      `CREATE TABLE IF NOT EXISTS household_chore_done (
        chore_id uuid NOT NULL REFERENCES household_chores(id) ON DELETE CASCADE,
        user_id text NOT NULL,
        on_day date NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (chore_id, user_id, on_day)
      )`,
      `INSERT INTO household_chore_done (chore_id, user_id, on_day)
        SELECT id, completed_by, last_completed_on FROM household_chores
        WHERE assignee IS NOT NULL AND completed_by IS NOT NULL AND last_completed_on IS NOT NULL
        ON CONFLICT DO NOTHING`,
    ],
  },
  {
    id: "014_free_food",
    statements: [`ALTER TABLE profiles ADD COLUMN IF NOT EXISTS free_food_at timestamptz`],
  },
];
