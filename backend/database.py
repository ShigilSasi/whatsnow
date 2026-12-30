import os
from pathlib import Path

import psycopg
from psycopg import sql
from dotenv import load_dotenv


# =================================
# ENVIRONMENT
# =================================

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")


# =================================
# SQLITE-COMPATIBLE ROW ACCESS
# =================================

class HybridRow(dict):
    """
    Supports both row["name"] and row[0],
    similar to sqlite3.Row.
    """

    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]

        return super().__getitem__(key)



def hybrid_row(cursor):
    if cursor.description is None:
        return lambda values: values

    columns = [column.name for column in cursor.description]

    def make_row(values):
        return HybridRow(zip(columns, values))

    return make_row
# =================================
# DATABASE CONNECTION
# =================================

def get_connection():

    if not DATABASE_URL:
        raise RuntimeError(
            "DATABASE_URL is missing from the .env file"
        )

    conn = psycopg.connect(
        DATABASE_URL,
        row_factory=hybrid_row
    )

    return conn


# =================================
# DATABASE INITIALIZATION
# =================================

def initialize_database():

    conn = get_connection()

    try:

        with conn.cursor() as cursor:

            # Verify existing PostgreSQL tables

            required_tables = [
                "users",
                "products",
                "orders",
                "order_items",
                "auctions",
                "bids"
            ]

            for table in required_tables:

                cursor.execute(
                    "SELECT to_regclass(%s)",
                    (f"public.{table}",)
                )

                if cursor.fetchone()[0] is None:
                    raise RuntimeError(
                        f"Required table is missing: {table}"
                    )

            # Ensure users.role supports buyer, seller, and admin
            cursor.execute("""
                SELECT pg_get_constraintdef(oid) AS def
                FROM pg_constraint
                WHERE conrelid = 'public.users'::regclass
                  AND conname = 'users_role_check'
            """)
            role_constraint = cursor.fetchone()
            if role_constraint and "admin" not in role_constraint["def"]:
                cursor.execute("""
                    ALTER TABLE public.users
                    DROP CONSTRAINT IF EXISTS users_role_check
                """)
                cursor.execute("""
                    ALTER TABLE public.users
                    ADD CONSTRAINT users_role_check
                    CHECK (role = ANY (ARRAY['buyer'::text, 'seller'::text, 'admin'::text]))
                """)

            # Admin approval tracking columns on users
            cursor.execute("""
                ALTER TABLE public.users
                ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'Approved',
                ADD COLUMN IF NOT EXISTS requested_role TEXT,
                ADD COLUMN IF NOT EXISTS approved_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
                ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
            """)

            # Auction indexes

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_auctions_status
                ON public.auctions(status)
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_bids_auction
                ON public.bids(auction_id)
            """)

            # Shipping, auction & payment columns on orders
            cursor.execute("""
                ALTER TABLE public.orders
                ADD COLUMN IF NOT EXISTS tracking_number TEXT,
                ADD COLUMN IF NOT EXISTS carrier TEXT,
                ADD COLUMN IF NOT EXISTS estimated_delivery TIMESTAMPTZ,
                ADD COLUMN IF NOT EXISTS shipping_notes TEXT,
                ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
                ADD COLUMN IF NOT EXISTS auction_id BIGINT,
                ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'UPI',
                ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'Paid',
                ADD COLUMN IF NOT EXISTS transaction_ref TEXT
            """)

            # Order tracking timeline events
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.order_tracking_events (
                    id BIGSERIAL PRIMARY KEY,
                    order_id BIGINT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
                    status TEXT NOT NULL,
                    location TEXT DEFAULT '',
                    note TEXT DEFAULT '',
                    updated_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_order_tracking_order_id
                ON public.order_tracking_events(order_id)
            """)

            # Backfill initial tracking event for existing orders without events
            cursor.execute("""
                INSERT INTO public.order_tracking_events
                    (order_id, status, location, note, created_at)
                SELECT
                    o.id,
                    COALESCE(o.status, 'Pending'),
                    COALESCE(o.city, ''),
                    'Order placed',
                    COALESCE(o.created_at, CURRENT_TIMESTAMP)
                FROM public.orders o
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM public.order_tracking_events e
                    WHERE e.order_id = o.id
                )
            """)

            # Live streams table
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.live_streams (
                    id BIGSERIAL PRIMARY KEY,
                    seller_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    description TEXT DEFAULT '',
                    category TEXT NOT NULL DEFAULT 'General',
                    thumbnail TEXT DEFAULT '🎥',
                    featured_product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
                    auction_id BIGINT REFERENCES public.auctions(id) ON DELETE SET NULL,
                    status TEXT NOT NULL DEFAULT 'Scheduled',
                    viewer_count INTEGER NOT NULL DEFAULT 0,
                    peak_viewers INTEGER NOT NULL DEFAULT 0,
                    pinned_message TEXT DEFAULT '',
                    stream_mode TEXT NOT NULL DEFAULT 'showcase',
                    started_at TIMESTAMPTZ,
                    ended_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_live_streams_status
                ON public.live_streams(status)
            """)

            # Live stream chat / interaction messages
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.stream_messages (
                    id BIGSERIAL PRIMARY KEY,
                    stream_id BIGINT NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE,
                    user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
                    sender_name TEXT NOT NULL,
                    sender_role TEXT NOT NULL DEFAULT 'buyer',
                    message TEXT NOT NULL,
                    message_type TEXT NOT NULL DEFAULT 'chat',
                    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_stream_messages_stream_id
                ON public.stream_messages(stream_id)
            """)

            # Seller onboarding applications (submitted from mobile category picker)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.seller_applications (
                    id BIGSERIAL PRIMARY KEY,
                    user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
                    categories TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'Pending',
                    reviewed_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            """)

            # Unified admin-only approval requests for Buyer, Seller, and Admin accounts/upgrades
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.approval_requests (
                    id BIGSERIAL PRIMARY KEY,
                    user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
                    requested_role TEXT NOT NULL CHECK (requested_role IN ('buyer', 'seller', 'admin')),
                    request_type TEXT NOT NULL DEFAULT 'account_signup',
                    categories TEXT NOT NULL DEFAULT '',
                    notes TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
                    reviewed_by BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_approval_requests_status
                ON public.approval_requests(status)
            """)

            # Saved streams for Buyer Activity -> Saved tab
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.saved_streams (
                    user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
                    stream_id BIGINT NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE,
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (user_id, stream_id)
                )
            """)

            # Uploaded product images stored persistently in PostgreSQL
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.uploaded_images (
                    id BIGSERIAL PRIMARY KEY,
                    seller_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
                    filename TEXT NOT NULL DEFAULT 'product.jpg',
                    content_type TEXT NOT NULL DEFAULT 'image/jpeg',
                    data BYTEA NOT NULL,
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            """)

            # Built-in transaction & seller payout ledger
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS public.transactions (
                    id BIGSERIAL PRIMARY KEY,
                    txn_ref TEXT NOT NULL UNIQUE,
                    order_id BIGINT REFERENCES public.orders(id) ON DELETE CASCADE,
                    buyer_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
                    seller_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
                    txn_type TEXT NOT NULL DEFAULT 'order_payment',
                    payment_method TEXT NOT NULL DEFAULT 'UPI',
                    payment_status TEXT NOT NULL DEFAULT 'Paid',
                    gross_amount NUMERIC(12, 2) NOT NULL,
                    platform_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
                    seller_net_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
                    notes TEXT DEFAULT '',
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_transactions_seller_id
                ON public.transactions(seller_id)
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_transactions_buyer_id
                ON public.transactions(buyer_id)
            """)

            # Insert sample products if the table is empty

            cursor.execute("""
                SELECT COUNT(*) FROM public.products
            """)

            count = cursor.fetchone()[0]

            if count == 0:

                products = [
                    (
                        "Wireless Headphones",
                        2499,
                        "Electronics",
                        "Premium wireless headphones",
                        "🎧",
                        20
                    ),
                    (
                        "Smart Watch",
                        3999,
                        "Electronics",
                        "Smart watch with fitness tracking",
                        "⌚",
                        15
                    ),
                    (
                        "Running Shoes",
                        2999,
                        "Fashion",
                        "Comfortable running shoes",
                        "👟",
                        25
                    ),
                    (
                        "Smartphone",
                        19999,
                        "Electronics",
                        "Latest smartphone",
                        "📱",
                        10
                    )
                ]

                cursor.executemany("""
                    INSERT INTO public.products
                    (name, price, category, description, image, stock)
                    VALUES (%s, %s, %s, %s, %s, %s)
                """, products)

            # Seed sample live streams if empty and a seller exists
            cursor.execute("SELECT COUNT(*) FROM public.live_streams")
            stream_count = cursor.fetchone()[0]

            if stream_count == 0:
                cursor.execute(
                    "SELECT id, name FROM public.users WHERE role = 'seller' ORDER BY id LIMIT 1"
                )
                seller = cursor.fetchone()

                if seller:
                    cursor.execute(
                        """
                        SELECT id, name, category, image
                        FROM public.products
                        WHERE stock > 0
                        ORDER BY id ASC
                        LIMIT 3
                        """
                    )
                    sample_products = cursor.fetchall()

                    if sample_products:
                        first = sample_products[0]
                        second = sample_products[1] if len(sample_products) > 1 else first

                        cursor.execute(
                            """
                            INSERT INTO public.live_streams (
                                seller_id, title, description, category, thumbnail,
                                featured_product_id, status, viewer_count, peak_viewers,
                                pinned_message, stream_mode, started_at
                            )
                            VALUES
                                (%s, %s, %s, %s, %s, %s, 'Live', 1, 1, %s, 'showcase', CURRENT_TIMESTAMP),
                                (%s, %s, %s, %s, %s, %s, 'Live', 1, 1, %s, 'showcase', CURRENT_TIMESTAMP)
                            RETURNING id
                            """,
                            (
                                seller["id"],
                                "Tech & Gadgets Live Showcase",
                                "Live demo, Q&A, and instant drops on trending electronics!",
                                first["category"] or "Electronics",
                                first["image"] or "🎧",
                                first["id"],
                                f"Welcome! Ask questions about {first['name']} or tap Add to Cart!",
                                seller["id"],
                                "Flash Drops & Style Show",
                                "Interactive live shopping session with live chat & instant checkout.",
                                second["category"] or "Fashion",
                                second["image"] or "⌚",
                                second["id"],
                                f"Now featuring {second['name']} — drop a reaction!",
                            ),
                        )

        conn.commit()

    except Exception:

        conn.rollback()
        raise

    finally:

        conn.close()
