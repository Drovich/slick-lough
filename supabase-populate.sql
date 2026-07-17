-- Populate test data for Slick Lough
-- Run in Supabase SQL Editor after supabase-schema.sql

-- ── Participants ───────────────────────────────────────────────────────────────
-- (all participants across all events, with gender)
insert into participants (username, gender) values
  ('Adrien',      'M'),
  ('Basile',      'M'),
  ('Cyril',       'M'),
  ('Denis',       'M'),
  ('Étienne',     'M'),
  ('Fabien',      'M'),
  ('Gaspard',     'M'),
  ('Henri',       'M'),
  ('Ivan',        'M'),
  ('Agathe',      'F'),
  ('Joël',        'M'),
  ('Bérénice',    'F'),
  ('Lucien',      'M'),
  ('Marius',      'M'),
  ('Chloé',       'F'),
  ('Diane',       'F'),
  ('Noé',         'M'),
  ('Oscar',       'M'),
  ('Paul',        'M'),
  ('Raphaël',     'M'),
  ('Samuel',      'M'),
  ('Thibault',    'M'),
  ('Ulysse',      'M'),
  ('Victor',      'M'),
  ('Elsa',        'F'),
  ('Xavier',      'M'),
  ('Fanny',       'F'),
  ('Yann',        'M'),
  ('Zacharie',    'M'),
  ('Arthur',      'M'),
  ('Inès',        'F'),
  ('Héloïse',     'F')
on conflict (username) do update set gender = excluded.gender;

-- ── Trail results ─────────────────────────────────────────────────────────────
-- Tied positions: Bérénice & Lucien = 12.5 → both stored as 12 (mid-rank computed by app)
--                Marius & Chloé = 14.5 → both stored as 14
insert into results_trail (participant_username, position) values
  ('Adrien',      1),
  ('Basile',      2),
  ('Cyril',       3),
  ('Denis',       4),
  ('Étienne',     5),
  ('Fabien',      6),
  ('Gaspard',     7),
  ('Henri',       8),
  ('Ivan',        9),
  ('Agathe',      10),
  ('Joël',        11),
  ('Bérénice',    12),
  ('Lucien',      12),
  ('Marius',      14),
  ('Chloé',       14)
on conflict (participant_username) do update set position = excluded.position;

-- ── Mario Kart results ────────────────────────────────────────────────────────
-- Tied positions stored as the lower of the two:
-- Lucien & Diane = 3.5 → 3
-- Gaspard & Raphaël = 5.5 → 5
-- Samuel…Victor…Elsa = 11 → 11
-- Xavier…Basile = 17 → 17
-- Agathe…Héloïse = 25.5 → 25
insert into results_mario_kart (participant_username, position) values
  ('Oscar',      1),
  ('Paul',       2),
  ('Lucien',     3),
  ('Diane',      3),
  ('Gaspard',    5),
  ('Raphaël',    5),
  ('Samuel',     11),
  ('Denis',      11),
  ('Thibault',   11),
  ('Ulysse',     11),
  ('Victor',     11),
  ('Elsa',       11),
  ('Xavier',     17),
  ('Fanny',      17),
  ('Noé',        17),
  ('Yann',       17),
  ('Zacharie',   17),
  ('Joël',       17),
  ('Chloé',      17),
  ('Arthur',     17),
  ('Basile',     17),
  ('Agathe',     25),
  ('Bérénice',   25),
  ('Fabien',     25),
  ('Ivan',       25),
  ('Henri',      25),
  ('Inès',       25),
  ('Héloïse',    25),
  ('Marius',     25)
on conflict (participant_username) do update set position = excluded.position;

-- ── Blocs — override ranking ──────────────────────────────────────────────────
-- Stored as fractional positions (numeric) in the override table.
-- The app uses this directly when non-empty.
-- Mid-rank positions: Fabien & Agathe = 2.5, Henri & Basile = 5.5,
--   Lucien & Chloé = 8.5, Cyril & Étienne & Diane = 11, Marius & Noé = 13.5
insert into blocs_override (participant_username, position) values
  ('Gaspard',     1),
  ('Fabien',      3),   -- 2.5 displayed as 3rd (tied 2nd-3rd)
  ('Agathe',      3),
  ('Ivan',        4),
  ('Henri',       6),   -- 5.5 → tied 5th-6th
  ('Basile',      6),
  ('Joël',        7),
  ('Lucien',      9),   -- 8.5 → tied 8th-9th
  ('Chloé',       9),
  ('Cyril',       12),  -- 11 → tied 10th-11th-12th
  ('Étienne',     12),
  ('Diane',       12),
  ('Marius',      14),  -- 13.5 → tied 13th-14th
  ('Noé',         14)
on conflict (participant_username) do update set position = excluded.position;
