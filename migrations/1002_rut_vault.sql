-- Rut Breaker's sync vault (/rut/, API at /api/rut/*): one row per vault.
--
-- The browser encrypts everything it stores here with AES-GCM under a key
-- derived from a secret that lives only on the owner's devices, in the page's
-- URL fragment, which browsers never send to a server. This table therefore
-- holds ciphertext, a vault id derived from the same secret, and the SHA-256
-- of a write key (also derived from it). Nothing here is readable without the
-- secret, and nothing here identifies a person.
--
-- This is the SITE's own migration, numbered from 1001 like 1001_store.sql, so
-- it can never collide with league-ify's vendored ones. Apply with:
--
--   npx wrangler d1 migrations apply dhole-workshop --local
--   npx wrangler d1 migrations apply dhole-workshop --remote
--
-- rev is optimistic concurrency: it starts at 1 and only grows, and a write
-- names the rev it was based on (see functions/api/rut/[[path]].js).
-- updated_at is Date.prototype.toISOString(), as in 1001_store.sql.
-- Every GLOB below is far under D1's 50-byte pattern limit.

CREATE TABLE rut_vault (
  id         TEXT PRIMARY KEY
             CHECK (length(id) = 64 AND id NOT GLOB '*[^0-9a-f]*'),
  write_hash TEXT NOT NULL
             CHECK (length(write_hash) = 64 AND write_hash NOT GLOB '*[^0-9a-f]*'),
  rev        INTEGER NOT NULL
             CHECK (typeof(rev) = 'integer' AND rev >= 1),
  blob       TEXT NOT NULL
             CHECK (length(blob) BETWEEN 16 AND 600000 AND blob NOT GLOB '*[^A-Za-z0-9_-]*'),
  updated_at TEXT NOT NULL
             CHECK (updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*Z')
);
