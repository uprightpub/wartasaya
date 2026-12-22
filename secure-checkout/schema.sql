CREATE TABLE IF NOT EXISTS products (
 sku TEXT PRIMARY KEY, brand TEXT NOT NULL, title TEXT NOT NULL,
 currency TEXT NOT NULL, amount TEXT NOT NULL, url TEXT NOT NULL,
 object_key TEXT, enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 CHECK ((brand='wartasaya' AND currency='USD') OR (brand='mjmbr' AND currency='MYR' AND amount='15.00'))
);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, session_hash TEXT NOT NULL, sku TEXT NOT NULL,
 brand TEXT NOT NULL, title TEXT NOT NULL, currency TEXT NOT NULL, amount TEXT NOT NULL,
 object_key TEXT NOT NULL, paypal_id TEXT UNIQUE, capture_id TEXT UNIQUE,
 state TEXT NOT NULL DEFAULT 'draft', expires INTEGER NOT NULL
);
