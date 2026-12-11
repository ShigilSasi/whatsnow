from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from pydantic import BaseModel, EmailStr, Field
from pwdlib import PasswordHash

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from pathlib import Path

import jwt

from backend.database import get_connection, initialize_database

import os
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

# =================================
# FASTAPI APPLICATION
# =================================

app = FastAPI(
    title="What'sNow API",
    description="Backend API for the What'sNow social shopping platform",
    version="1.0.0"
)


# =================================
# CORS CONFIGURATION
# =================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =================================
# PASSWORD HASHING
# =================================

password_hash = PasswordHash.recommended()


# =================================
# JWT AUTHENTICATION
# =================================

SECRET_KEY = os.getenv("SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY environment variable is missing")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60

security = HTTPBearer()


def create_access_token(user_data: dict):

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": str(user_data["id"]),
        "email": user_data["email"],
        "role": user_data["role"],
        "exp": expire
    }

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):

    token = credentials.credentials

    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = int(payload["sub"])

    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):

        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"}
        )

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT id, name, email, role
            FROM users
            WHERE id = %s
            """,
            (user_id,)
        )

        user = cursor.fetchone()

        if user is None:
            raise HTTPException(
                status_code=401,
                detail="User not found"
            )

        return dict(user)

    finally:
        conn.close()


# =================================
# SELLER AUTHORIZATION
# =================================

def get_current_seller(
    current_user: dict = Depends(get_current_user)
):

    if current_user["role"] != "seller":
        raise HTTPException(
            status_code=403,
            detail="Only sellers can access this feature"
        )

    return current_user


# =================================
# BUYER AUTHORIZATION
# =================================

def get_current_buyer(
    current_user: dict = Depends(get_current_user)
):

    if current_user["role"] != "buyer":
        raise HTTPException(
            status_code=403,
            detail="Only buyers can access this feature"
        )

    return current_user


# =================================
# DATABASE INITIALIZATION
# =================================

initialize_database()


# =================================
# USER MODELS
# =================================

class UserRegister(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: str


class UserLogin(BaseModel):
    email: EmailStr
    password: str


# =================================
# PRODUCT MODELS
# =================================

class ProductCreate(BaseModel):
    name: str
    price: float
    category: str
    description: str = ""
    image: str = "📦"
    stock: int = 10


class ProductUpdate(BaseModel):
    name: str
    price: float
    category: str
    description: str = ""
    image: str = "📦"
    stock: int = 10


# =================================
# ORDER MODELS
# =================================

class OrderItem(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)


class OrderCreate(BaseModel):
    phone: str
    address: str
    city: str
    pincode: str
    items: list[OrderItem] = Field(min_length=1)


# =================================
# AUCTION MODELS
# =================================

class AuctionCreate(BaseModel):
    product_id: int
    starting_price: float = Field(gt=0)
    starts_at: str
    ends_at: str


class BidCreate(BaseModel):
    amount: float = Field(gt=0)


# =================================
# HEALTH CHECK
# =================================

@app.get("/api/health")
def health_check():

    return {
        "status": "healthy",
        "application": "What'sNow"
    }


# =================================
# USER REGISTRATION
# =================================

@app.post("/api/auth/register")
def register_user(user: UserRegister):

    if not user.name.strip():
        raise HTTPException(
            status_code=400,
            detail="Name cannot be empty"
        )

    if user.role.lower() not in ["buyer", "seller"]:
        raise HTTPException(
            status_code=400,
            detail="Role must be buyer or seller"
        )

    if len(user.password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters"
        )

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT id FROM users WHERE email = %s",
            (user.email.lower(),)
        )

        if cursor.fetchone():
            raise HTTPException(
                status_code=409,
                detail="Email already registered"
            )

        hashed_password = password_hash.hash(user.password)

        cursor.execute(
            """
            INSERT INTO users
            (name, email, password_hash, role)
            VALUES (%s, %s, %s, %s)
            """,
            (
                user.name.strip(),
                user.email.lower(),
                hashed_password,
                user.role.lower()
            )
        )

        conn.commit()

        return {
            "message": "Registration successful",
            "role": user.role.lower()
        }

    finally:
        conn.close()


# =================================
# USER LOGIN
# =================================

@app.post("/api/auth/login")
def login_user(user: UserLogin):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM users WHERE email = %s",
            (user.email.lower(),)
        )

        existing_user = cursor.fetchone()

        if existing_user is None:
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        if not password_hash.verify(
            user.password,
            existing_user["password_hash"]
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        user_data = {
            "id": existing_user["id"],
            "name": existing_user["name"],
            "email": existing_user["email"],
            "role": existing_user["role"]
        }

        access_token = create_access_token(user_data)

        return {
            "message": "Login successful",
            "access_token": access_token,
            "token_type": "bearer",
            "user": user_data
        }

    finally:
        conn.close()


# =================================
# CURRENT USER PROFILE
# =================================

@app.get("/api/auth/me")
def get_my_profile(
    current_user: dict = Depends(get_current_user)
):

    return {
        "user": current_user
    }


# =================================
# PUBLIC PRODUCT APIs
# =================================

@app.get("/api/products")
def get_products(category: str = None, search: str = None):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        query = "SELECT * FROM products WHERE 1=1"
        params = []

        if category and category.lower() != "all":
            query += " AND LOWER(category) = LOWER(%s)"
            params.append(category)

        if search:
            query += " AND LOWER(name) LIKE LOWER(%s)"
            params.append(f"%{search}%")

        cursor.execute(query, params)

        products = [
            dict(row)
            for row in cursor.fetchall()
        ]

        return {
            "count": len(products),
            "products": products
        }

    finally:
        conn.close()


@app.get("/api/products/{product_id}")
def get_product(product_id: int):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM products WHERE id = %s",
            (product_id,)
        )

        product = cursor.fetchone()

        if product is None:
            raise HTTPException(
                status_code=404,
                detail="Product not found"
            )

        return dict(product)

    finally:
        conn.close()


# =================================
# SELLER PRODUCT MANAGEMENT
# =================================

@app.get("/api/seller/products")
def get_seller_products(
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT *
            FROM products
            WHERE seller_id = %s
            ORDER BY id DESC
            """,
            (current_seller["id"],)
        )

        products = [
            dict(row)
            for row in cursor.fetchall()
        ]

        return {
            "count": len(products),
            "products": products
        }

    finally:
        conn.close()


