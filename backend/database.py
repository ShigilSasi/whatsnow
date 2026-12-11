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

            # Auction indexes

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_auctions_status
                ON public.auctions(status)
            """)

            cursor.execute("""
                CREATE INDEX IF NOT EXISTS idx_bids_auction
                ON public.bids(auction_id)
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

        conn.commit()

    except Exception:

        conn.rollback()
        raise

    finally:

        conn.close()
