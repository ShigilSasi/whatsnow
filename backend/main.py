from contextlib import asynccontextmanager
import asyncio
import base64
import binascii
import json
import uuid

from fastapi import FastAPI, HTTPException, Depends, WebSocket, WebSocketDisconnect, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from pydantic import BaseModel, EmailStr, Field
from pwdlib import PasswordHash

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from pathlib import Path

import jwt

from backend.database import get_connection, initialize_database
from backend.realtime import realtime_manager, to_json_safe

import os
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


# =================================
# LIFESPAN & BACKGROUND WORKER
# =================================

def _run_auction_lifecycle_tick():
    conn = get_connection()
    cursor = conn.cursor()
    try:
        started = update_started_auctions(cursor)
        ended = update_finished_auctions(cursor)
        conn.commit()
        return started, ended
    except Exception:
        conn.rollback()
        return [], []
    finally:
        conn.close()


async def auction_lifecycle_worker():
    """Periodically activate scheduled auctions and close expired auctions."""
    while True:
        try:
            await asyncio.sleep(5)
            started, ended = await asyncio.to_thread(_run_auction_lifecycle_tick)

            for item in started:
                linked = await asyncio.to_thread(get_streams_for_auction, item["id"])
                await realtime_manager.broadcast_auction_status(
                    item["id"],
                    {
                        "type": "auction_started",
                        "auction_id": item["id"],
                        "status": "Active",
                        "current_bid": to_json_safe(item["current_bid"]),
                    },
                    linked_stream_ids=linked,
                )

            for item in ended:
                linked = await asyncio.to_thread(get_streams_for_auction, item["id"])
                await realtime_manager.broadcast_auction_status(
                    item["id"],
                    {
                        "type": "auction_ended",
                        "auction_id": item["id"],
                        "status": "Ended",
                        "winner_id": item["winner_id"],
                        "winner_name": item["winner_name"],
                        "final_price": to_json_safe(item["final_price"]),
                    },
                    linked_stream_ids=linked,
                )
        except asyncio.CancelledError:
            break
        except Exception:
            await asyncio.sleep(5)


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    worker_task = asyncio.create_task(auction_lifecycle_worker())
    try:
        yield
    finally:
        worker_task.cancel()
        try:
            await worker_task
        except asyncio.CancelledError:
            pass


# =================================
# FASTAPI APPLICATION
# =================================

app = FastAPI(
    title="What'sNow API",
    description="Backend API for the What'sNow social shopping platform",
    version="1.1.0",
    lifespan=lifespan,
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


@app.middleware("http")
async def add_static_no_cache_header(request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.endswith((".html", ".css", ".js")):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return response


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
ACCESS_TOKEN_EXPIRE_MINUTES = 240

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


def decode_user_from_token(token: str) -> dict | None:
    """Validate a JWT token and return the user dict from PostgreSQL, or None."""
    if not token:
        return None
    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
        return None

    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT id, name, email, role, approval_status, requested_role
            FROM users
            WHERE id = %s
            """,
            (user_id,)
        )
        user = cursor.fetchone()
        return dict(user) if user else None
    finally:
        conn.close()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):

    user = decode_user_from_token(credentials.credentials)

    if user is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"}
        )

    return user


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

    if current_user.get("approval_status", "Approved") != "Approved":
        raise HTTPException(
            status_code=403,
            detail="Seller account is awaiting admin approval"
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

    if current_user.get("approval_status", "Approved") != "Approved":
        raise HTTPException(
            status_code=403,
            detail="Buyer account is awaiting admin approval"
        )

    return current_user


# =================================
# ADMIN AUTHORIZATION
# =================================

def get_current_admin(
    current_user: dict = Depends(get_current_user)
):

    if current_user["role"] != "admin":
        raise HTTPException(
            status_code=403,
            detail="Only admins can access this feature"
        )

    if current_user.get("approval_status", "Approved") != "Approved":
        raise HTTPException(
            status_code=403,
            detail="Admin account is awaiting approval by an existing admin"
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


class RoleApprovalRequestCreate(BaseModel):
    requested_role: str
    notes: str = ""


class AdminUserManageRequest(BaseModel):
    role: str
    approval_status: str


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


class ImageUploadRequest(BaseModel):
    filename: str = "product.jpg"
    content_type: str = "image/jpeg"
    data_base64: str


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
    payment_method: str = "UPI"
    payment_details: str = ""


class SellerWithdrawRequest(BaseModel):
    amount: float = Field(gt=0)
    method: str = "UPI / Bank"
    destination: str = ""


ORDER_STATUSES = [
    "Pending",
    "Confirmed",
    "Packed",
    "Shipped",
    "Out for Delivery",
    "Delivered",
    "Cancelled",
]


class ShippingUpdate(BaseModel):
    status: str
    tracking_number: str | None = None
    carrier: str | None = None
    estimated_delivery: str | None = None
    location: str = ""
    note: str = ""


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


class AuctionCheckout(BaseModel):
    phone: str
    address: str
    city: str
    pincode: str
    payment_method: str = "UPI"
    payment_details: str = ""


ALLOWED_PAYMENT_METHODS = {
    "upi": "UPI",
    "card": "Card",
    "wallet": "Wallet",
    "cod": "COD",
}
PLATFORM_FEE_RATE = 0.05


def resolve_payment_details(method: str | None) -> tuple[str, str]:
    key = (method or "UPI").strip().lower()
    normalized = ALLOWED_PAYMENT_METHODS.get(key)
    if not normalized:
        raise HTTPException(
            status_code=400,
            detail="Payment method must be UPI, Card, Wallet, or COD",
        )
    status = "Pending" if normalized == "COD" else "Paid"
    return normalized, status


# =================================
# LIVE STREAM MODELS
# =================================

class StreamCreate(BaseModel):
    title: str
    description: str = ""
    category: str = "General"
    thumbnail: str = "🎥"
    featured_product_id: int | None = None
    auction_id: int | None = None
    stream_mode: str = "showcase"
    go_live_now: bool = True


class StreamFeatureProduct(BaseModel):
    product_id: int | None = None
    auction_id: int | None = None


class StreamMessageCreate(BaseModel):
    message: str
    message_type: str = "chat"


class StreamPinUpdate(BaseModel):
    pinned_message: str = ""
    message_id: int | None = None


class SellerApplicationCreate(BaseModel):
    categories: list[str] = Field(min_length=1)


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

    if user.role.lower() not in ["buyer", "seller", "admin"]:
        raise HTTPException(
            status_code=400,
            detail="Role must be buyer, seller, or admin"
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
        requested_role = user.role.lower()

        cursor.execute(
            """
            SELECT COUNT(*) AS cnt
            FROM users
            WHERE role = 'admin' AND approval_status = 'Approved'
            """
        )
        approved_admin_count = int(cursor.fetchone()["cnt"] or 0)

        # Bootstrap first admin automatically; all other Buyer/Seller/Admin signups require Admin approval
        initial_approval = (
            "Approved" if (requested_role == "admin" and approved_admin_count == 0) else "Pending"
        )

        cursor.execute(
            """
            INSERT INTO users
            (name, email, password_hash, role, approval_status, requested_role)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                user.name.strip(),
                user.email.lower(),
                hashed_password,
                requested_role,
                initial_approval,
                requested_role,
            )
        )
        new_user_id = cursor.fetchone()["id"]

        cursor.execute(
            """
            INSERT INTO approval_requests
            (user_id, requested_role, request_type, notes, status)
            VALUES (%s, %s, 'account_signup', %s, %s)
            """,
            (
                new_user_id,
                requested_role,
                f"New {requested_role} registration",
                initial_approval,
            )
        )

        conn.commit()

        return {
            "message": (
                "Registration successful"
                if initial_approval == "Approved"
                else f"Registration submitted for Admin approval ({requested_role})"
            ),
            "role": requested_role,
            "approval_status": initial_approval,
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
            "role": existing_user["role"],
            "approval_status": existing_user.get("approval_status", "Approved"),
            "requested_role": existing_user.get("requested_role") or existing_user["role"],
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
        query = """
            SELECT products.*, u.name AS seller_name
            FROM products
            LEFT JOIN users u ON products.seller_id = u.id
            WHERE 1=1
        """
        params = []

        if category and category.lower() != "all":
            query += " AND LOWER(products.category) = LOWER(%s)"
            params.append(category)

        if search:
            query += " AND (LOWER(products.name) LIKE LOWER(%s) OR LOWER(COALESCE(products.description, '')) LIKE LOWER(%s))"
            params.extend([f"%{search}%", f"%{search}%"])

        query += " ORDER BY products.id DESC"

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
            """
            SELECT products.*, u.name AS seller_name
            FROM products
            LEFT JOIN users u ON products.seller_id = u.id
            WHERE products.id = %s
            """,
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

ALLOWED_IMAGE_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
}
MAX_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024