@app.post("/api/seller/products")
def add_seller_product(
    product: ProductCreate,
    current_seller: dict = Depends(get_current_seller)
):

    if not product.name.strip():
        raise HTTPException(
            status_code=400,
            detail="Product name cannot be empty"
        )

    if not product.category.strip():
        raise HTTPException(
            status_code=400,
            detail="Category cannot be empty"
        )

    if product.price <= 0:
        raise HTTPException(
            status_code=400,
            detail="Price must be greater than zero"
        )

    if product.stock < 0:
        raise HTTPException(
            status_code=400,
            detail="Stock cannot be negative"
        )

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            INSERT INTO products
            (name, price, category, description, image, stock, seller_id)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                product.name.strip(),
                product.price,
                product.category.strip(),
                product.description,
                product.image,
                product.stock,
                current_seller["id"]
            )
        )

        conn.commit()

        return {
            "message": "Product added successfully",
            "product_id": cursor.fetchone()["id"]
        }

    finally:
        conn.close()


@app.put("/api/seller/products/{product_id}")
def update_seller_product(
    product_id: int,
    product: ProductUpdate,
    current_seller: dict = Depends(get_current_seller)
):

    if not product.name.strip():
        raise HTTPException(
            status_code=400,
            detail="Product name cannot be empty"
        )

    if not product.category.strip():
        raise HTTPException(
            status_code=400,
            detail="Category cannot be empty"
        )

    if product.price <= 0:
        raise HTTPException(
            status_code=400,
            detail="Price must be greater than zero"
        )

    if product.stock < 0:
        raise HTTPException(
            status_code=400,
            detail="Stock cannot be negative"
        )

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            UPDATE products
            SET name = %s,
                price = %s,
                category = %s,
                description = %s,
                image = %s,
                stock = %s
            WHERE id = %s AND seller_id = %s
            """,
            (
                product.name.strip(),
                product.price,
                product.category.strip(),
                product.description,
                product.image,
                product.stock,
                product_id,
                current_seller["id"]
            )
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Product not found or does not belong to you"
            )

        conn.commit()

        return {
            "message": "Product updated successfully"
        }

    finally:
        conn.close()


@app.delete("/api/seller/products/{product_id}")
def delete_seller_product(
    product_id: int,
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            DELETE FROM products
            WHERE id = %s AND seller_id = %s
            """,
            (product_id, current_seller["id"])
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Product not found or does not belong to you"
            )

        conn.commit()

        return {
            "message": "Product deleted successfully"
        }

    finally:
        conn.close()


