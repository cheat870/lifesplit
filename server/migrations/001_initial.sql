CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS worlds (
  id TEXT PRIMARY KEY,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL DEFAULT 'LifeSplit World',
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  environment JSONB NOT NULL DEFAULT '{}'::jsonb,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS species (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  representative_dna JSONB NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  extinct_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS creatures (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  species_id TEXT REFERENCES species(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'alive',
  generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
  parent_ids TEXT[] NOT NULL DEFAULT '{}',
  age_seconds DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (age_seconds >= 0),
  energy DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (energy BETWEEN 0 AND 1),
  health DOUBLE PRECISION NOT NULL DEFAULT 1 CHECK (health BETWEEN 0 AND 1),
  dna JSONB NOT NULL DEFAULT '{}'::jsonb,
  position JSONB NOT NULL DEFAULT '{}'::jsonb,
  personality TEXT NOT NULL DEFAULT 'curious',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creatures_world_status_idx ON creatures(world_id, status);
CREATE INDEX IF NOT EXISTS creatures_species_generation_idx ON creatures(species_id, generation);

CREATE TABLE IF NOT EXISTS creature_memories (
  id BIGSERIAL PRIMARY KEY,
  creature_id TEXT NOT NULL REFERENCES creatures(id) ON DELETE CASCADE,
  memory_type TEXT NOT NULL,
  content TEXT NOT NULL,
  event_age_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS creature_memories_creature_created_idx ON creature_memories(creature_id, created_at DESC);

CREATE TABLE IF NOT EXISTS conversations (
  id BIGSERIAL PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  creature_id TEXT REFERENCES creatures(id) ON DELETE SET NULL,
  speaker TEXT NOT NULL,
  message TEXT NOT NULL,
  language_symbol TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knowledge_sources (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS learned_knowledge (
  id BIGSERIAL PRIMARY KEY,
  creature_id TEXT REFERENCES creatures(id) ON DELETE CASCADE,
  source_id TEXT REFERENCES knowledge_sources(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evolution_events (
  id BIGSERIAL PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  creature_id TEXT REFERENCES creatures(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  generation INTEGER NOT NULL DEFAULT 0,
  traits JSONB NOT NULL DEFAULT '{}'::jsonb,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS evolution_events_world_created_idx ON evolution_events(world_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ecosystem_events (
  id BIGSERIAL PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
