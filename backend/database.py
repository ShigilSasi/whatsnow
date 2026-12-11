import sqlite3
from pathlib import Path


DB_PATH = Path(__file__).resolve().parent / "whatsnow.db"


# =================================
# DATABASE CONNECTION
# =================================

def get_connection():

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")

    return conn


# =================================
# DATABASE INITIALIZATION
# =================================

def initialize_database():

    conn = get_connection()
    cursor = conn.cursor()

    try:

        # --------------------------------
        # USERS TABLE
        # --------------------------------

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('buyer', 'seller')),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # --------------------------------
        # PRODUCTS TABLE
        # --------------------------------

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                price REAL NOT NULL,
                category TEXT NOT NULL,
                description TEXT,
                image TEXT,
                stock INTEGER DEFAULT 10,
                seller_id INTEGER,
                FOREIGN KEY (seller_id) REFERENCES users(id)
            )
        """)

        # --------------------------------
        # PRODUCT MIGRATION
        # --------------------------------

        cursor.execute("PRAGMA table_info(products)")

        product_columns = [
            column["name"]
            for column in cursor.fetchall()
        ]

        if "seller_id" not in product_columns:

            cursor.execute("""
                ALTER TABLE products
                ADD COLUMN seller_id INTEGER REFERENCES users(id)
            """)

        # --------------------------------
        # ORDERS TABLE
        # --------------------------------

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_name TEXT,
                total_amount REAL NOT NULL,
                status TEXT DEFAULT 'Pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # --------------------------------
        # ORDER ITEMS TABLE
        # --------------------------------

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS order_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER,
                product_id INTEGER,
                quantity INTEGER,
                price REAL,
                FOREIGN KEY (order_id) REFERENCES orders(id),
                FOREIGN KEY (product_id) REFERENCES products(id)
            )
        """)

        # --------------------------------
        # ORDER TABLE MIGRATIONS
        # --------------------------------

        cursor.execute("PRAGMA table_info(orders)")

        order_columns = [
            column["name"]
            for column in cursor.fetchall()
        ]

        if "buyer_id" not in order_columns:
            cursor.execute("""
                ALTER TABLE orders
                ADD COLUMN buyer_id INTEGER REFERENCES users(id)
            """)

        if "phone" not in order_columns:
            cursor.execute("""
                ALTER TABLE orders
                ADD COLUMN phone TEXT
            """)

        if "address" not in order_columns:
            cursor.execute("""
                ALTER TABLE orders
                ADD COLUMN address TEXT
            """)

        if "city" not in order_columns:
            cursor.execute("""
                ALTER TABLE orders
                ADD COLUMN city TEXT
            """)

        if "pincode" not in order_columns:
            cursor.execute("""
                ALTER TABLE orders
                ADD COLUMN pincode TEXT
            """)

        # --------------------------------
        # AUCTIONS TABLE
        # --------------------------------

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS auctions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER NOT NULL,
                seller_id INTEGER NOT NULL,
                starting_price REAL NOT NULL,
                current_bid REAL NOT NULL,
                starts_at TEXT NOT NULL,
                ends_at TEXT NOT NULL,
                status TEXT DEFAULT 'Active',
                winner_id INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (product_id)
                    REFERENCES products(id),

                FOREIGN KEY (seller_id)
                    REFERENCES users(id),

                FOREIGN KEY (winner_id)
                    REFERENCES users(id)
            )
        """)

        # --------------------------------
        # BIDS TABLE
        # --------------------------------

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bids (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                auction_id INTEGER NOT NULL,
                bidder_id INTEGER NOT NULL,
                amount REAL NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY (auction_id)
                    REFERENCES auctions(id) ON DELETE CASCADE,

                FOREIGN KEY (bidder_id)
                    REFERENCES users(id)
            )
        """)

        # --------------------------------
        # AUCTION INDEXES
        # --------------------------------

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_auctions_status
            ON auctions(status)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_bids_auction
            ON bids(auction_id)
        """)

        # --------------------------------
        # INSERT SAMPLE PRODUCTS
        # --------------------------------

        cursor.execute("SELECT COUNT(*) FROM products")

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
                INSERT INTO products
                (name, price, category, description, image, stock)
                VALUES (?, ?, ?, ?, ?, ?)
            """, products)

        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()