# =================================
# BUYER ORDER PLACEMENT
# =================================

@app.post("/api/orders")
def place_order(
    order: OrderCreate,
    current_buyer: dict = Depends(get_current_buyer)
):

    if not order.phone.isdigit() or len(order.phone) != 10:
        raise HTTPException(
            status_code=400,
            detail="Enter a valid 10-digit phone number"
        )

    if not order.pincode.isdigit() or len(order.pincode) != 6:
        raise HTTPException(
            status_code=400,
            detail="Enter a valid 6-digit PIN code"
        )

    if not order.address.strip() or not order.city.strip():
        raise HTTPException(
            status_code=400,
            detail="Address and city are required"
        )

    conn = get_connection()
    cursor = conn.cursor()

    try:

        total_amount = 0
        verified_items = []

        for item in order.items:

            cursor.execute(
                """
                SELECT id, name, price, stock
                FROM products
                WHERE id = %s
                """,
                (item.product_id,)
            )

            product = cursor.fetchone()

            if product is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Product {item.product_id} not found"
                )

            if product["stock"] < item.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for {product['name']}"
                )

            item_total = product["price"] * item.quantity
            total_amount += item_total

            verified_items.append({
                "product_id": product["id"],
                "name": product["name"],
                "price": product["price"],
                "quantity": item.quantity
            })

        cursor.execute(
            """
            INSERT INTO orders
            (
                buyer_id,
                customer_name,
                phone,
                address,
                city,
                pincode,
                total_amount,
                status
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                current_buyer["id"],
                current_buyer["name"],
                order.phone,
                order.address.strip(),
                order.city.strip(),
                order.pincode,
                total_amount,
                "Pending"
            )
        )

        order_id = cursor.fetchone()["id"]

        for item in verified_items:

            cursor.execute(
                """
                INSERT INTO order_items
                (order_id, product_id, quantity, price)
                VALUES (%s, %s, %s, %s)
                """,
                (
                    order_id,
                    item["product_id"],
                    item["quantity"],
                    item["price"]
                )
            )

            cursor.execute(
                """
                UPDATE products
                SET stock = stock - %s
                WHERE id = %s AND stock >= %s
                """,
                (
                    item["quantity"],
                    item["product_id"],
                    item["quantity"]
                )
            )

            if cursor.rowcount == 0:
                raise HTTPException(
                    status_code=400,
                    detail="Product stock changed. Please try again."
                )

        conn.commit()

        return {
            "message": "Order placed successfully",
            "order_id": order_id,
            "total_amount": round(total_amount, 2),
            "status": "Pending",
            "items": verified_items
        }

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# =================================
# BUYER ORDER HISTORY
# =================================

@app.get("/api/orders/my-orders")
def get_my_orders(
    current_buyer: dict = Depends(get_current_buyer)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT *
            FROM orders
            WHERE buyer_id = %s
            ORDER BY id DESC
            """,
            (current_buyer["id"],)
        )

        orders = [
            dict(row)
            for row in cursor.fetchall()
        ]

        for order in orders:

            cursor.execute(
                """
                SELECT
                    order_items.product_id,
                    order_items.quantity,
                    order_items.price,
                    products.name,
                    products.image
                FROM order_items
                JOIN products
                ON order_items.product_id = products.id
                WHERE order_items.order_id = %s
                """,
                (order["id"],)
            )

            order["items"] = [
                dict(row)
                for row in cursor.fetchall()
            ]

        return {
            "count": len(orders),
            "orders": orders
        }

    finally:
        conn.close()


