-- `seed` in stack.ts splits this file at each "-- part" line. It runs all parts at once, each in a session of its own
-- that starts with everything above the first one, so no part may read a table that another part fills.
SET session_replication_role = replica; -- skips the owner guards and foreign keys: every row below is built to satisfy both
SET synchronous_commit = off;
SET work_mem = '256MB';
SET jit = off;

CREATE FUNCTION pg_temp.r(key text) RETURNS float8 LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT (('x' || substr(md5(key), 1, 8))::bit(32)::bigint)::float8 / 4294967296 $$;
CREATE FUNCTION pg_temp.k(prefix text, key text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT prefix || substr(md5(prefix || ':' || key), 1, 23) $$;
CREATE FUNCTION pg_temp.pick(words text[], key text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT words[1 + floor(pg_temp.r(key) * cardinality(words))::int] $$;

CREATE TEMP TABLE w AS SELECT
  (now() AT TIME ZONE 'utc')::date AS today,
  ARRAY['Hatsune','Sakura','Rei','Asuka','Miku','Saber','Rin','Rem','Ram','Emilia','Megumin','Aqua','Zero','Yor','Anya','Nami','Robin','Mikasa','Levi','Makima','Power','Asa','Marin','Kaguya','Chika','Frieren','Fern','Stark','Nezuko','Shinobu','Mitsuri','Tamaki','Violet','Albedo','Shalltear','Raphtalia','Holo','Kurisu','Mayuri','Lum','Usagi','Hestia','Ais','Yuno','Nino','Miku N.','Itsuki','Ichika','Yotsuba','Kurumi'] AS names,
  ARRAY['Miku','Kinomoto','Ayanami','Langley','Tohsaka','Pendragon','Matou','Illyasviel','Two','Forger','Ackerman','Kitagawa','Shinomiya','Fujiwara','Kamado','Kochou','Kanroji','Evergarden','Overlord','Makise','Shiina','Tsukino','Wallenstein','Gasai','Nakano','Tokisaki','Racing','Snow','Symphony','Append'] AS surnames,
  ARRAY['Swimsuit','Wedding','Bunny','Maid','School Uniform','Winter','Summer','Kimono','Racing','Idol','Casual','Battle','Limited','Deluxe','Anniversary','Birthday','Night','Cherry Blossom','Moonlight','Party Dress'] AS styles,
  ARRAY['AmiAmi','Good Smile Online','Tokyo Otaku Mode','HobbyLink Japan','Solaris Japan','Crunchyroll Store','Mandarake','Suruga-ya','Nin-Nin Game','BigBadToyStore','eBay','Mercari','Yahoo Auctions','Local shop','Kotous','Native Store','Hobby Search','Play-Asia','Premium Bandai','Animate','Sideshow','AliExpress','Manga Dreams','Ninoma','Otaku Republic','Figuya','Archonia','Wonder Festival','Convention','Friend'] AS shops,
  ARRAY['favorite','grail','sealed','displayed','stored','bootleg check','gift','sold soon','damaged box','needs photo','shelf A','shelf B','shelf C','nendoroid','bunny'] AS tags;

CREATE TEMP TABLE u AS SELECT n, 'perfuser' || lpad(n::text, 4, '0') AS id,
  CASE WHEN n <= 3 THEN 6000 WHEN n <= 13 THEN 2000 WHEN n <= 113 THEN 300 ELSE 30 END AS owned
  FROM generate_series(1, 413) n;
ALTER TABLE u ADD orders int, ADD items int;
UPDATE u SET orders = ceil(owned * 0.6 / 3), items = ceil(owned * 1.3);

CREATE TEMP TABLE o AS SELECT u.n, u.id AS user_id, g, u.n || '-' || g AS key,
  CASE WHEN g <= ceil(u.orders * 0.15) THEN 'Ordered' WHEN g <= ceil(u.orders * 0.2) THEN 'Shipped' ELSE 'Owned' END AS status
  FROM u, generate_series(1, u.orders) g;

CREATE TEMP TABLE c AS SELECT u.n, u.id AS user_id, g, u.n || '-' || g AS key,
  CASE WHEN pg_temp.r('cdup' || u.n || '-' || g) < 0.03 THEN 1 + floor(pg_temp.r('cdupi' || u.n || '-' || g) * u.owned)::int ELSE g END AS item,
  CASE WHEN g <= u.owned * 0.05 THEN 1 WHEN g <= u.owned * 0.6 THEN 1 + floor(power(pg_temp.r('co' || u.n || '-' || g), 1.2) * u.orders)::int END AS o
  FROM u, generate_series(1, u.owned) g;
ALTER TABLE c ADD status text;
CREATE INDEX ON o (n, g);
ANALYZE o;
UPDATE c SET status = COALESCE((SELECT status FROM o WHERE o.n = c.n AND o.g = c.o), 'Owned');
CREATE INDEX ON c (n, item);
ANALYZE c;

CREATE TEMP TABLE cat (code int, category text, share float8, least int);
INSERT INTO cat VALUES (1,'Characters',0.35,5),(2,'Origins',0.08,3),(3,'Companies',0.04,3),(4,'Artists',0.3,5),(5,'Classifications',0,12),(6,'Events',0.03,2),(7,'Materials',0,8);

CREATE TEMP TABLE slot (slot int, code int, chance float8, role text);
INSERT INTO slot VALUES (1,1,1,NULL),(2,1,0.25,NULL),(3,2,1,NULL),(4,3,1,'Manufacturer'),(5,3,0.6,'Distributor'),(6,4,0.9,'Sculptor'),(7,4,0.5,'Illustrator'),(8,5,1,NULL),(9,7,0.9,NULL),(10,7,0.5,NULL),(11,6,0.15,'As is');

-- part
INSERT INTO entry_to_item (owner_id, entry_id, item_id, role, roles, created_at, updated_at)
SELECT u.id, pg_temp.k('e', u.n || '-' || slot.code || '-' || (1 + floor(power(pg_temp.r('lk' || slot || '-' || u.n || '-' || g), 2) * greatest(least, (u.owned * share)::int))::int)),
  pg_temp.k('i', u.n || '-' || g), NULL, CASE WHEN role IS NULL THEN '{}' ELSE ARRAY[role] END, timestamp '2024-01-02', timestamp '2024-01-02'
FROM u, generate_series(1, u.items) g, slot JOIN cat USING (code)
WHERE u.n <= 13 AND pg_temp.r('lc' || slot || '-' || u.n || '-' || g) < slot.chance
ON CONFLICT DO NOTHING;

-- part
INSERT INTO entry_to_item (owner_id, entry_id, item_id, role, roles, created_at, updated_at)
SELECT u.id, pg_temp.k('e', u.n || '-' || slot.code || '-' || (1 + floor(power(pg_temp.r('lk' || slot || '-' || u.n || '-' || g), 2) * greatest(least, (u.owned * share)::int))::int)),
  pg_temp.k('i', u.n || '-' || g), NULL, CASE WHEN role IS NULL THEN '{}' ELSE ARRAY[role] END, timestamp '2024-01-02', timestamp '2024-01-02'
FROM u, generate_series(1, u.items) g, slot JOIN cat USING (code)
WHERE u.n > 13 AND pg_temp.r('lc' || slot || '-' || u.n || '-' || g) < slot.chance
ON CONFLICT DO NOTHING;

-- part
INSERT INTO item (id, owner_id, external_id, source, title, mfc_title, category, version, scale, height, content_label, mfc_rating_id, image, image_key, created_at, updated_at)
SELECT pg_temp.k('i', key), user_id, 1 + ((g::bigint * 7919 + n::bigint * 104729) % 2000003)::int, 'mfc', title, title, category,
  CASE WHEN pg_temp.r('iv' || key) < 0.3 THEN ARRAY['Limited'] END,
  CASE WHEN category = 'Prepainted' THEN (ARRAY['1/7','1/7','1/7','1/8','1/4','1/6','n/a','n/a','1/12','1/5'])[1 + floor(pg_temp.r('isc' || key) * 10)::int] ELSE 'n/a' END,
  100 + g % 300, NULL, 1,
  CASE WHEN pg_temp.r('iimg' || key) BETWEEN 0.85 AND 0.95 THEN 'https://static.example.invalid/pics/' || key || '.jpg' END,
  CASE WHEN pg_temp.r('iimg' || key) < 0.85 THEN 'items/' || md5(key) || md5('b' || key) || '.jpg' END,
  timestamp '2024-01-02' + pg_temp.r('icr' || key) * interval '900 days', timestamp '2026-10-01'
FROM (
  SELECT u.n, u.id AS user_id, g, u.n || '-' || g AS key,
    pg_temp.pick(names, 'in' || u.n || '-' || g) || ' ' || pg_temp.pick(surnames, 'is' || u.n || '-' || g) || ' - ' || pg_temp.pick(styles, 'ist' || u.n || '-' || g) || ' Ver. ' || g AS title,
    (ARRAY['Prepainted','Prepainted','Prepainted','Prepainted','Prepainted','Prepainted','Action/Dolls','Trading','Garage Kits','Model Kits','Plushes','On Walls','Books','Games'])[1 + floor(pg_temp.r('icat' || u.n || '-' || g) * 14)::int] AS category
  FROM u CROSS JOIN w, generate_series(1, u.items) g
) rows;

INSERT INTO item_release (id, item_id, date, date_precision, type, price, price_currency, barcode, created_at, updated_at)
SELECT md5('rel' || key || '-' || nth)::uuid, pg_temp.k('i', key),
  CASE precision WHEN 'day' THEN released WHEN 'month' THEN date_trunc('month', released)::date ELSE date_trunc('year', released)::date END, precision,
  (ARRAY['Standard','Limited','Rerelease'])[nth], (3 + floor(pg_temp.r('rp' || key || nth) * 30))::bigint * 100000, 'JPY', '45' || lpad((g * 10 + nth)::text, 11, '0'),
  timestamp '2024-01-02' + g * interval '1 second' + nth * interval '1 minute', timestamp '2024-01-02'
FROM (
  SELECT u.n, g, u.n || '-' || g AS key, nth,
    CASE WHEN pg_temp.r('rprec' || u.n || '-' || g || nth) < 0.05 THEN 'year' WHEN pg_temp.r('rprec' || u.n || '-' || g || nth) < 0.25 THEN 'month' ELSE 'day' END AS precision,
    w.today + CASE WHEN EXISTS (SELECT 1 FROM c WHERE c.n = u.n AND c.item = g AND c.status <> 'Owned') OR g > u.owned * 1.2
      THEN floor(pg_temp.r('rd' || u.n || '-' || g || nth) * 360)::int - 30
      ELSE -30 - floor(pg_temp.r('rd' || u.n || '-' || g || nth) * 3600)::int END AS released
  FROM u CROSS JOIN w, generate_series(1, u.items) g, generate_series(1, 3) nth
  WHERE nth = 1 OR (nth = 2 AND pg_temp.r('r2' || u.n || '-' || g) < 0.3) OR (nth = 3 AND pg_temp.r('r3' || u.n || '-' || g) < 0.08)
) rows;

-- part
INSERT INTO list (id, user_id, title, description, position, created_at, updated_at)
SELECT pg_temp.k('l', u.n || '-' || g), u.id, pg_temp.pick(names, 'ln' || u.n || '-' || g) || ' shelf ' || g, 'List number ' || g, g, timestamp '2025-01-01' + g * interval '1 hour', timestamp '2025-01-01'
FROM u CROSS JOIN w, generate_series(1, CASE WHEN n <= 13 THEN 40 WHEN n <= 113 THEN 8 ELSE 2 END) g;
INSERT INTO list_member (id, list_id, user_id, item_id, collection_id, order_id, position, created_at)
SELECT pg_temp.k('m', key), pg_temp.k('l', n || '-' || g), user_id,
  CASE WHEN kind = 0 THEN pg_temp.k('i', n || '-' || (1 + (g * 31 + m) % items)) END,
  CASE WHEN kind IN (1, 2) THEN pg_temp.k('c', n || '-' || (1 + (g * 17 + m) % owned)) END,
  CASE WHEN kind = 3 THEN pg_temp.k('o', n || '-' || (1 + (g * 7 + m) % orders)) END, m, timestamp '2025-02-01'
FROM (SELECT u.n, u.id AS user_id, u.owned, u.items, u.orders, g, m, m % 4 AS kind, u.n || '-' || g || '-' || m AS key
  FROM u, generate_series(1, CASE WHEN n <= 13 THEN 40 WHEN n <= 113 THEN 8 ELSE 2 END) g, generate_series(1, least(u.owned / 3, 10 + (g * 37) % 190)) m) rows
ON CONFLICT DO NOTHING;

INSERT INTO wishlist_item (id, user_id, item_id, position, created_at, updated_at)
SELECT pg_temp.k('w', u.n || '-' || g), u.id, pg_temp.k('i', u.n || '-' || g), g, timestamp '2025-01-01' + g * interval '1 minute', timestamp '2025-01-01'
FROM u, generate_series(ceil(u.owned * 1.2)::int + 1, u.items) g;

-- part
INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, username, display_username, normalized_email)
SELECT id, 'Perf User ' || n, id || '@example.invalid', true, timestamp '2024-01-01' + n * interval '1 hour', timestamp '2024-01-01' + n * interval '1 hour', id, id, id || '@example.invalid' FROM u;
INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
SELECT 'acct' || id, id, CASE WHEN n % 4 = 0 THEN 'google' ELSE 'credential' END, id, CASE WHEN n % 4 = 0 THEN NULL ELSE repeat('f', 160) END, timestamp '2024-01-01', timestamp '2024-01-01' FROM u;

INSERT INTO "order" (id, user_id, title, shop, order_date, release_date, release_date_precision, payment_date, shipping_date, collection_date, shipping_method, status, paid, shipping_fee, taxes, duties, tariffs, misc_fees, notes, manual_rank, created_at, updated_at)
SELECT pg_temp.k('o', key), user_id,
  pg_temp.pick(names, 'on' || key) || ' ' || pg_temp.pick(surnames, 'os' || key) || ' order ' || g,
  CASE WHEN pg_temp.r('onoshop' || key) < 0.03 THEN '' ELSE shops[1 + floor(power(pg_temp.r('oshop' || key), 2) * 30)::int] END,
  placed,
  CASE precision WHEN 'day' THEN released WHEN 'month' THEN date_trunc('month', released)::date WHEN 'year' THEN date_trunc('year', released)::date END,
  COALESCE(precision, 'day'),
  CASE WHEN status = 'Owned' AND pg_temp.r('opay' || key) < 0.9 THEN released - 20 END,
  CASE WHEN status <> 'Ordered' AND pg_temp.r('oshp' || key) < 0.9 THEN released + 2 END,
  CASE WHEN status = 'Owned' AND pg_temp.r('ocol' || key) < 0.9 THEN released + 12 END,
  (ARRAY['n/a','EMS','SAL','AIRMAIL','SURFACE','FEDEX','DHL','Colissimo','UPS','Domestic'])[1 + floor(pg_temp.r('osm' || key) * 10)::int],
  status, status = 'Owned' OR pg_temp.r('opaid' || key) < 0.4,
  (pg_temp.r('ofee' || key) * 5000)::int, (pg_temp.r('otax' || key) * 2000)::int,
  CASE WHEN pg_temp.r('odut' || key) < 0.2 THEN 1500 ELSE 0 END, CASE WHEN pg_temp.r('otar' || key) < 0.1 THEN 900 ELSE 0 END, 0,
  CASE WHEN pg_temp.r('onote' || key) < 0.3 THEN repeat('Order note. ', 1 + g % 20) ELSE '' END,
  CASE WHEN g % 5 = 0 THEN g END,
  placed + pg_temp.r('ocr' || key) * interval '1 day', placed + interval '2 days'
FROM (
  SELECT o.*, w.*, released, released - (40 + floor(pg_temp.r('opl' || key) * 200))::int AS placed,
    CASE WHEN pg_temp.r('oprec' || key) < 0.05 THEN NULL WHEN pg_temp.r('oprec' || key) < 0.1 THEN 'year' WHEN pg_temp.r('oprec' || key) < 0.3 THEN 'month' ELSE 'day' END AS precision
  FROM o CROSS JOIN w CROSS JOIN LATERAL (SELECT w.today + CASE o.status
    WHEN 'Ordered' THEN floor(pg_temp.r('orel' || key) * 360)::int - 30
    WHEN 'Shipped' THEN -floor(pg_temp.r('orel' || key) * 60)::int
    ELSE -30 - floor(pg_temp.r('orel' || key) * 1800)::int END AS released) dates
) rows;

INSERT INTO collection (id, user_id, item_id, order_id, status, count, release_id, score, price, shop, order_date, payment_date, shipping_date, collection_date, shipping_method, tags, condition, notes, manual_rank, order_rank, created_at, updated_at)
SELECT pg_temp.k('c', c.key), c.user_id, pg_temp.k('i', c.n || '-' || c.item), ord.id, c.status, 1 + (pg_temp.r('ccount' || c.key) < 0.04)::int,
  CASE WHEN pg_temp.r('crel' || c.key) < 0.9 THEN md5('rel' || c.n || '-' || c.item || '-1')::uuid END,
  round((pg_temp.r('cscore' || c.key) * 10)::numeric, 1), (2000 + pg_temp.r('cprice' || c.key) * 25000)::int,
  COALESCE(ord.shop, CASE WHEN pg_temp.r('cnoshop' || c.key) < 0.1 THEN '' ELSE w.shops[1 + floor(power(pg_temp.r('cshop' || c.key), 2) * 30)::int] END),
  ord.order_date, COALESCE(ord.payment_date, CASE WHEN c.o IS NULL AND pg_temp.r('cpay' || c.key) < 0.8 THEN got - 10 END), ord.shipping_date,
  COALESCE(ord.collection_date, CASE WHEN c.o IS NULL AND pg_temp.r('ccol' || c.key) < 0.8 THEN got END), COALESCE(ord.shipping_method, 'n/a'),
  CASE WHEN pg_temp.r('ctag' || c.key) < 0.5 THEN '{}' WHEN pg_temp.r('ctag' || c.key) < 0.8 THEN ARRAY[pg_temp.pick(tags, 'ct1' || c.key)] ELSE ARRAY[pg_temp.pick(tags[1:7], 'ct1' || c.key), pg_temp.pick(tags[8:15], 'ct2' || c.key)] END,
  CASE WHEN pg_temp.r('ccond' || c.key) < 0.25 THEN 'Pre-Owned' ELSE 'New' END,
  CASE WHEN pg_temp.r('cnote' || c.key) < 0.2 THEN repeat('A note about this figure. ', 1 + c.g % 12) ELSE '' END,
  CASE WHEN c.g % 6 = 0 THEN c.g END, CASE WHEN c.g % 7 = 0 THEN c.g END,
  timestamp '2024-01-03' + pg_temp.r('ccr' || c.key) * interval '900 days', timestamp '2024-01-03' + pg_temp.r('cup' || c.key) * interval '1000 days'
FROM c CROSS JOIN w CROSS JOIN LATERAL (SELECT w.today - floor(pg_temp.r('cgot' || c.key) * 2500)::int AS got) d
LEFT JOIN "order" ord ON ord.id = pg_temp.k('o', c.n || '-' || c.o);

INSERT INTO entry (id, owner_id, external_id, source, category, name, created_at, updated_at)
SELECT pg_temp.k('e', key), user_id, code * 1000000 + g, 'mfc', category,
  CASE category WHEN 'Characters' THEN pg_temp.pick(names, 'en' || key) || ' ' || pg_temp.pick(surnames, 'es' || key) || ' ' || g
    WHEN 'Origins' THEN pg_temp.pick(surnames, 'es' || key) || ' Project ' || g
    WHEN 'Materials' THEN (ARRAY['PVC','ABS','Resin','Metal','Fabric','Acrylic','Paper','Magnet'])[g]
    ELSE category || ' ' || pg_temp.pick(surnames, 'es' || key) || ' ' || g END,
  timestamp '2024-01-02', timestamp '2024-01-02'
FROM (SELECT u.id AS user_id, code, category, g, u.n || '-' || code || '-' || g AS key FROM u CROSS JOIN cat, generate_series(1, greatest(least, (u.owned * share)::int)) g) rows CROSS JOIN w;

INSERT INTO trash (id, user_id, batch_id, kind, title, version, snapshot, deleted_at)
SELECT md5('trash' || u.n || '-' || g)::uuid, u.id, md5('batch' || u.n || '-' || g)::uuid, (ARRAY['order','collectionItem','list'])[1 + g % 3], 'Deleted ' || g, 1,
  CASE g % 3 WHEN 0 THEN jsonb_build_object('items', (SELECT jsonb_agg(jsonb_build_object('id', i, 'notes', repeat('x', 200))) FROM generate_series(1, 10) i), 'detached', '[]'::jsonb)
    WHEN 1 THEN jsonb_build_object('id', g) ELSE jsonb_build_object('members', '[{"id":"a"},{"id":"b"}]'::jsonb) END,
  w.today::timestamp - g * interval '1 hour'
FROM u CROSS JOIN w, generate_series(1, CASE WHEN n <= 13 THEN 120 WHEN n <= 113 THEN 20 ELSE 3 END) g;