@app.post("/api/seller/upload-image")
def upload_seller_image(
    payload: ImageUploadRequest,
    current_seller: dict = Depends(get_current_seller)
):

    raw_b64 = payload.data_base64.strip()
    content_type = (payload.content_type or "image/jpeg").lower().strip()

    if raw_b64.startswith("data:") and ";base64," in raw_b64:
        header, raw_b64 = raw_b64.split(";base64,", 1)
        inferred_type = header[5:].lower().strip()
        if inferred_type:
            content_type = inferred_type

    if content_type == "image/jpg":
        content_type = "image/jpeg"
    if content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format. Use JPEG, PNG, WebP, or GIF.",
        )

    try:
        binary = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="Invalid base64 image data")

    if not binary:
        raise HTTPException(status_code=400, detail="Empty image upload")
    if len(binary) > MAX_IMAGE_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image too large (max 4 MB)",
        )

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            INSERT INTO uploaded_images (seller_id, filename, content_type, data)
            VALUES (%s, %s, %s, %s)
            RETURNING id
            """,
            (
                current_seller["id"],
                (payload.filename or "product.jpg").strip()[:120],
                content_type,
                binary,
            ),
        )
        image_id = cursor.fetchone()["id"]
        conn.commit()
        return {
            "image_id": image_id,
            "image_url": f"/api/images/{image_id}",
        }
    finally:
        conn.close()


@app.get("/api/images/{image_id}")
def get_uploaded_image(image_id: int):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT content_type, data FROM uploaded_images WHERE id = %s",
            (image_id,),
        )
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Image not found")

        return Response(
            content=bytes(row["data"]),
            media_type=row["content_type"],
            headers={"Cache-Control": "public, max-age=86400"},
        )
    finally:
        conn.close()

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

    payment_method, payment_status = resolve_payment_details(order.payment_method)
    txn_ref = f"TXN-{uuid.uuid4().hex[:8].upper()}"

    conn = get_connection()
    cursor = conn.cursor()

    try:

        total_amount = 0
        verified_items = []
        seller_totals: dict[int | None, float] = {}

        for item in order.items:

            cursor.execute(
                """
                SELECT id, name, price, stock, seller_id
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

            item_total = float(product["price"]) * item.quantity
            total_amount += item_total
            s_id = product["seller_id"]
            seller_totals[s_id] = seller_totals.get(s_id, 0.0) + item_total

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
                status,
                payment_method,
                payment_status,
                transaction_ref
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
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
                "Pending",
                payment_method,
                payment_status,
                txn_ref,
            )
        )

        order_id = cursor.fetchone()["id"]

        for idx, (s_id, gross) in enumerate(seller_totals.items()):
            fee = round(gross * PLATFORM_FEE_RATE, 2)
            net_amt = round(gross - fee, 2)
            row_ref = txn_ref if len(seller_totals) == 1 else f"{txn_ref}-{idx + 1}"
            cursor.execute(
                """
                INSERT INTO transactions
                (txn_ref, order_id, buyer_id, seller_id, txn_type, payment_method, payment_status,
                 gross_amount, platform_fee, seller_net_amount, notes)
                VALUES (%s, %s, %s, %s, 'order_payment', %s, %s, %s, %s, %s, %s)
                """,
                (
                    row_ref,
                    order_id,
                    current_buyer["id"],
                    s_id,
                    payment_method,
                    payment_status,
                    round(gross, 2),
                    fee,
                    net_amt,
                    (order.payment_details or f"{payment_method} order checkout").strip()[:160],
                ),
            )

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

        cursor.execute(
            """
            INSERT INTO order_tracking_events
            (order_id, status, location, note, updated_by)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                order_id,
                "Pending",
                order.city.strip(),
                "Order placed and awaiting seller confirmation",
                current_buyer["id"]
            )
        )

        conn.commit()

        return {
            "message": "Order placed successfully",
            "order_id": order_id,
            "total_amount": round(total_amount, 2),
            "status": "Pending",
            "payment_method": payment_method,
            "payment_status": payment_status,
            "transaction_ref": txn_ref,
            "items": verified_items
        }

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


def fetch_order_items_and_events(cursor, order_id: int):
    cursor.execute(
        """
        SELECT
            order_items.product_id,
            order_items.quantity,
            order_items.price,
            products.name,
            products.image,
            products.seller_id
        FROM order_items
        JOIN products
        ON order_items.product_id = products.id
        WHERE order_items.order_id = %s
        """,
        (order_id,)
    )
    items = [dict(row) for row in cursor.fetchall()]

    cursor.execute(
        """
        SELECT
            id,
            order_id,
            status,
            location,
            note,
            created_at
        FROM order_tracking_events
        WHERE order_id = %s
        ORDER BY created_at ASC, id ASC
        """,
        (order_id,)
    )
    tracking_events = [dict(row) for row in cursor.fetchall()]

    return items, tracking_events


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
            items, tracking_events = fetch_order_items_and_events(
                cursor, order["id"]
            )
            order["items"] = items
            order["tracking_events"] = tracking_events

        return {
            "count": len(orders),
            "orders": orders
        }

    finally:
        conn.close()


# =================================
# ORDER TRACKING DETAILS
# =================================

@app.get("/api/orders/{order_id}/tracking")
def get_order_tracking(
    order_id: int,
    current_user: dict = Depends(get_current_user)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM orders WHERE id = %s",
            (order_id,)
        )
        order = cursor.fetchone()
        if order is None:
            raise HTTPException(status_code=404, detail="Order not found")

        order_dict = dict(order)
        items, tracking_events = fetch_order_items_and_events(cursor, order_id)

        is_buyer_owner = (
            current_user["role"] == "buyer"
            and order_dict.get("buyer_id") == current_user["id"]
        )
        is_seller_owner = (
            current_user["role"] == "seller"
            and any(item.get("seller_id") == current_user["id"] for item in items)
        )

        if not (is_buyer_owner or is_seller_owner):
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to view this order"
            )

        order_dict["items"] = items
        order_dict["tracking_events"] = tracking_events
        return order_dict

    finally:
        conn.close()


# =================================
# SELLER ORDERS & SHIPPING UPDATES
# =================================

@app.get("/api/seller/orders")
def get_seller_orders(
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT DISTINCT o.*
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.id
            JOIN products p ON oi.product_id = p.id
            WHERE p.seller_id = %s
            ORDER BY o.id DESC
            """,
            (current_seller["id"],)
        )

        orders = [dict(row) for row in cursor.fetchall()]

        for order in orders:
            items, tracking_events = fetch_order_items_and_events(
                cursor, order["id"]
            )
            order["items"] = items
            order["tracking_events"] = tracking_events

        return {
            "count": len(orders),
            "orders": orders
        }

    finally:
        conn.close()


@app.put("/api/seller/orders/{order_id}/shipping")
async def update_order_shipping(
    order_id: int,
    update: ShippingUpdate,
    current_seller: dict = Depends(get_current_seller)
):

    normalized_status = update.status.strip()
    matched_status = next(
        (s for s in ORDER_STATUSES if s.lower() == normalized_status.lower()),
        None
    )
    if matched_status is None:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Allowed: {', '.join(ORDER_STATUSES)}"
        )

    estimated_delivery_dt = None
    if update.estimated_delivery and update.estimated_delivery.strip():
        est_raw = update.estimated_delivery.strip()
        try:
            estimated_delivery_dt = datetime.fromisoformat(est_raw)
            if estimated_delivery_dt.tzinfo is None:
                estimated_delivery_dt = estimated_delivery_dt.replace(
                    tzinfo=ZoneInfo("Asia/Kolkata")
                )
            estimated_delivery_dt = estimated_delivery_dt.astimezone(timezone.utc)
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail="Invalid estimated delivery date format"
            )

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT o.*
            FROM orders o
            WHERE o.id = %s
            FOR UPDATE
            """,
            (order_id,)
        )
        order = cursor.fetchone()
        if order is None:
            raise HTTPException(status_code=404, detail="Order not found")

        cursor.execute(
            """
            SELECT 1
            FROM order_items oi
            JOIN products p ON oi.product_id = p.id
            WHERE oi.order_id = %s AND p.seller_id = %s
            LIMIT 1
            """,
            (order_id, current_seller["id"])
        )
        if cursor.fetchone() is None:
            raise HTTPException(
                status_code=403,
                detail="You can only update shipping for orders containing your products"
            )

        new_tracking_number = (
            update.tracking_number.strip()
            if update.tracking_number is not None
            else order.get("tracking_number")
        )
        new_carrier = (
            update.carrier.strip()
            if update.carrier is not None
            else order.get("carrier")
        )
        new_estimated = (
            estimated_delivery_dt
            if estimated_delivery_dt is not None
            else order.get("estimated_delivery")
        )
        new_notes = (
            update.note.strip()
            if update.note.strip()
            else order.get("shipping_notes")
        )

        cursor.execute(
            """
            UPDATE orders
            SET status = %s,
                tracking_number = %s,
                carrier = %s,
                estimated_delivery = %s,
                shipping_notes = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING *
            """,
            (
                matched_status,
                new_tracking_number,
                new_carrier,
                new_estimated,
                new_notes,
                order_id,
            )
        )
        updated_order = dict(cursor.fetchone())

        note_text = update.note.strip() or f"Order status updated to {matched_status}"
        location_text = update.location.strip() or order.get("city") or ""

        cursor.execute(
            """
            INSERT INTO order_tracking_events
            (order_id, status, location, note, updated_by)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id, order_id, status, location, note, created_at
            """,
            (
                order_id,
                matched_status,
                location_text,
                note_text,
                current_seller["id"],
            )
        )
        new_event = dict(cursor.fetchone())

        items, tracking_events = fetch_order_items_and_events(cursor, order_id)
        updated_order["items"] = items
        updated_order["tracking_events"] = tracking_events

        conn.commit()

    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    await realtime_manager.broadcast_order_update(
        updated_order.get("buyer_id"),
        order_id,
        {
            "type": "order_status_updated",
            "order_id": order_id,
            "status": matched_status,
            "tracking_number": updated_order.get("tracking_number"),
            "carrier": updated_order.get("carrier"),
            "estimated_delivery": updated_order.get("estimated_delivery"),
            "event": new_event,
            "order": updated_order,
        },
    )

    return {
        "message": f"Order #{order_id} updated to {matched_status}",
        "order": to_json_safe(updated_order),
    }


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


def get_streams_for_auction(auction_id: int) -> list[int]:
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            "SELECT id FROM live_streams WHERE auction_id = %s AND status != 'Ended'",
            (auction_id,)
        )
        return [row["id"] for row in cursor.fetchall()]
    finally:
        conn.close()


def update_finished_auctions(cursor):

    now = datetime.now(timezone.utc).isoformat()

    cursor.execute(
        """
        SELECT id, current_bid
        FROM auctions
        WHERE status != 'Ended'
        AND ends_at <= %s
        """,
        (now,)
    )

    finished_auctions = cursor.fetchall()
    ended_results = []

    for auction in finished_auctions:

        cursor.execute(
            """
            SELECT bids.bidder_id, bids.amount, users.name AS winner_name
            FROM bids
            JOIN users ON bids.bidder_id = users.id
            WHERE bids.auction_id = %s
            ORDER BY bids.amount DESC, bids.id DESC
            LIMIT 1
            """,
            (auction["id"],)
        )

        highest_bid = cursor.fetchone()

        winner_id = highest_bid["bidder_id"] if highest_bid else None
        winner_name = highest_bid["winner_name"] if highest_bid else None
        final_price = highest_bid["amount"] if highest_bid else auction["current_bid"]

        cursor.execute(
            """
            UPDATE auctions
            SET status = 'Ended',
                winner_id = %s
            WHERE id = %s
            """,
            (winner_id, auction["id"])
        )

        ended_results.append({
            "id": auction["id"],
            "winner_id": winner_id,
            "winner_name": winner_name,
            "final_price": final_price,
        })

    return ended_results


def update_started_auctions(cursor):

    now = datetime.now(timezone.utc).isoformat()

    cursor.execute(
        """
        UPDATE auctions
        SET status = 'Active'
        WHERE status = 'Scheduled'
        AND starts_at <= %s
        AND ends_at > %s
        RETURNING id, current_bid
        """,
        (now, now)
    )
    return [dict(row) for row in cursor.fetchall()]


# =================================
# CREATE AUCTION - SELLER
# =================================

@app.post("/api/auctions")
async def create_auction(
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
            SELECT id, name, stock, image, category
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

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()

    await realtime_manager.broadcast(
        "auctions_lobby",
        {
            "type": "auction_created",
            "auction_id": auction_id,
            "product_name": product["name"],
            "starting_price": auction.starting_price,
            "current_bid": auction.starting_price,
            "status": status,
        },
    )

    return {
        "message": "Auction created successfully",
        "auction_id": auction_id,
        "product": product["name"],
        "starting_price": auction.starting_price,
        "status": status
    }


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
                products.image AS product_image,
                winner.name AS winner_name,
                (SELECT COUNT(*) FROM bids WHERE bids.auction_id = auctions.id) AS bid_count
            FROM auctions
            JOIN products
                ON auctions.product_id = products.id
            LEFT JOIN users AS winner
                ON auctions.winner_id = winner.id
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
# BUYER WON AUCTIONS
# =================================

@app.get("/api/auctions/my-wins")
def get_my_won_auctions(
    current_buyer: dict = Depends(get_current_buyer)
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
                products.image AS product_image,
                products.category,
                users.name AS seller_name,
                o.id AS claimed_order_id,
                o.status AS claimed_order_status
            FROM auctions
            JOIN products ON auctions.product_id = products.id
            JOIN users ON auctions.seller_id = users.id
            LEFT JOIN orders o ON o.auction_id = auctions.id
            WHERE auctions.winner_id = %s AND auctions.status = 'Ended'
            ORDER BY auctions.id DESC
            """,
            (current_buyer["id"],)
        )

        wins = [dict(row) for row in cursor.fetchall()]
        conn.commit()
        return {"count": len(wins), "auctions": wins}
    finally:
        conn.close()