# =================================
# AUCTION HELPERS
# =================================

def parse_auction_datetime(value: str):

    try:
        parsed = datetime.fromisoformat(value)

        if parsed.tzinfo is None:
            parsed = parsed.replace(
                tzinfo=ZoneInfo("Asia/Kolkata")
            )

        return parsed.astimezone(timezone.utc)

    except (ValueError, TypeError):
        raise HTTPException(
            status_code=400,
            detail="Invalid auction date or time"
        )


def update_finished_auctions(cursor):

    now = datetime.now(timezone.utc).isoformat()

    cursor.execute(
        """
        SELECT id
        FROM auctions
        WHERE status != 'Ended'
        AND ends_at <= %s
        """,
        (now,)
    )

    finished_auctions = cursor.fetchall()

    for auction in finished_auctions:

        cursor.execute(
            """
            SELECT bidder_id, amount
            FROM bids
            WHERE auction_id = %s
            ORDER BY amount DESC, id DESC
            LIMIT 1
            """,
            (auction["id"],)
        )

        highest_bid = cursor.fetchone()

        winner_id = (
            highest_bid["bidder_id"]
            if highest_bid else None
        )

        cursor.execute(
            """
            UPDATE auctions
            SET status = 'Ended',
                winner_id = %s
            WHERE id = %s
            """,
            (winner_id, auction["id"])
        )


def update_started_auctions(cursor):

    now = datetime.now(timezone.utc).isoformat()

    cursor.execute(
        """
        UPDATE auctions
        SET status = 'Active'
        WHERE status = 'Scheduled'
        AND starts_at <= %s
        AND ends_at > %s
        """,
        (now, now)
    )


# =================================
# CREATE AUCTION - SELLER
# =================================

@app.post("/api/auctions")
def create_auction(
    auction: AuctionCreate,
    current_seller: dict = Depends(get_current_seller)
):

    starts_at = parse_auction_datetime(auction.starts_at)
    ends_at = parse_auction_datetime(auction.ends_at)

    now = datetime.now(timezone.utc)

    if starts_at >= ends_at:
        raise HTTPException(
            status_code=400,
            detail="Auction end time must be after start time"
        )

    if ends_at <= now:
        raise HTTPException(
            status_code=400,
            detail="Auction end time must be in the future"
        )

    status = "Scheduled" if starts_at > now else "Active"

    conn = get_connection()
    cursor = conn.cursor()

    try:

        cursor.execute(
            """
            SELECT id, name, stock
            FROM products
            WHERE id = %s AND seller_id = %s
            FOR UPDATE
            """,
            (
                auction.product_id,
                current_seller["id"]
            )
        )

        product = cursor.fetchone()

        if product is None:
            raise HTTPException(
                status_code=404,
                detail="Product not found or does not belong to you"
            )

        if product["stock"] <= 0:
            raise HTTPException(
                status_code=400,
                detail="This product is out of stock"
            )

        cursor.execute(
            """
            INSERT INTO auctions
            (
                product_id,
                seller_id,
                starting_price,
                current_bid,
                starts_at,
                ends_at,
                status
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                auction.product_id,
                current_seller["id"],
                auction.starting_price,
                auction.starting_price,
                starts_at.isoformat(),
                ends_at.isoformat(),
                status
            )
        )

        auction_id = cursor.fetchone()["id"]

        conn.commit()

        return {
            "message": "Auction created successfully",
            "auction_id": auction_id,
            "product": product["name"],
            "starting_price": auction.starting_price,
            "status": status
        }

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# =================================
# SELLER AUCTION LIST
# =================================

@app.get("/api/auctions/my-auctions")
def get_my_auctions(
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)
        update_started_auctions(cursor)

        cursor.execute(
            """
            SELECT
                auctions.*,
                products.name AS product_name,
                products.image AS product_image
            FROM auctions
            JOIN products
                ON auctions.product_id = products.id
            WHERE auctions.seller_id = %s
            ORDER BY auctions.id DESC
            """,
            (current_seller["id"],)
        )

        auctions = [
            dict(row)
            for row in cursor.fetchall()
        ]

        conn.commit()

        return {
            "count": len(auctions),
            "auctions": auctions
        }

    finally:
        conn.close()


# =================================
# VIEW AUCTION BIDS - SELLER
# =================================

@app.get("/api/auctions/{auction_id}/bids")
def get_auction_bids(
    auction_id: int,
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)

        cursor.execute(
            """
            SELECT id
            FROM auctions
            WHERE id = %s AND seller_id = %s
            """,
            (auction_id, current_seller["id"])
        )

        auction = cursor.fetchone()

        if auction is None:
            raise HTTPException(
                status_code=404,
                detail="Auction not found"
            )

        cursor.execute(
            """
            SELECT
                bids.id,
                bids.amount,
                bids.created_at,
                users.name AS bidder_name
            FROM bids
            JOIN users
                ON bids.bidder_id = users.id
            WHERE bids.auction_id = %s
            ORDER BY bids.amount DESC, bids.id DESC
            """,
            (auction_id,)
        )

        bids = [
            dict(row)
            for row in cursor.fetchall()
        ]

        conn.commit()

        return {
            "auction_id": auction_id,
            "count": len(bids),
            "bids": bids
        }

    finally:
        conn.close()

# =================================
# PUBLIC BID HISTORY
# =================================

@app.get("/api/auctions/{auction_id}/history")
def get_public_bid_history(auction_id: int):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)

        cursor.execute(
            """
            SELECT id
            FROM auctions
            WHERE id = %s
            FOR UPDATE
            """,
            (auction_id,)
        )

        auction = cursor.fetchone()

        if auction is None:
            raise HTTPException(
                status_code=404,
                detail="Auction not found"
            )

        cursor.execute(
            """
            SELECT
                bids.amount,
                bids.created_at
            FROM bids
            WHERE bids.auction_id = %s
            ORDER BY bids.created_at DESC, bids.id DESC
            """,
            (auction_id,)
        )

        bids = [
            dict(row)
            for row in cursor.fetchall()
        ]

        conn.commit()

        return {
            "auction_id": auction_id,
            "count": len(bids),
            "bids": bids
        }

    finally:
        conn.close()


# =================================
# BUYER AUCTION LIST
# =================================

@app.get("/api/auctions")
def get_available_auctions():

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)
        update_started_auctions(cursor)

        cursor.execute(
            """
            SELECT
                auctions.id,
                auctions.product_id,
                auctions.seller_id,
                auctions.starting_price,
                auctions.current_bid,
                auctions.starts_at,
                auctions.ends_at,
                auctions.status,
                products.name AS product_name,
                products.description,
                products.image AS product_image,
                products.category,
                users.name AS seller_name
            FROM auctions
            JOIN products
                ON auctions.product_id = products.id
            JOIN users
                ON auctions.seller_id = users.id
            WHERE auctions.status IN ('Active', 'Scheduled')
            ORDER BY auctions.starts_at ASC
            """
        )

        auctions = [
            dict(row)
            for row in cursor.fetchall()
        ]

        conn.commit()

        return {
            "count": len(auctions),
            "auctions": auctions
        }

    finally:
        conn.close()


# =================================
# BUYER AUCTION DETAILS AND RESULTS
# =================================

@app.get("/api/auctions/{auction_id}")
def get_auction_details(auction_id: int):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)
        update_started_auctions(cursor)

        cursor.execute(
            """
            SELECT
                auctions.*,
                products.name AS product_name,
                products.description,
                products.image AS product_image,
                products.category,
                users.name AS seller_name,
                winner.name AS winner_name
            FROM auctions
            JOIN products
                ON auctions.product_id = products.id
            JOIN users
                ON auctions.seller_id = users.id
            LEFT JOIN users AS winner
                ON auctions.winner_id = winner.id
            WHERE auctions.id = %s
            """,
            (auction_id,)
        )

        auction = cursor.fetchone()

        if auction is None:
            raise HTTPException(
                status_code=404,
                detail="Auction not found"
            )

        result = dict(auction)

        cursor.execute(
            """
            SELECT COUNT(*) AS bid_count
            FROM bids
            WHERE auction_id = %s
            """,
            (auction_id,)
        )

        result["bid_count"] = cursor.fetchone()["bid_count"]

        conn.commit()

        return result

    finally:
        conn.close()


# =================================
# PLACE BID - BUYER
# =================================

@app.post("/api/auctions/{auction_id}/bid")
def place_bid(
    auction_id: int,
    bid: BidCreate,
    current_buyer: dict = Depends(get_current_buyer)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        # Lock the database transaction to prevent
        # simultaneous bids from overwriting each other.

        update_finished_auctions(cursor)

        cursor.execute(
            """
            SELECT *
            FROM auctions
            WHERE id = %s
            """,
            (auction_id,)
        )

        auction = cursor.fetchone()

        if auction is None:
            raise HTTPException(
                status_code=404,
                detail="Auction not found"
            )

        if auction["seller_id"] == current_buyer["id"]:
            raise HTTPException(
                status_code=403,
                detail="You cannot bid on your own auction"
            )

        now = datetime.now(timezone.utc)

        starts_at = datetime.fromisoformat(auction["starts_at"])
        ends_at = datetime.fromisoformat(auction["ends_at"])

        if starts_at.tzinfo is None:
            starts_at = starts_at.replace(tzinfo=timezone.utc)

        if ends_at.tzinfo is None:
            ends_at = ends_at.replace(tzinfo=timezone.utc)

        if now < starts_at:
            raise HTTPException(
                status_code=400,
                detail="Auction has not started yet"
            )

        if now >= ends_at or auction["status"] == "Ended":
            raise HTTPException(
                status_code=400,
                detail="Auction has ended"
            )

        minimum_bid = float(auction["current_bid"]) + 100

        if bid.amount < minimum_bid:
            raise HTTPException(
                status_code=400,
                detail=f"Your bid must be at least ₹{minimum_bid:.2f}"
            )

        # Save the bid in the database.
        cursor.execute(
            """
            INSERT INTO bids
            (auction_id, bidder_id, amount)
            VALUES (%s, %s, %s)
            """,
            (
                auction_id,
                current_buyer["id"],
                bid.amount
            )
        )

        # Update the current highest bid.
        cursor.execute(
            """
            UPDATE auctions
            SET current_bid = %s,
                status = 'Active'
            WHERE id = %s
            """,
            (bid.amount, auction_id)
        )

        conn.commit()

        return {
            "message": "Your bid was placed successfully!",
            "auction_id": auction_id,
            "bid_amount": bid.amount,
            "current_bid": bid.amount,
            "minimum_next_bid": bid.amount + 100
        }

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# =================================
# CATEGORIES
# =================================

@app.get("/api/categories")
def get_categories():

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT DISTINCT category
            FROM products
            ORDER BY category
            """
        )

        categories = [
            row["category"]
            for row in cursor.fetchall()
        ]

        return {
            "categories": ["All"] + categories
        }

    finally:
        conn.close()


# =================================
# SERVE FRONTEND
# =================================

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app.mount(
    "/",
    StaticFiles(directory=str(FRONTEND_DIR), html=True),
    name="frontend"
)