# =================================
# BUYER PLACED BIDS
# =================================

@app.get("/api/auctions/my-bids")
def get_my_placed_bids(
    current_buyer: dict = Depends(get_current_buyer)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)
        update_started_auctions(cursor)

        cursor.execute(
            """
            SELECT
                b.id AS bid_id,
                b.amount AS my_bid_amount,
                b.created_at AS bid_created_at,
                a.id AS auction_id,
                a.current_bid,
                a.status AS auction_status,
                a.ends_at,
                a.winner_id,
                p.name AS product_name,
                p.image AS product_image,
                p.category,
                u.name AS seller_name
            FROM bids b
            JOIN auctions a ON b.auction_id = a.id
            JOIN products p ON a.product_id = p.id
            JOIN users u ON a.seller_id = u.id
            WHERE b.bidder_id = %s
            ORDER BY b.id DESC
            LIMIT 50
            """,
            (current_buyer["id"],)
        )
        bids = [dict(row) for row in cursor.fetchall()]
        conn.commit()
        return {"count": len(bids), "bids": to_json_safe(bids)}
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
                bids.id,
                bids.amount,
                bids.created_at,
                users.name AS bidder_name
            FROM bids
            JOIN users ON bids.bidder_id = users.id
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
def get_available_auctions(status: str | None = None):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)
        update_started_auctions(cursor)

        where_clause = "WHERE auctions.status IN ('Active', 'Scheduled')"
        params: list = []

        if status:
            if status.lower() == "all":
                where_clause = ""
            elif status in ("Active", "Scheduled", "Ended"):
                where_clause = "WHERE auctions.status = %s"
                params.append(status)

        cursor.execute(
            f"""
            SELECT
                auctions.id,
                auctions.product_id,
                auctions.seller_id,
                auctions.starting_price,
                auctions.current_bid,
                auctions.starts_at,
                auctions.ends_at,
                auctions.status,
                auctions.winner_id,
                products.name AS product_name,
                products.description,
                products.image AS product_image,
                products.category,
                users.name AS seller_name,
                winner.name AS winner_name,
                o.id AS claimed_order_id,
                (SELECT COUNT(*) FROM bids WHERE bids.auction_id = auctions.id) AS bid_count
            FROM auctions
            JOIN products
                ON auctions.product_id = products.id
            JOIN users
                ON auctions.seller_id = users.id
            LEFT JOIN users AS winner
                ON auctions.winner_id = winner.id
            LEFT JOIN orders o
                ON o.auction_id = auctions.id
            {where_clause}
            ORDER BY
                CASE auctions.status WHEN 'Active' THEN 0 WHEN 'Scheduled' THEN 1 ELSE 2 END,
                auctions.starts_at ASC
            """,
            params,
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
                winner.name AS winner_name,
                o.id AS claimed_order_id
            FROM auctions
            JOIN products
                ON auctions.product_id = products.id
            JOIN users
                ON auctions.seller_id = users.id
            LEFT JOIN users AS winner
                ON auctions.winner_id = winner.id
            LEFT JOIN orders o
                ON o.auction_id = auctions.id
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

        cursor.execute(
            """
            SELECT
                bids.id,
                bids.amount,
                bids.created_at,
                users.name AS bidder_name
            FROM bids
            JOIN users ON bids.bidder_id = users.id
            WHERE bids.auction_id = %s
            ORDER BY bids.amount DESC, bids.id DESC
            LIMIT 20
            """,
            (auction_id,)
        )
        result["recent_bids"] = [dict(row) for row in cursor.fetchall()]

        conn.commit()

        return result

    finally:
        conn.close()


# =================================
# PLACE BID - BUYER (CONCURRENCY-SAFE + REAL-TIME)
# =================================

@app.post("/api/auctions/{auction_id}/bid")
async def place_bid(
    auction_id: int,
    bid: BidCreate,
    current_buyer: dict = Depends(get_current_buyer)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        # Lock the auction row to prevent simultaneous bids
        # from racing past each other.
        update_finished_auctions(cursor)

        cursor.execute(
            """
            SELECT *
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

        cursor.execute(
            """
            INSERT INTO bids
            (auction_id, bidder_id, amount)
            VALUES (%s, %s, %s)
            RETURNING id, created_at
            """,
            (
                auction_id,
                current_buyer["id"],
                bid.amount
            )
        )
        new_bid = cursor.fetchone()

        cursor.execute(
            """
            UPDATE auctions
            SET current_bid = %s,
                status = 'Active'
            WHERE id = %s
            """,
            (bid.amount, auction_id)
        )

        cursor.execute(
            "SELECT COUNT(*) AS bid_count FROM bids WHERE auction_id = %s",
            (auction_id,)
        )
        bid_count = cursor.fetchone()["bid_count"]

        cursor.execute(
            "SELECT id FROM live_streams WHERE auction_id = %s AND status != 'Ended'",
            (auction_id,)
        )
        linked_streams = [row["id"] for row in cursor.fetchall()]

        # Post live bid alert into linked stream chats
        saved_stream_messages = []
        for stream_id in linked_streams:
            cursor.execute(
                """
                INSERT INTO stream_messages
                (stream_id, user_id, sender_name, sender_role, message, message_type)
                VALUES (%s, %s, %s, 'buyer', %s, 'bid')
                RETURNING id, stream_id, user_id, sender_name, sender_role, message, message_type, is_pinned, created_at
                """,
                (
                    stream_id,
                    current_buyer["id"],
                    current_buyer["name"],
                    f"Placed a live bid of ₹{bid.amount:,.0f}!",
                )
            )
            saved_stream_messages.append(dict(cursor.fetchone()))

        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()

    broadcast_payload = {
        "type": "bid_placed",
        "auction_id": auction_id,
        "bid_id": new_bid["id"],
        "bid_amount": float(bid.amount),
        "current_bid": float(bid.amount),
        "minimum_next_bid": float(bid.amount) + 100,
        "bid_count": bid_count,
        "bidder_name": current_buyer["name"],
        "created_at": to_json_safe(new_bid["created_at"]),
    }

    await realtime_manager.broadcast_bid_update(
        auction_id,
        broadcast_payload,
        linked_stream_ids=linked_streams,
    )

    for msg in saved_stream_messages:
        await realtime_manager.broadcast(
            f"stream:{msg['stream_id']}",
            {"type": "chat_message", "data": msg},
        )

    return {
        "message": "Your bid was placed successfully!",
        "auction_id": auction_id,
        "bid_amount": bid.amount,
        "current_bid": bid.amount,
        "minimum_next_bid": bid.amount + 100,
        "bid_count": bid_count,
        "bidder_name": current_buyer["name"],
    }


@app.post("/api/auctions/{auction_id}/end")
async def end_auction_early(
    auction_id: int,
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM auctions WHERE id = %s FOR UPDATE",
            (auction_id,)
        )
        auction = cursor.fetchone()
        if auction is None:
            raise HTTPException(status_code=404, detail="Auction not found")
        if auction["seller_id"] != current_seller["id"]:
            raise HTTPException(status_code=403, detail="Only the auction seller can end this auction")
        if auction["status"] == "Ended":
            raise HTTPException(status_code=400, detail="Auction has already ended")

        cursor.execute(
            """
            SELECT bids.bidder_id, bids.amount, users.name AS winner_name
            FROM bids
            JOIN users ON bids.bidder_id = users.id
            WHERE bids.auction_id = %s
            ORDER BY bids.amount DESC, bids.id DESC
            LIMIT 1
            """,
            (auction_id,)
        )
        highest_bid = cursor.fetchone()
        winner_id = highest_bid["bidder_id"] if highest_bid else None
        winner_name = highest_bid["winner_name"] if highest_bid else None
        final_price = highest_bid["amount"] if highest_bid else auction["current_bid"]

        now_iso = datetime.now(timezone.utc).isoformat()
        cursor.execute(
            """
            UPDATE auctions
            SET status = 'Ended',
                winner_id = %s,
                ends_at = %s
            WHERE id = %s
            """,
            (winner_id, now_iso, auction_id)
        )

        linked_streams = [
            row["id"]
            for row in cursor.execute(
                "SELECT id FROM live_streams WHERE auction_id = %s AND status != 'Ended'",
                (auction_id,)
            ).fetchall()
        ]
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    await realtime_manager.broadcast_auction_status(
        auction_id,
        {
            "type": "auction_ended",
            "auction_id": auction_id,
            "status": "Ended",
            "winner_id": winner_id,
            "winner_name": winner_name,
            "final_price": to_json_safe(final_price),
        },
        linked_stream_ids=linked_streams,
    )

    return {
        "message": "Auction ended successfully",
        "auction_id": auction_id,
        "winner_id": winner_id,
        "winner_name": winner_name,
        "final_price": to_json_safe(final_price),
    }


@app.post("/api/auctions/{auction_id}/checkout")
def checkout_won_auction(
    auction_id: int,
    details: AuctionCheckout,
    current_buyer: dict = Depends(get_current_buyer)
):

    if not details.phone.isdigit() or len(details.phone) != 10:
        raise HTTPException(status_code=400, detail="Enter a valid 10-digit phone number")
    if not details.pincode.isdigit() or len(details.pincode) != 6:
        raise HTTPException(status_code=400, detail="Enter a valid 6-digit PIN code")
    if not details.address.strip() or not details.city.strip():
        raise HTTPException(status_code=400, detail="Address and city are required")

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)

        cursor.execute(
            """
            SELECT a.*, p.name AS product_name, p.stock AS product_stock
            FROM auctions a
            JOIN products p ON a.product_id = p.id
            WHERE a.id = %s
            FOR UPDATE
            """,
            (auction_id,)
        )
        auction = cursor.fetchone()
        if auction is None:
            raise HTTPException(status_code=404, detail="Auction not found")
        if auction["status"] != "Ended":
            raise HTTPException(status_code=400, detail="Auction has not ended yet")
        if auction["winner_id"] != current_buyer["id"]:
            raise HTTPException(status_code=403, detail="Only the winning bidder can checkout this auction")

        cursor.execute(
            "SELECT id FROM orders WHERE auction_id = %s",
            (auction_id,)
        )
        if cursor.fetchone() is not None:
            raise HTTPException(status_code=409, detail="This won auction has already been checked out")

        winning_price = float(auction["current_bid"])
        payment_method, payment_status = resolve_payment_details(details.payment_method)
        txn_ref = f"TXN-{uuid.uuid4().hex[:8].upper()}"

        cursor.execute(
            """
            INSERT INTO orders
            (buyer_id, customer_name, phone, address, city, pincode, total_amount, status, auction_id,
             payment_method, payment_status, transaction_ref)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'Pending', %s, %s, %s, %s)
            RETURNING id
            """,
            (
                current_buyer["id"],
                current_buyer["name"],
                details.phone,
                details.address.strip(),
                details.city.strip(),
                details.pincode,
                winning_price,
                auction_id,
                payment_method,
                payment_status,
                txn_ref,
            )
        )
        order_id = cursor.fetchone()["id"]

        fee = round(winning_price * PLATFORM_FEE_RATE, 2)
        net_amt = round(winning_price - fee, 2)
        cursor.execute(
            """
            INSERT INTO transactions
            (txn_ref, order_id, buyer_id, seller_id, txn_type, payment_method, payment_status,
             gross_amount, platform_fee, seller_net_amount, notes)
            VALUES (%s, %s, %s, %s, 'auction_payment', %s, %s, %s, %s, %s, %s)
            """,
            (
                txn_ref,
                order_id,
                current_buyer["id"],
                auction["seller_id"],
                payment_method,
                payment_status,
                round(winning_price, 2),
                fee,
                net_amt,
                (details.payment_details or f"Auction #{auction_id} checkout").strip()[:160],
            ),
        )

        cursor.execute(
            """
            INSERT INTO order_items (order_id, product_id, quantity, price)
            VALUES (%s, %s, 1, %s)
            """,
            (order_id, auction["product_id"], winning_price)
        )

        if auction["product_stock"] > 0:
            cursor.execute(
                "UPDATE products SET stock = stock - 1 WHERE id = %s AND stock > 0",
                (auction["product_id"],)
            )

        cursor.execute(
            """
            INSERT INTO order_tracking_events
            (order_id, status, location, note, updated_by)
            VALUES (%s, 'Pending', %s, %s, %s)
            """,
            (
                order_id,
                details.city.strip(),
                f"Auction #{auction_id} won and order placed",
                current_buyer["id"],
            )
        )

        conn.commit()

        return {
            "message": "Won auction order placed successfully!",
            "order_id": order_id,
            "auction_id": auction_id,
            "total_amount": round(winning_price, 2),
            "status": "Pending",
            "payment_method": payment_method,
            "payment_status": payment_status,
            "transaction_ref": txn_ref,
            "items": [
                {
                    "product_id": auction["product_id"],
                    "name": auction["product_name"],
                    "price": winning_price,
                    "quantity": 1,
                }
            ],
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# =================================
# LIVE STREAMING ENDPOINTS
# =================================

def enrich_stream_row(cursor, stream_row: dict) -> dict:
    stream = dict(stream_row)
    live_count = realtime_manager.get_stream_viewer_count(stream["id"])
    stream["active_viewers"] = max(live_count, int(stream.get("viewer_count") or 0)) if stream["status"] == "Live" else 0
    host_info = realtime_manager.get_stream_host(stream["id"])
    stream["broadcaster_online"] = host_info is not None
    if host_info:
        stream["stream_mode"] = host_info.get("stream_mode", stream.get("stream_mode", "showcase"))

    if stream.get("featured_product_id"):
        cursor.execute(
            "SELECT id, name, price, category, description, image, stock, seller_id FROM products WHERE id = %s",
            (stream["featured_product_id"],)
        )
        prod = cursor.fetchone()
        stream["featured_product"] = dict(prod) if prod else None
    else:
        stream["featured_product"] = None

    if stream.get("auction_id"):
        update_finished_auctions(cursor)
        update_started_auctions(cursor)
        cursor.execute(
            """
            SELECT a.*, p.name AS product_name, p.image AS product_image, w.name AS winner_name,
                   (SELECT COUNT(*) FROM bids WHERE bids.auction_id = a.id) AS bid_count
            FROM auctions a
            JOIN products p ON a.product_id = p.id
            LEFT JOIN users w ON a.winner_id = w.id
            WHERE a.id = %s
            """,
            (stream["auction_id"],)
        )
        auc = cursor.fetchone()
        stream["auction"] = dict(auc) if auc else None
    else:
        stream["auction"] = None

    return stream


@app.get("/api/streams")
def get_live_streams(status: str | None = None):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        where_clause = "WHERE ls.status IN ('Live', 'Scheduled')"
        params: list = []
        if status:
            if status.lower() == "all":
                where_clause = ""
            elif status in ("Live", "Scheduled", "Ended"):
                where_clause = "WHERE ls.status = %s"
                params.append(status)

        cursor.execute(
            f"""
            SELECT ls.*, u.name AS seller_name
            FROM live_streams ls
            JOIN users u ON ls.seller_id = u.id
            {where_clause}
            ORDER BY
                CASE ls.status WHEN 'Live' THEN 0 WHEN 'Scheduled' THEN 1 ELSE 2 END,
                ls.id DESC
            """,
            params,
        )
        rows = cursor.fetchall()
        streams = [enrich_stream_row(cursor, dict(r)) for r in rows]
        conn.commit()
        return {"count": len(streams), "streams": streams}
    finally:
        conn.close()


@app.get("/api/streams/saved")
def get_saved_streams(
    current_user: dict = Depends(get_current_user)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT ls.*, u.name AS seller_name, ss.created_at AS saved_at
            FROM saved_streams ss
            JOIN live_streams ls ON ss.stream_id = ls.id
            JOIN users u ON ls.seller_id = u.id
            WHERE ss.user_id = %s
            ORDER BY ss.created_at DESC
            """,
            (current_user["id"],)
        )
        rows = cursor.fetchall()
        streams = [enrich_stream_row(cursor, dict(r)) for r in rows]
        conn.commit()
        return {"count": len(streams), "streams": to_json_safe(streams)}
    finally:
        conn.close()


@app.post("/api/streams/{stream_id}/save")
def toggle_saved_stream(
    stream_id: int,
    current_user: dict = Depends(get_current_user)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute("SELECT id FROM live_streams WHERE id = %s", (stream_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Stream not found")

        cursor.execute(
            "SELECT 1 FROM saved_streams WHERE user_id = %s AND stream_id = %s",
            (current_user["id"], stream_id)
        )
        exists = cursor.fetchone() is not None
        if exists:
            cursor.execute(
                "DELETE FROM saved_streams WHERE user_id = %s AND stream_id = %s",
                (current_user["id"], stream_id)
            )
            saved = False
        else:
            cursor.execute(
                "INSERT INTO saved_streams (user_id, stream_id) VALUES (%s, %s)",
                (current_user["id"], stream_id)
            )
            saved = True
        conn.commit()
        return {"saved": saved, "stream_id": stream_id}
    finally:
        conn.close()


@app.get("/api/streams/my-streams")
def get_my_streams(
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT ls.*, u.name AS seller_name
            FROM live_streams ls
            JOIN users u ON ls.seller_id = u.id
            WHERE ls.seller_id = %s
            ORDER BY ls.id DESC
            """,
            (current_seller["id"],)
        )
        rows = cursor.fetchall()
        streams = [enrich_stream_row(cursor, dict(r)) for r in rows]
        conn.commit()
        return {"count": len(streams), "streams": streams}
    finally:
        conn.close()


@app.get("/api/streams/saved")
def get_saved_streams(
    current_user: dict = Depends(get_current_user)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT ls.*, u.name AS seller_name, ss.created_at AS saved_at
            FROM saved_streams ss
            JOIN live_streams ls ON ss.stream_id = ls.id
            JOIN users u ON ls.seller_id = u.id
            WHERE ss.user_id = %s
            ORDER BY ss.created_at DESC
            """,
            (current_user["id"],)
        )
        rows = cursor.fetchall()
        streams = [enrich_stream_row(cursor, dict(r)) for r in rows]
        conn.commit()
        return {"count": len(streams), "streams": to_json_safe(streams)}
    finally:
        conn.close()


@app.post("/api/streams/{stream_id}/save")
def toggle_saved_stream(
    stream_id: int,
    current_user: dict = Depends(get_current_user)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute("SELECT id FROM live_streams WHERE id = %s", (stream_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Stream not found")

        cursor.execute(
            "SELECT 1 FROM saved_streams WHERE user_id = %s AND stream_id = %s",
            (current_user["id"], stream_id)
        )
        exists = cursor.fetchone() is not None
        if exists:
            cursor.execute(
                "DELETE FROM saved_streams WHERE user_id = %s AND stream_id = %s",
                (current_user["id"], stream_id)
            )
            saved = False
        else:
            cursor.execute(
                "INSERT INTO saved_streams (user_id, stream_id) VALUES (%s, %s)",
                (current_user["id"], stream_id)
            )
            saved = True
        conn.commit()
        return {"saved": saved, "stream_id": stream_id}
    finally:
        conn.close()


@app.post("/api/streams")
async def create_live_stream(
    stream: StreamCreate,
    current_seller: dict = Depends(get_current_seller)
):

    if not stream.title.strip():
        raise HTTPException(status_code=400, detail="Stream title cannot be empty")

    allowed_modes = {"camera", "screen", "showcase"}
    mode = stream.stream_mode.lower() if stream.stream_mode else "showcase"
    if mode not in allowed_modes:
        mode = "showcase"

    conn = get_connection()
    cursor = conn.cursor()

    try:
        if stream.featured_product_id is not None:
            cursor.execute(
                "SELECT id FROM products WHERE id = %s AND seller_id = %s",
                (stream.featured_product_id, current_seller["id"])
            )
            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=404,
                    detail="Featured product not found or does not belong to you"
                )

        if stream.auction_id is not None:
            cursor.execute(
                "SELECT id FROM auctions WHERE id = %s AND seller_id = %s",
                (stream.auction_id, current_seller["id"])
            )
            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=404,
                    detail="Auction not found or does not belong to you"
                )

        status = "Live" if stream.go_live_now else "Scheduled"
        started_at = datetime.now(timezone.utc) if stream.go_live_now else None

        cursor.execute(
            """
            INSERT INTO live_streams (
                seller_id, title, description, category, thumbnail,
                featured_product_id, auction_id, status, stream_mode, started_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                current_seller["id"],
                stream.title.strip(),
                stream.description.strip(),
                stream.category.strip() or "General",
                stream.thumbnail.strip() or "🎥",
                stream.featured_product_id,
                stream.auction_id,
                status,
                mode,
                started_at,
            )
        )
        created = dict(cursor.fetchone())
        created["seller_name"] = current_seller["name"]

        cursor.execute(
            """
            INSERT INTO stream_messages
            (stream_id, user_id, sender_name, sender_role, message, message_type)
            VALUES (%s, %s, %s, 'seller', %s, 'system')
            """,
            (
                created["id"],
                current_seller["id"],
                current_seller["name"],
                f"Stream '{created['title']}' created ({status})!",
            )
        )

        enriched = enrich_stream_row(cursor, created)
        conn.commit()
        return {"message": "Live stream created", "stream": enriched}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.get("/api/streams/{stream_id}")
def get_stream_details(stream_id: int):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT ls.*, u.name AS seller_name
            FROM live_streams ls
            JOIN users u ON ls.seller_id = u.id
            WHERE ls.id = %s
            """,
            (stream_id,)
        )
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Live stream not found")

        stream = enrich_stream_row(cursor, dict(row))

        cursor.execute(
            """
            SELECT id, stream_id, user_id, sender_name, sender_role,
                   message, message_type, is_pinned, created_at
            FROM stream_messages
            WHERE stream_id = %s
            ORDER BY id DESC
            LIMIT 60
            """,
            (stream_id,)
        )
        messages = [dict(m) for m in cursor.fetchall()]
        messages.reverse()
        stream["messages"] = messages

        conn.commit()
        return stream
    finally:
        conn.close()


@app.post("/api/streams/{stream_id}/start")
async def start_live_stream(
    stream_id: int,
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM live_streams WHERE id = %s AND seller_id = %s FOR UPDATE",
            (stream_id, current_seller["id"])
        )
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Stream not found")

        cursor.execute(
            """
            UPDATE live_streams
            SET status = 'Live',
                started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
                ended_at = NULL
            WHERE id = %s
            RETURNING *
            """,
            (stream_id,)
        )
        updated = dict(cursor.fetchone())
        updated["seller_name"] = current_seller["name"]
        enriched = enrich_stream_row(cursor, updated)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    await realtime_manager.broadcast(
        f"stream:{stream_id}",
        {"type": "stream_status_changed", "status": "Live", "stream": enriched},
    )
    return {"message": "Stream is now Live!", "stream": enriched}


@app.post("/api/streams/{stream_id}/end")
async def end_live_stream(
    stream_id: int,
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM live_streams WHERE id = %s AND seller_id = %s FOR UPDATE",
            (stream_id, current_seller["id"])
        )
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Stream not found")

        cursor.execute(
            """
            UPDATE live_streams
            SET status = 'Ended',
                viewer_count = 0,
                ended_at = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING *
            """,
            (stream_id,)
        )
        updated = dict(cursor.fetchone())
        updated["seller_name"] = current_seller["name"]
        enriched = enrich_stream_row(cursor, updated)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    realtime_manager.set_stream_host(stream_id, None)
    await realtime_manager.broadcast(
        f"stream:{stream_id}",
        {
            "type": "stream_status_changed",
            "status": "Ended",
            "broadcaster_online": False,
            "stream": enriched,
        },
    )
    return {"message": "Stream ended", "stream": enriched}


@app.post("/api/streams/{stream_id}/feature-product")
async def update_stream_featured_product(
    stream_id: int,
    payload: StreamFeatureProduct,
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM live_streams WHERE id = %s AND seller_id = %s FOR UPDATE",
            (stream_id, current_seller["id"])
        )
        stream = cursor.fetchone()
        if stream is None:
            raise HTTPException(status_code=404, detail="Stream not found")

        if payload.product_id is not None:
            cursor.execute(
                "SELECT id FROM products WHERE id = %s AND seller_id = %s",
                (payload.product_id, current_seller["id"])
            )
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Product not found or does not belong to you")

        if payload.auction_id is not None:
            cursor.execute(
                "SELECT id FROM auctions WHERE id = %s AND seller_id = %s",
                (payload.auction_id, current_seller["id"])
            )
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Auction not found or does not belong to you")

        new_product_id = payload.product_id if payload.product_id is not None else stream["featured_product_id"]
        new_auction_id = payload.auction_id if payload.auction_id is not None else stream["auction_id"]

        cursor.execute(
            """
            UPDATE live_streams
            SET featured_product_id = %s,
                auction_id = %s
            WHERE id = %s
            RETURNING *
            """,
            (new_product_id, new_auction_id, stream_id)
        )
        updated = dict(cursor.fetchone())
        updated["seller_name"] = current_seller["name"]
        enriched = enrich_stream_row(cursor, updated)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    await realtime_manager.broadcast(
        f"stream:{stream_id}",
        {
            "type": "featured_product_updated",
            "featured_product": enriched.get("featured_product"),
            "auction": enriched.get("auction"),
        },
    )
    return {"message": "Featured item updated", "stream": enriched}


@app.post("/api/streams/{stream_id}/messages")
async def post_stream_message(
    stream_id: int,
    body: StreamMessageCreate,
    current_user: dict = Depends(get_current_user)
):

    text = body.message.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    if len(text) > 500:
        raise HTTPException(status_code=400, detail="Message too long (max 500 chars)")

    msg_type = body.message_type if body.message_type in ("chat", "question") else "chat"

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute("SELECT id FROM live_streams WHERE id = %s", (stream_id,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Stream not found")

        cursor.execute(
            """
            INSERT INTO stream_messages
            (stream_id, user_id, sender_name, sender_role, message, message_type)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id, stream_id, user_id, sender_name, sender_role,
                      message, message_type, is_pinned, created_at
            """,
            (
                stream_id,
                current_user["id"],
                current_user["name"],
                current_user["role"],
                text,
                msg_type,
            )
        )
        saved = dict(cursor.fetchone())
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    await realtime_manager.broadcast(
        f"stream:{stream_id}",
        {"type": "chat_message", "data": saved},
    )
    return {"message": "Message sent", "chat_message": to_json_safe(saved)}


@app.post("/api/streams/{stream_id}/pin")
async def pin_stream_message(
    stream_id: int,
    payload: StreamPinUpdate,
    current_seller: dict = Depends(get_current_seller)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT id FROM live_streams WHERE id = %s AND seller_id = %s",
            (stream_id, current_seller["id"])
        )
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Stream not found")

        pinned_text = payload.pinned_message.strip()

        cursor.execute(
            "UPDATE stream_messages SET is_pinned = FALSE WHERE stream_id = %s",
            (stream_id,)
        )

        if payload.message_id is not None:
            cursor.execute(
                """
                UPDATE stream_messages
                SET is_pinned = TRUE
                WHERE id = %s AND stream_id = %s
                RETURNING sender_name, message
                """,
                (payload.message_id, stream_id)
            )
            msg_row = cursor.fetchone()
            if msg_row and not pinned_text:
                pinned_text = f"{msg_row['sender_name']}: {msg_row['message']}"

        cursor.execute(
            "UPDATE live_streams SET pinned_message = %s WHERE id = %s",
            (pinned_text, stream_id)
        )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    await realtime_manager.broadcast(
        f"stream:{stream_id}",
        {"type": "pinned_updated", "pinned_message": pinned_text},
    )
    return {"message": "Pinned message updated", "pinned_message": pinned_text}


# =================================
# WEBSOCKET ENDPOINTS (REAL-TIME)
# =================================

ALLOWED_REACTIONS = {"❤️", "🔥", "👏", "⚡", "🎉", "😍"}


def update_stream_viewer_stats(stream_id: int, active_count: int) -> None:
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            UPDATE live_streams
            SET viewer_count = %s,
                peak_viewers = GREATEST(peak_viewers, %s)
            WHERE id = %s
            """,
            (active_count, active_count, stream_id),
        )
        conn.commit()
    except Exception:
        conn.rollback()
    finally:
        conn.close()


@app.websocket("/ws/auctions")
async def ws_auctions_lobby(websocket: WebSocket):
    client_id = await realtime_manager.connect("auctions_lobby", websocket)
    try:
        await realtime_manager.send_to_client(
            "auctions_lobby",
            client_id,
            {"type": "connected", "room": "auctions_lobby"},
        )
        while True:
            raw = await websocket.receive_text()
            if raw == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        realtime_manager.disconnect("auctions_lobby", client_id)


@app.websocket("/ws/auctions/{auction_id}")
async def ws_auction_room(websocket: WebSocket, auction_id: int):
    room = f"auction:{auction_id}"
    client_id = await realtime_manager.connect(room, websocket)
    try:
        await realtime_manager.send_to_client(
            room,
            client_id,
            {
                "type": "connected",
                "room": room,
                "auction_id": auction_id,
                "watcher_count": realtime_manager.get_room_count(room),
            },
        )
        while True:
            raw = await websocket.receive_text()
            if raw == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        realtime_manager.disconnect(room, client_id)


@app.websocket("/ws/orders")
async def ws_orders_updates(
    websocket: WebSocket,
    token: str = Query(default=""),
):
    user = await asyncio.to_thread(decode_user_from_token, token)
    if user is None:
        await websocket.close(code=4001)
        return

    room = f"orders_buyer:{user['id']}"
    client_id = await realtime_manager.connect(room, websocket, user=user)
    try:
        await realtime_manager.send_to_client(
            room,
            client_id,
            {"type": "connected", "room": room, "user_id": user["id"]},
        )
        while True:
            raw = await websocket.receive_text()
            if raw == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        realtime_manager.disconnect(room, client_id)


def _fetch_stream_meta_for_ws(stream_id: int, token: str):
    user = decode_user_from_token(token) if token else None
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            "SELECT id, seller_id, status, stream_mode FROM live_streams WHERE id = %s",
            (stream_id,)
        )
        stream = cursor.fetchone()
        return user, (dict(stream) if stream else None)
    finally:
        conn.close()


@app.websocket("/ws/streams/{stream_id}")
async def ws_live_stream(
    websocket: WebSocket,
    stream_id: int,
    token: str = Query(default=""),
):
    user, stream = await asyncio.to_thread(_fetch_stream_meta_for_ws, stream_id, token)

    if stream is None:
        await websocket.close(code=4004)
        return

    is_host = bool(user and user["role"] == "seller" and user["id"] == stream["seller_id"])
    room = f"stream:{stream_id}"
    client_id = await realtime_manager.connect(room, websocket, user=user, is_host=is_host)

    active_count = realtime_manager.get_stream_viewer_count(stream_id)
    await asyncio.to_thread(update_stream_viewer_stats, stream_id, active_count)
    host_info = realtime_manager.get_stream_host(stream_id)

    await realtime_manager.send_to_client(
        room,
        client_id,
        {
            "type": "connected",
            "client_id": client_id,
            "stream_id": stream_id,
            "is_host": is_host,
            "viewer_count": active_count,
            "broadcaster_online": host_info is not None,
            "stream_mode": host_info["stream_mode"] if host_info else stream["stream_mode"],
        },
    )

    await realtime_manager.broadcast(
        room,
        {"type": "viewer_count", "viewer_count": active_count},
        exclude_client_id=client_id,
    )

    try:
        while True:
            raw = await websocket.receive_text()
            if raw == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
                continue

            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue

            msg_type = msg.get("type")

            if msg_type == "broadcaster_ready" and is_host:
                mode = msg.get("stream_mode", "showcase")
                if mode not in ("camera", "screen", "showcase"):
                    mode = "showcase"
                realtime_manager.set_stream_host(stream_id, client_id, stream_mode=mode)

                conn = get_connection()
                cursor = conn.cursor()
                try:
                    cursor.execute(
                        """
                        UPDATE live_streams
                        SET status = 'Live',
                            stream_mode = %s,
                            started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
                            ended_at = NULL
                        WHERE id = %s
                        """,
                        (mode, stream_id),
                    )
                    conn.commit()
                finally:
                    conn.close()

                await realtime_manager.broadcast(
                    room,
                    {
                        "type": "broadcaster_status",
                        "broadcaster_online": True,
                        "stream_mode": mode,
                        "host_id": client_id,
                    },
                )

            elif msg_type == "broadcaster_stopped" and is_host:
                realtime_manager.set_stream_host(stream_id, None)
                await realtime_manager.broadcast(
                    room,
                    {"type": "broadcaster_status", "broadcaster_online": False},
                )

            elif msg_type == "rtc_join":
                host_info = realtime_manager.get_stream_host(stream_id)
                if host_info and host_info["host_client_id"] != client_id:
                    await realtime_manager.send_to_client(
                        room,
                        host_info["host_client_id"],
                        {"type": "rtc_viewer_joined", "viewer_id": client_id},
                    )

            elif msg_type in ("rtc_offer", "rtc_answer", "rtc_ice_candidate"):
                target_id = msg.get("target_id")
                if target_id:
                    forward = {
                        "type": msg_type,
                        "from_id": client_id,
                    }
                    if "sdp" in msg:
                        forward["sdp"] = msg["sdp"]
                    if "candidate" in msg:
                        forward["candidate"] = msg["candidate"]
                    await realtime_manager.send_to_client(room, target_id, forward)

            elif msg_type == "reaction":
                emoji = msg.get("emoji", "❤️")
                if emoji not in ALLOWED_REACTIONS:
                    emoji = "❤️"
                sender_name = user["name"] if user else "Viewer"
                await realtime_manager.broadcast(
                    room,
                    {
                        "type": "reaction",
                        "emoji": emoji,
                        "sender_name": sender_name,
                    },
                )

            elif msg_type == "chat":
                if not user:
                    await realtime_manager.send_to_client(
                        room,
                        client_id,
                        {"type": "error", "detail": "Please login to send chat messages"},
                    )
                    continue

                text = str(msg.get("message", "")).strip()
                if not text or len(text) > 500:
                    continue
                chat_kind = msg.get("message_type", "chat")
                if chat_kind not in ("chat", "question"):
                    chat_kind = "chat"

                conn = get_connection()
                cursor = conn.cursor()
                try:
                    cursor.execute(
                        """
                        INSERT INTO stream_messages
                        (stream_id, user_id, sender_name, sender_role, message, message_type)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        RETURNING id, stream_id, user_id, sender_name, sender_role,
                                  message, message_type, is_pinned, created_at
                        """,
                        (
                            stream_id,
                            user["id"],
                            user["name"],
                            user["role"],
                            text,
                            chat_kind,
                        ),
                    )
                    saved = dict(cursor.fetchone())
                    conn.commit()
                finally:
                    conn.close()

                await realtime_manager.broadcast(
                    room,
                    {"type": "chat_message", "data": saved},
                )

    except WebSocketDisconnect:
        host_info = realtime_manager.get_stream_host(stream_id)
        was_host = host_info and host_info["host_client_id"] == client_id
        realtime_manager.disconnect(room, client_id)
        if was_host:
            realtime_manager.set_stream_host(stream_id, None)
            await realtime_manager.broadcast(
                room,
                {"type": "broadcaster_status", "broadcaster_online": False},
            )
        remaining = realtime_manager.get_stream_viewer_count(stream_id)
        update_stream_viewer_stats(stream_id, remaining)
        await realtime_manager.broadcast(
            room,
            {"type": "viewer_count", "viewer_count": remaining},
        )


# =================================
# SELLER ONBOARDING APPLICATION
# =================================

@app.post("/api/seller/apply")
def apply_to_become_seller(
    payload: SellerApplicationCreate,
    current_user: dict = Depends(get_current_user)
):

    categories_clean = [c.strip() for c in payload.categories if c.strip()]
    if not categories_clean:
        raise HTTPException(status_code=400, detail="Select at least one category")

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT id, status
            FROM seller_applications
            WHERE user_id = %s
            ORDER BY id DESC
            LIMIT 1
            """,
            (current_user["id"],)
        )
        existing = cursor.fetchone()
        categories_str = ", ".join(categories_clean)

        if existing and existing["status"] == "Pending":
            cursor.execute(
                """
                UPDATE seller_applications
                SET categories = %s, updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING *
                """,
                (categories_str, existing["id"])
            )
        else:
            cursor.execute(
                """
                INSERT INTO seller_applications (user_id, categories, status)
                VALUES (%s, %s, 'Pending')
                RETURNING *
                """,
                (current_user["id"], categories_str)
            )

        application = dict(cursor.fetchone())

        # Mirror into unified approval_requests queue for Admin Approvals tab
        cursor.execute(
            """
            SELECT id
            FROM approval_requests
            WHERE user_id = %s AND requested_role = 'seller' AND status = 'Pending'
            ORDER BY id DESC
            LIMIT 1
            """,
            (current_user["id"],)
        )
        pending_req = cursor.fetchone()
        if pending_req:
            cursor.execute(
                """
                UPDATE approval_requests
                SET categories = %s, updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                """,
                (categories_str, pending_req["id"])
            )
        else:
            cursor.execute(
                """
                INSERT INTO approval_requests
                (user_id, requested_role, request_type, categories, notes, status)
                VALUES (%s, 'seller', 'role_upgrade', %s, 'Seller onboarding application', 'Pending')
                """,
                (current_user["id"], categories_str)
            )

        conn.commit()
        return {
            "message": "Seller application submitted for admin review",
            "application": to_json_safe(application),
        }
    finally:
        conn.close()


@app.post("/api/approvals/request")
def submit_role_approval_request(
    payload: RoleApprovalRequestCreate,
    current_user: dict = Depends(get_current_user)
):

    requested_role = payload.requested_role.strip().lower()
    if requested_role not in ["buyer", "seller", "admin"]:
        raise HTTPException(status_code=400, detail="Requested role must be buyer, seller, or admin")

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT id
            FROM approval_requests
            WHERE user_id = %s AND status = 'Pending'
            ORDER BY id DESC
            LIMIT 1
            """,
            (current_user["id"],)
        )
        existing_req = cursor.fetchone()
        notes = (payload.notes or f"Requesting {requested_role} approval").strip()

        if existing_req:
            cursor.execute(
                """
                UPDATE approval_requests
                SET requested_role = %s,
                    notes = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING *
                """,
                (requested_role, notes, existing_req["id"])
            )
        else:
            req_type = (
                "account_signup"
                if current_user.get("approval_status") != "Approved"
                else "role_upgrade"
            )
            cursor.execute(
                """
                INSERT INTO approval_requests
                (user_id, requested_role, request_type, notes, status)
                VALUES (%s, %s, %s, %s, 'Pending')
                RETURNING *
                """,
                (current_user["id"], requested_role, req_type, notes)
            )
        req_row = dict(cursor.fetchone())

        if current_user.get("approval_status") != "Approved":
            cursor.execute(
                """
                UPDATE users
                SET requested_role = %s,
                    approval_status = 'Pending',
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                """,
                (requested_role, current_user["id"])
            )

        conn.commit()
        return {
            "message": f"Approval request submitted for {requested_role} role (Admins only can approve)",
            "request": to_json_safe(req_row),
        }
    finally:
        conn.close()


@app.get("/api/seller/application-status")
def get_my_seller_application_status(
    current_user: dict = Depends(get_current_user)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            SELECT id, categories, status, created_at, updated_at
            FROM seller_applications
            WHERE user_id = %s
            ORDER BY id DESC
            LIMIT 1
            """,
            (current_user["id"],)
        )
        row = cursor.fetchone()
        return {"application": to_json_safe(dict(row)) if row else None}
    finally:
        conn.close()


# =================================
# ADMIN MONITORING & KPI DASHBOARD
# =================================

@app.get("/api/admin/dashboard")
def get_admin_dashboard(
    current_admin: dict = Depends(get_current_admin)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        update_finished_auctions(cursor)
        update_started_auctions(cursor)

        cursor.execute(
            """
            SELECT
                COALESCE(SUM(total_amount), 0) AS total_gmv,
                COUNT(*) AS orders_count
            FROM orders
            WHERE status != 'Cancelled'
            """
        )
        order_stats = dict(cursor.fetchone())

        cursor.execute(
            """
            SELECT
                COUNT(*) FILTER (WHERE status = 'Live') AS active_streams_count,
                COALESCE(SUM(viewer_count) FILTER (WHERE status = 'Live'), 0) AS live_viewers_count,
                COUNT(*) FILTER (WHERE status = 'Scheduled') AS scheduled_streams_count,
                COUNT(*) AS total_streams_count
            FROM live_streams
            """
        )
        stream_stats = dict(cursor.fetchone())

        cursor.execute(
            """
            SELECT
                COUNT(*) FILTER (WHERE status = 'Active') AS active_auctions_count,
                COUNT(*) FILTER (WHERE status = 'Ended') AS ended_auctions_count,
                COUNT(*) AS total_auctions_count
            FROM auctions
            """
        )
        auction_stats = dict(cursor.fetchone())

        cursor.execute("SELECT COUNT(*) AS total_bids_count FROM bids")
        bid_stats = dict(cursor.fetchone())

        cursor.execute(
            """
            SELECT
                COUNT(*) FILTER (WHERE role = 'buyer' AND approval_status = 'Approved') AS total_buyers,
                COUNT(*) FILTER (WHERE role = 'seller' AND approval_status = 'Approved') AS total_sellers,
                COUNT(*) FILTER (WHERE role = 'admin' AND approval_status = 'Approved') AS total_admins,
                COUNT(*) FILTER (WHERE approval_status = 'Pending') AS pending_users_count,
                COUNT(*) AS total_users
            FROM users
            """
        )
        user_stats = dict(cursor.fetchone())

        cursor.execute("SELECT COUNT(*) AS total_products_count FROM products")
        product_stats = dict(cursor.fetchone())

        cursor.execute(
            """
            SELECT
                p.category,
                COALESCE(SUM(oi.price * oi.quantity), 0) AS revenue,
                COUNT(DISTINCT oi.order_id) AS orders_count
            FROM order_items oi
            JOIN products p ON oi.product_id = p.id
            JOIN orders o ON oi.order_id = o.id
            WHERE o.status != 'Cancelled'
            GROUP BY p.category
            ORDER BY revenue DESC
            LIMIT 8
            """
        )
        revenue_by_category = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                TO_CHAR(DATE_TRUNC('day', created_at), 'Mon DD') AS day,
                DATE_TRUNC('day', created_at) AS day_sort,
                COALESCE(SUM(total_amount), 0) AS gmv,
                COUNT(*) AS orders_count
            FROM orders
            WHERE status != 'Cancelled'
              AND created_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
            GROUP BY DATE_TRUNC('day', created_at)
            ORDER BY day_sort ASC
            """
        )
        daily_gmv = [
            {"day": r["day"], "gmv": r["gmv"], "orders_count": r["orders_count"]}
            for r in cursor.fetchall()
        ]

        cursor.execute(
            """
            SELECT status, COUNT(*) AS count
            FROM auctions
            GROUP BY status
            ORDER BY count DESC
            """
        )
        auction_status_breakdown = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                payment_method,
                COUNT(*) AS count,
                COALESCE(SUM(gross_amount), 0) AS volume
            FROM transactions
            WHERE txn_type != 'seller_withdrawal'
            GROUP BY payment_method
            ORDER BY volume DESC
            """
        )
        payment_method_breakdown = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                status,
                COUNT(*) AS count,
                COALESCE(SUM(total_amount), 0) AS total
            FROM orders
            GROUP BY status
            ORDER BY count DESC
            """
        )
        order_status_breakdown = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                u.id,
                u.name,
                COUNT(DISTINCT t.order_id) AS orders_count,
                COALESCE(SUM(t.gross_amount), 0) AS revenue
            FROM transactions t
            JOIN users u ON t.seller_id = u.id
            WHERE t.txn_type != 'seller_withdrawal'
            GROUP BY u.id, u.name
            ORDER BY revenue DESC
            LIMIT 5
            """
        )
        top_sellers = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                COUNT(*) FILTER (WHERE status = 'Pending') AS pending_approvals_count,
                COUNT(*) FILTER (WHERE status = 'Pending' AND requested_role = 'buyer') AS pending_buyers_count,
                COUNT(*) FILTER (WHERE status = 'Pending' AND requested_role = 'seller') AS pending_sellers_count,
                COUNT(*) FILTER (WHERE status = 'Pending' AND requested_role = 'admin') AS pending_admins_count
            FROM approval_requests
            """
        )
        approval_counts = dict(cursor.fetchone())

        cursor.execute(
            """
            SELECT
                ar.id,
                ar.user_id,
                ar.requested_role,
                ar.request_type,
                ar.categories,
                ar.notes,
                ar.status,
                ar.created_at,
                u.name AS applicant_name,
                u.email AS applicant_email,
                u.role AS current_role,
                u.approval_status AS user_approval_status,
                rev.name AS reviewed_by_name
            FROM approval_requests ar
            JOIN users u ON ar.user_id = u.id
            LEFT JOIN users rev ON ar.reviewed_by = rev.id
            ORDER BY
                CASE ar.status WHEN 'Pending' THEN 0 ELSE 1 END,
                ar.id DESC
            LIMIT 50
            """
        )
        approval_requests = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                id,
                name,
                email,
                role,
                approval_status,
                requested_role,
                created_at
            FROM users
            ORDER BY
                CASE approval_status
                    WHEN 'Pending' THEN 0
                    WHEN 'Rejected' THEN 1
                    ELSE 2
                END,
                id DESC
            LIMIT 50
            """
        )
        users_directory = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                ls.id,
                ls.title,
                ls.category,
                ls.status,
                ls.viewer_count,
                ls.peak_viewers,
                ls.stream_mode,
                ls.started_at,
                u.name AS seller_name
            FROM live_streams ls
            JOIN users u ON ls.seller_id = u.id
            WHERE ls.status IN ('Live', 'Scheduled')
            ORDER BY
                CASE ls.status WHEN 'Live' THEN 0 ELSE 1 END,
                ls.viewer_count DESC,
                ls.id DESC
            LIMIT 20
            """
        )
        live_streams = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT id, customer_name, total_amount, status, created_at
            FROM orders
            ORDER BY id DESC
            LIMIT 10
            """
        )
        recent_orders = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                sa.id,
                sa.user_id,
                sa.categories,
                sa.status,
                sa.created_at,
                u.name AS applicant_name,
                u.email AS applicant_email
            FROM seller_applications sa
            JOIN users u ON sa.user_id = u.id
            ORDER BY
                CASE sa.status WHEN 'Pending' THEN 0 ELSE 1 END,
                sa.id DESC
            LIMIT 20
            """
        )
        seller_applications = [dict(r) for r in cursor.fetchall()]

        cursor.execute(
            """
            SELECT
                COALESCE(SUM(gross_amount) FILTER (WHERE txn_type != 'seller_withdrawal' AND payment_status = 'Paid'), 0) AS paid_gmv,
                COALESCE(SUM(gross_amount) FILTER (WHERE txn_type != 'seller_withdrawal' AND payment_status = 'Pending'), 0) AS pending_cod_gmv,
                COALESCE(SUM(platform_fee) FILTER (WHERE txn_type != 'seller_withdrawal'), 0) AS platform_commission_collected,
                COUNT(*) AS transactions_count
            FROM transactions
            """
        )
        txn_stats = dict(cursor.fetchone())

        cursor.execute(
            """
            SELECT
                t.id,
                t.txn_ref,
                t.order_id,
                t.txn_type,
                t.payment_method,
                t.payment_status,
                t.gross_amount,
                t.platform_fee,
                t.seller_net_amount,
                t.created_at,
                b.name AS buyer_name,
                s.name AS seller_name
            FROM transactions t
            LEFT JOIN users b ON t.buyer_id = b.id
            LEFT JOIN users s ON t.seller_id = s.id
            ORDER BY t.id DESC
            LIMIT 15
            """
        )
        recent_transactions = [dict(r) for r in cursor.fetchall()]

        total_gmv = float(order_stats["total_gmv"] or 0)
        orders_cnt = int(order_stats["orders_count"] or 0)
        kpis = {
            "total_gmv": total_gmv,
            "avg_order_value": round(total_gmv / orders_cnt, 2) if orders_cnt > 0 else 0.0,
            "platform_commission_estimate": round(total_gmv * 0.05, 2),
            "paid_gmv": float(txn_stats["paid_gmv"] or 0),
            "pending_cod_gmv": float(txn_stats["pending_cod_gmv"] or 0),
            "platform_commission_collected": float(txn_stats["platform_commission_collected"] or 0),
            "transactions_count": int(txn_stats["transactions_count"] or 0),
            "orders_count": orders_cnt,
            "total_products_count": int(product_stats["total_products_count"] or 0),
            "active_streams_count": int(stream_stats["active_streams_count"] or 0),
            "live_viewers_count": int(stream_stats["live_viewers_count"] or 0),
            "scheduled_streams_count": int(stream_stats["scheduled_streams_count"] or 0),
            "active_auctions_count": int(auction_stats["active_auctions_count"] or 0),
            "ended_auctions_count": int(auction_stats["ended_auctions_count"] or 0),
            "total_auctions_count": int(auction_stats["total_auctions_count"] or 0),
            "total_bids_count": int(bid_stats["total_bids_count"] or 0),
            "total_buyers": int(user_stats["total_buyers"] or 0),
            "total_sellers": int(user_stats["total_sellers"] or 0),
            "total_admins": int(user_stats["total_admins"] or 0),
            "pending_users_count": int(user_stats["pending_users_count"] or 0),
            "pending_approvals_count": int(approval_counts["pending_approvals_count"] or 0),
            "pending_buyers_count": int(approval_counts["pending_buyers_count"] or 0),
            "pending_sellers_count": int(approval_counts["pending_sellers_count"] or 0),
            "pending_admins_count": int(approval_counts["pending_admins_count"] or 0),
            "total_users": int(user_stats["total_users"] or 0),
        }

        conn.commit()
        return to_json_safe(
            {
                "kpis": kpis,
                "charts": {
                    "revenue_by_category": revenue_by_category,
                    "daily_gmv": daily_gmv,
                    "auction_status_breakdown": auction_status_breakdown,
                    "payment_method_breakdown": payment_method_breakdown,
                    "order_status_breakdown": order_status_breakdown,
                    "top_sellers": top_sellers,
                    "user_breakdown": [
                        {"role": "Buyers", "count": kpis["total_buyers"]},
                        {"role": "Sellers", "count": kpis["total_sellers"]},
                        {"role": "Admins", "count": kpis["total_admins"]},
                        {"role": "Pending", "count": kpis["pending_users_count"]},
                    ],
                },
                "live_streams": live_streams,
                "recent_orders": recent_orders,
                "recent_transactions": recent_transactions,
                "seller_applications": seller_applications,
                "approval_requests": approval_requests,
                "users_directory": users_directory,
            }
        )
    finally:
        conn.close()


@app.post("/api/admin/seller-applications/{application_id}/approve")
def approve_seller_application(
    application_id: int,
    current_admin: dict = Depends(get_current_admin)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM seller_applications WHERE id = %s FOR UPDATE",
            (application_id,)
        )
        app_row = cursor.fetchone()
        if app_row is None:
            raise HTTPException(status_code=404, detail="Seller application not found")

        cursor.execute(
            """
            UPDATE seller_applications
            SET status = 'Approved',
                reviewed_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING *
            """,
            (current_admin["id"], application_id)
        )
        updated_app = dict(cursor.fetchone())

        cursor.execute(
            """
            UPDATE users
            SET role = 'seller',
                approval_status = 'Approved',
                requested_role = 'seller',
                approved_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            """,
            (current_admin["id"], app_row["user_id"])
        )
        cursor.execute(
            """
            UPDATE approval_requests
            SET status = 'Approved',
                reviewed_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = %s AND requested_role = 'seller' AND status = 'Pending'
            """,
            (current_admin["id"], app_row["user_id"])
        )
        conn.commit()
        return {
            "message": "Seller application approved",
            "application": to_json_safe(updated_app),
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.post("/api/admin/seller-applications/{application_id}/reject")
def reject_seller_application(
    application_id: int,
    current_admin: dict = Depends(get_current_admin)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            UPDATE seller_applications
            SET status = 'Rejected',
                reviewed_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING *
            """,
            (current_admin["id"], application_id)
        )
        updated_app = cursor.fetchone()
        if updated_app is None:
            raise HTTPException(status_code=404, detail="Seller application not found")
        cursor.execute(
            """
            UPDATE approval_requests
            SET status = 'Rejected',
                reviewed_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = %s AND requested_role = 'seller' AND status = 'Pending'
            """,
            (current_admin["id"], updated_app["user_id"])
        )
        conn.commit()
        return {
            "message": "Seller application rejected",
            "application": to_json_safe(dict(updated_app)),
        }
    finally:
        conn.close()


@app.post("/api/admin/approvals/{request_id}/approve")
def approve_role_request(
    request_id: int,
    current_admin: dict = Depends(get_current_admin)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM approval_requests WHERE id = %s FOR UPDATE",
            (request_id,)
        )
        req_row = cursor.fetchone()
        if req_row is None:
            raise HTTPException(status_code=404, detail="Approval request not found")

        cursor.execute(
            """
            UPDATE approval_requests
            SET status = 'Approved',
                reviewed_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING *
            """,
            (current_admin["id"], request_id)
        )
        updated_req = dict(cursor.fetchone())

        cursor.execute(
            """
            UPDATE users
            SET role = %s,
                approval_status = 'Approved',
                requested_role = %s,
                approved_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            """,
            (
                req_row["requested_role"],
                req_row["requested_role"],
                current_admin["id"],
                req_row["user_id"],
            )
        )

        if req_row["requested_role"] == "seller":
            cursor.execute(
                """
                UPDATE seller_applications
                SET status = 'Approved',
                    reviewed_by = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE user_id = %s AND status = 'Pending'
                """,
                (current_admin["id"], req_row["user_id"])
            )

        conn.commit()
        return {
            "message": f"{req_row['requested_role'].capitalize()} request approved by Admin",
            "request": to_json_safe(updated_req),
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.post("/api/admin/approvals/{request_id}/reject")
def reject_role_request(
    request_id: int,
    current_admin: dict = Depends(get_current_admin)
):

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM approval_requests WHERE id = %s FOR UPDATE",
            (request_id,)
        )
        req_row = cursor.fetchone()
        if req_row is None:
            raise HTTPException(status_code=404, detail="Approval request not found")

        cursor.execute(
            """
            UPDATE approval_requests
            SET status = 'Rejected',
                reviewed_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING *
            """,
            (current_admin["id"], request_id)
        )
        updated_req = dict(cursor.fetchone())

        cursor.execute(
            "SELECT approval_status FROM users WHERE id = %s",
            (req_row["user_id"],)
        )
        target_user = cursor.fetchone()
        if target_user and (
            req_row["request_type"] == "account_signup"
            or target_user["approval_status"] == "Pending"
        ):
            cursor.execute(
                """
                UPDATE users
                SET approval_status = 'Rejected',
                    approved_by = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                """,
                (current_admin["id"], req_row["user_id"])
            )

        if req_row["requested_role"] == "seller":
            cursor.execute(
                """
                UPDATE seller_applications
                SET status = 'Rejected',
                    reviewed_by = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE user_id = %s AND status = 'Pending'
                """,
                (current_admin["id"], req_row["user_id"])
            )

        conn.commit()
        return {
            "message": f"{req_row['requested_role'].capitalize()} request rejected",
            "request": to_json_safe(updated_req),
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.post("/api/admin/users/{user_id}/manage")
def admin_manage_user(
    user_id: int,
    payload: AdminUserManageRequest,
    current_admin: dict = Depends(get_current_admin)
):

    role_clean = payload.role.strip().lower()
    status_clean = payload.approval_status.strip().capitalize()
    if role_clean not in ["buyer", "seller", "admin"]:
        raise HTTPException(status_code=400, detail="Role must be buyer, seller, or admin")
    if status_clean not in ["Approved", "Pending", "Rejected"]:
        raise HTTPException(status_code=400, detail="Status must be Approved, Pending, or Rejected")
    if user_id == current_admin["id"] and (role_clean != "admin" or status_clean != "Approved"):
        raise HTTPException(status_code=400, detail="Admins cannot demote or suspend themselves")

    conn = get_connection()
    cursor = conn.cursor()

    try:
        cursor.execute(
            """
            UPDATE users
            SET role = %s,
                approval_status = %s,
                requested_role = %s,
                approved_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            RETURNING id, name, email, role, approval_status, requested_role
            """,
            (role_clean, status_clean, role_clean, current_admin["id"], user_id)
        )
        updated_user = cursor.fetchone()
        if updated_user is None:
            raise HTTPException(status_code=404, detail="User not found")

        cursor.execute(
            """
            UPDATE approval_requests
            SET status = %s,
                reviewed_by = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = %s AND status = 'Pending'
            """,
            (status_clean, current_admin["id"], user_id)
        )

        conn.commit()
        return {
            "message": f"User updated to {role_clean.upper()} ({status_clean})",
            "user": to_json_safe(dict(updated_user)),
        }
    finally:
        conn.close()


# =================================
# TRANSACTIONS & SELLER PAYOUTS
# =================================

def _compute_seller_balance(cursor, seller_id: int) -> dict:
    cursor.execute(
        """
        SELECT
            COALESCE(SUM(seller_net_amount) FILTER (
                WHERE txn_type IN ('order_payment', 'auction_payment') AND payment_status = 'Paid'
            ), 0) AS total_earned,
            COALESCE(SUM(seller_net_amount) FILTER (
                WHERE txn_type IN ('order_payment', 'auction_payment') AND payment_status = 'Pending'
            ), 0) AS pending_cod,
            COALESCE(SUM(platform_fee) FILTER (
                WHERE txn_type IN ('order_payment', 'auction_payment')
            ), 0) AS total_fees,
            COALESCE(SUM(gross_amount) FILTER (
                WHERE txn_type = 'seller_withdrawal' AND payment_status IN ('Completed', 'Paid')
            ), 0) AS total_withdrawn
        FROM transactions
        WHERE seller_id = %s
        """,
        (seller_id,),
    )
    row = dict(cursor.fetchone())
    total_earned = float(row["total_earned"] or 0)
    total_withdrawn = float(row["total_withdrawn"] or 0)
    return {
        "total_earned": round(total_earned, 2),
        "pending_cod_balance": round(float(row["pending_cod"] or 0), 2),
        "total_fees_paid": round(float(row["total_fees"] or 0), 2),
        "total_withdrawn": round(total_withdrawn, 2),
        "available_balance": round(max(0.0, total_earned - total_withdrawn), 2),
    }


@app.get("/api/transactions/my")
def get_my_transactions(current_user: dict = Depends(get_current_user)):
    conn = get_connection()
    cursor = conn.cursor()

    try:
        role = current_user["role"]
        if role == "seller":
            summary = _compute_seller_balance(cursor, current_user["id"])
            cursor.execute(
                """
                SELECT t.*, b.name AS buyer_name
                FROM transactions t
                LEFT JOIN users b ON t.buyer_id = b.id
                WHERE t.seller_id = %s
                ORDER BY t.id DESC
                LIMIT 50
                """,
                (current_user["id"],),
            )
            txns = [dict(r) for r in cursor.fetchall()]
            return to_json_safe({"summary": summary, "transactions": txns})

        if role == "buyer":
            cursor.execute(
                """
                SELECT
                    COALESCE(SUM(gross_amount) FILTER (WHERE payment_status = 'Paid'), 0) AS total_paid,
                    COALESCE(SUM(gross_amount) FILTER (WHERE payment_status = 'Pending'), 0) AS total_cod_pending
                FROM transactions
                WHERE buyer_id = %s AND txn_type != 'seller_withdrawal'
                """,
                (current_user["id"],),
            )
            s = dict(cursor.fetchone())
            cursor.execute(
                """
                SELECT t.*, sel.name AS seller_name
                FROM transactions t
                LEFT JOIN users sel ON t.seller_id = sel.id
                WHERE t.buyer_id = %s
                ORDER BY t.id DESC
                LIMIT 50
                """,
                (current_user["id"],),
            )
            txns = [dict(r) for r in cursor.fetchall()]
            return to_json_safe({
                "summary": {
                    "total_paid": round(float(s["total_paid"] or 0), 2),
                    "total_cod_pending": round(float(s["total_cod_pending"] or 0), 2),
                },
                "transactions": txns,
            })

        # admin
        cursor.execute(
            """
            SELECT t.*, b.name AS buyer_name, sel.name AS seller_name
            FROM transactions t
            LEFT JOIN users b ON t.buyer_id = b.id
            LEFT JOIN users sel ON t.seller_id = sel.id
            ORDER BY t.id DESC
            LIMIT 50
            """
        )
        txns = [dict(r) for r in cursor.fetchall()]
        return to_json_safe({"summary": {}, "transactions": txns})
    finally:
        conn.close()


@app.post("/api/seller/withdraw")
def withdraw_seller_earnings(
    payload: SellerWithdrawRequest,
    current_seller: dict = Depends(get_current_seller),
):
    conn = get_connection()
    cursor = conn.cursor()

    try:
        # Lock seller row to serialize concurrent withdrawals
        cursor.execute(
            "SELECT id FROM users WHERE id = %s FOR UPDATE",
            (current_seller["id"],),
        )
        summary = _compute_seller_balance(cursor, current_seller["id"])
        available = summary["available_balance"]
        req_amount = round(float(payload.amount), 2)

        if req_amount > available:
            raise HTTPException(
                status_code=400,
                detail=f"Requested withdrawal (${req_amount:.2f}) exceeds available balance (${available:.2f})",
            )

        txn_ref = f"TXN-WD-{uuid.uuid4().hex[:6].upper()}"
        note_text = f"Payout via {payload.method.strip() or 'UPI / Bank'}"
        if payload.destination.strip():
            note_text += f" ({payload.destination.strip()[:60]})"

        cursor.execute(
            """
            INSERT INTO transactions
            (txn_ref, buyer_id, seller_id, txn_type, payment_method, payment_status,
             gross_amount, platform_fee, seller_net_amount, notes)
            VALUES (%s, NULL, %s, 'seller_withdrawal', %s, 'Completed', %s, 0, %s, %s)
            RETURNING *
            """,
            (
                txn_ref,
                current_seller["id"],
                (payload.method or "UPI / Bank").strip()[:40],
                req_amount,
                req_amount,
                note_text,
            ),
        )
        created = dict(cursor.fetchone())
        updated_summary = _compute_seller_balance(cursor, current_seller["id"])
        conn.commit()
        return to_json_safe({
            "message": f"Withdrawal {txn_ref} completed!",
            "transaction": created,
            "summary": updated_summary,
        })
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
# SERVE FRONTEND (MOBILE-VIEW APP AT /)
# =================================

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
MOBILE_WEB_DIR = BASE_DIR / "mobile_web"

if (MOBILE_WEB_DIR / "_expo").exists():
    app.mount(
        "/_expo",
        StaticFiles(directory=str(MOBILE_WEB_DIR / "_expo")),
        name="mobile_expo",
    )

if (MOBILE_WEB_DIR / "assets").exists():
    app.mount(
        "/assets",
        StaticFiles(directory=str(MOBILE_WEB_DIR / "assets")),
        name="mobile_assets",
    )

if (MOBILE_WEB_DIR / "index.html").exists():
    @app.get("/", include_in_schema=False)
    def serve_mobile_web_home():
        return FileResponse(str(MOBILE_WEB_DIR / "index.html"))

app.mount(
    "/",
    StaticFiles(directory=str(FRONTEND_DIR), html=True),
    name="frontend"
)