import json
import unittest
import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from backend.database import get_connection
from backend.main import app


class WhatsNowPlatformTestCase(unittest.TestCase):
    """End-to-end tests for live streaming, real-time auctions, viewer chat, and shipping updates."""

    @classmethod
    def setUpClass(cls):
        cls._client_cm = TestClient(app)
        cls.client = cls._client_cm.__enter__()
        cls.suffix = uuid.uuid4().hex[:8]
        cls.created_user_ids = []
        cls.created_product_ids = []
        cls.created_auction_ids = []
        cls.created_stream_ids = []
        cls.created_order_ids = []

        # Create an approved bootstrap admin for test setup & clean it up in tearDownClass
        from backend.main import password_hash
        admin_email = f"superadmin_{cls.suffix}@example.com"
        admin_pw = "TestPassword123!"
        conn = get_connection()
        cur = conn.cursor()
        try:
            cur.execute(
                """
                INSERT INTO users (name, email, password_hash, role, approval_status, requested_role)
                VALUES (%s, %s, %s, 'admin', 'Approved', 'admin')
                RETURNING id
                """,
                ("Test Super Admin", admin_email, password_hash.hash(admin_pw)),
            )
            cls.super_admin_id = cur.fetchone()["id"]
            cls.created_user_ids.append(cls.super_admin_id)
            conn.commit()
        finally:
            conn.close()

        login = cls.client.post(
            "/api/auth/login",
            json={"email": admin_email, "password": admin_pw},
        )
        assert login.status_code == 200, login.text
        cls.super_admin_token = login.json()["access_token"]

    @classmethod
    def tearDownClass(cls):
        cls._client_cm.__exit__(None, None, None)
        conn = get_connection()
        cur = conn.cursor()
        try:
            if cls.created_order_ids:
                cur.execute(
                    "DELETE FROM order_tracking_events WHERE order_id = ANY(%s)",
                    (cls.created_order_ids,),
                )
                cur.execute(
                    "DELETE FROM order_items WHERE order_id = ANY(%s)",
                    (cls.created_order_ids,),
                )
                cur.execute(
                    "DELETE FROM orders WHERE id = ANY(%s)",
                    (cls.created_order_ids,),
                )
            if cls.created_stream_ids:
                cur.execute(
                    "DELETE FROM stream_messages WHERE stream_id = ANY(%s)",
                    (cls.created_stream_ids,),
                )
                cur.execute(
                    "DELETE FROM live_streams WHERE id = ANY(%s)",
                    (cls.created_stream_ids,),
                )
            if cls.created_auction_ids:
                cur.execute(
                    "DELETE FROM bids WHERE auction_id = ANY(%s)",
                    (cls.created_auction_ids,),
                )
                cur.execute(
                    "DELETE FROM auctions WHERE id = ANY(%s)",
                    (cls.created_auction_ids,),
                )
            if cls.created_product_ids:
                cur.execute(
                    "DELETE FROM products WHERE id = ANY(%s)",
                    (cls.created_product_ids,),
                )
            if cls.created_user_ids:
                cur.execute(
                    "DELETE FROM products WHERE seller_id = ANY(%s)",
                    (cls.created_user_ids,),
                )
                cur.execute(
                    "DELETE FROM users WHERE id = ANY(%s)",
                    (cls.created_user_ids,),
                )
            conn.commit()
        finally:
            conn.close()

    def register_and_login(
        self, name: str, role: str, auto_approve: bool = True
    ) -> tuple[dict, str]:
        email = f"{role}_{self.suffix}_{uuid.uuid4().hex[:6]}@example.com"
        password = "TestPassword123!"
        reg = self.client.post(
            "/api/auth/register",
            json={"name": name, "email": email, "password": password, "role": role},
        )
        self.assertEqual(reg.status_code, 200, reg.text)

        login = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": password},
        )
        self.assertEqual(login.status_code, 200, login.text)
        data = login.json()
        self.created_user_ids.append(data["user"]["id"])

        if auto_approve and data["user"].get("approval_status") != "Approved":
            approve = self.client.post(
                f"/api/admin/users/{data['user']['id']}/manage",
                headers={"Authorization": f"Bearer {self.super_admin_token}"},
                json={"role": role, "approval_status": "Approved"},
            )
            self.assertEqual(approve.status_code, 200, approve.text)
            data["user"] = approve.json()["user"]

        return data["user"], data["access_token"]

    def test_01_health_and_frontend_pages(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "healthy")

        for path in [
            "/",
            "/live.html",
            "/auctions.html",
            "/my-orders.html",
            "/seller-dashboard.html",
            "/cart.html",
            "/checkout.html",
            "/product-details.html",
            "/js/common.js",
            "/js/live.js",
        ]:
            res = self.client.get(path)
            self.assertEqual(res.status_code, 200, f"Failed serving {path}")

    def test_02_full_live_stream_auction_interaction_and_shipping_flow(self):
        seller, seller_token = self.register_and_login("Test Studio Seller", "seller")
        buyer1, buyer1_token = self.register_and_login("Alice Buyer", "buyer")
        buyer2, buyer2_token = self.register_and_login("Bob Buyer", "buyer")

        seller_headers = {"Authorization": f"Bearer {seller_token}"}
        buyer1_headers = {"Authorization": f"Bearer {buyer1_token}"}
        buyer2_headers = {"Authorization": f"Bearer {buyer2_token}"}

        # 1. Seller creates two products
        p1 = self.client.post(
            "/api/seller/products",
            headers=seller_headers,
            json={
                "name": f"Studio Mic {self.suffix}",
                "price": 4999,
                "category": "Electronics",
                "description": "Pro USB Condenser Microphone",
                "image": "🎙️",
                "stock": 5,
            },
        )
        self.assertEqual(p1.status_code, 200, p1.text)
        prod1_id = p1.json()["product_id"]
        self.created_product_ids.append(prod1_id)

        p2 = self.client.post(
            "/api/seller/products",
            headers=seller_headers,
            json={
                "name": f"Limited Sneakers {self.suffix}",
                "price": 6500,
                "category": "Fashion",
                "description": "Drop #1",
                "image": "👟",
                "stock": 3,
            },
        )
        self.assertEqual(p2.status_code, 200, p2.text)
        prod2_id = p2.json()["product_id"]
        self.created_product_ids.append(prod2_id)

        # 2. Seller creates an active auction on prod2
        now = datetime.now(timezone.utc)
        auc_res = self.client.post(
            "/api/auctions",
            headers=seller_headers,
            json={
                "product_id": prod2_id,
                "starting_price": 2000,
                "starts_at": (now - timedelta(minutes=2)).isoformat(),
                "ends_at": (now + timedelta(minutes=30)).isoformat(),
            },
        )
        self.assertEqual(auc_res.status_code, 200, auc_res.text)
        auction_id = auc_res.json()["auction_id"]
        self.created_auction_ids.append(auction_id)

        # 3. Seller creates a live stream linked to prod1 and auction_id
        stream_res = self.client.post(
            "/api/streams",
            headers=seller_headers,
            json={
                "title": f"Live Drop {self.suffix}",
                "description": "Live product demo + auction",
                "category": "Electronics",
                "thumbnail": "🎙️",
                "featured_product_id": prod1_id,
                "auction_id": auction_id,
                "stream_mode": "showcase",
                "go_live_now": True,
            },
        )
        self.assertEqual(stream_res.status_code, 200, stream_res.text)
        stream_id = stream_res.json()["stream"]["id"]
        self.created_stream_ids.append(stream_id)

        # Public listing includes the stream
        streams_list = self.client.get("/api/streams")
        self.assertEqual(streams_list.status_code, 200)
        self.assertTrue(
            any(s["id"] == stream_id for s in streams_list.json()["streams"])
        )

        # 4. Real-time WebSocket stream interaction + WebRTC signaling + live auction bid broadcast
        with self.client.websocket_connect(
            f"/ws/streams/{stream_id}?token={seller_token}"
        ) as ws_host, self.client.websocket_connect(
            f"/ws/streams/{stream_id}?token={buyer1_token}"
        ) as ws_viewer, self.client.websocket_connect(
            f"/ws/auctions/{auction_id}"
        ) as ws_auction, self.client.websocket_connect(
            "/ws/auctions"
        ) as ws_lobby:
            host_init = ws_host.receive_json()
            self.assertEqual(host_init["type"], "connected")
            self.assertTrue(host_init["is_host"])

            # Host receives viewer_count = 2 when viewer connects
            vc_msg = ws_host.receive_json()
            self.assertEqual(vc_msg["type"], "viewer_count")
            self.assertEqual(vc_msg["viewer_count"], 2)

            viewer_init = ws_viewer.receive_json()
            self.assertEqual(viewer_init["type"], "connected")
            self.assertFalse(viewer_init["is_host"])
            self.assertEqual(viewer_init["viewer_count"], 2)

            ws_auction.receive_json()  # connected
            ws_lobby.receive_json()    # connected

            # Host announces broadcaster_ready
            ws_host.send_text(
                json.dumps({"type": "broadcaster_ready", "stream_mode": "camera"})
            )
            host_bcast = ws_host.receive_json()
            viewer_bcast = ws_viewer.receive_json()
            self.assertEqual(host_bcast["type"], "broadcaster_status")
            self.assertTrue(viewer_bcast["broadcaster_online"])

            # Viewer initiates WebRTC join -> Host receives viewer_id -> Offer -> Answer -> ICE
            ws_viewer.send_text(json.dumps({"type": "rtc_join"}))
            joined = ws_host.receive_json()
            self.assertEqual(joined["type"], "rtc_viewer_joined")
            viewer_cid = joined["viewer_id"]

            ws_host.send_text(
                json.dumps({
                    "type": "rtc_offer",
                    "target_id": viewer_cid,
                    "sdp": {"type": "offer", "sdp": "v=0-fake-offer"},
                })
            )
            offer_msg = ws_viewer.receive_json()
            self.assertEqual(offer_msg["type"], "rtc_offer")
            self.assertEqual(offer_msg["sdp"]["type"], "offer")

            ws_viewer.send_text(
                json.dumps({
                    "type": "rtc_answer",
                    "target_id": offer_msg["from_id"],
                    "sdp": {"type": "answer", "sdp": "v=0-fake-answer"},
                })
            )
            answer_msg = ws_host.receive_json()
            self.assertEqual(answer_msg["type"], "rtc_answer")
            self.assertEqual(answer_msg["sdp"]["type"], "answer")

            # Live viewer reaction
            ws_viewer.send_text(json.dumps({"type": "reaction", "emoji": "🔥"}))
            react_host = ws_host.receive_json()
            react_viewer = ws_viewer.receive_json()
            self.assertEqual(react_host["type"], "reaction")
            self.assertEqual(react_host["emoji"], "🔥")
            self.assertEqual(react_viewer["emoji"], "🔥")

            # Live viewer Q&A chat
            ws_viewer.send_text(
                json.dumps({
                    "type": "chat",
                    "message": "Does it include warranty?",
                    "message_type": "question",
                })
            )
            chat_host = ws_host.receive_json()
            chat_viewer = ws_viewer.receive_json()
            self.assertEqual(chat_host["type"], "chat_message")
            self.assertEqual(chat_host["data"]["message_type"], "question")
            self.assertEqual(chat_viewer["data"]["sender_name"], "Alice Buyer")
            msg_id = chat_host["data"]["id"]

            # Seller pins viewer question via HTTP
            pin_res = self.client.post(
                f"/api/streams/{stream_id}/pin",
                headers=seller_headers,
                json={"message_id": msg_id, "pinned_message": ""},
            )
            self.assertEqual(pin_res.status_code, 200, pin_res.text)
            pin_ws = ws_viewer.receive_json()
            self.assertEqual(pin_ws["type"], "pinned_updated")
            self.assertIn("Does it include warranty?", pin_ws["pinned_message"])
            ws_host.receive_json()  # host also receives pinned_updated

            # Seller switches featured product mid-stream
            feat_res = self.client.post(
                f"/api/streams/{stream_id}/feature-product",
                headers=seller_headers,
                json={"product_id": prod2_id, "auction_id": auction_id},
            )
            self.assertEqual(feat_res.status_code, 200, feat_res.text)
            feat_ws = ws_viewer.receive_json()
            self.assertEqual(feat_ws["type"], "featured_product_updated")
            self.assertEqual(feat_ws["featured_product"]["id"], prod2_id)
            ws_host.receive_json()

            # Buyer 1 places an invalid low bid -> rejected
            bad_bid = self.client.post(
                f"/api/auctions/{auction_id}/bid",
                headers=buyer1_headers,
                json={"amount": 2050},
            )
            self.assertEqual(bad_bid.status_code, 400)

            # Buyer 1 places valid bid -> broadcasts to auction room, lobby, AND stream room!
            good_bid = self.client.post(
                f"/api/auctions/{auction_id}/bid",
                headers=buyer1_headers,
                json={"amount": 2200},
            )
            self.assertEqual(good_bid.status_code, 200, good_bid.text)
            self.assertEqual(good_bid.json()["current_bid"], 2200)

            auc_ev = ws_auction.receive_json()
            lobby_ev = ws_lobby.receive_json()
            stream_bid_ev = ws_viewer.receive_json()
            self.assertEqual(auc_ev["type"], "bid_placed")
            self.assertEqual(auc_ev["current_bid"], 2200.0)
            self.assertEqual(lobby_ev["current_bid"], 2200.0)
            self.assertEqual(stream_bid_ev["type"], "auction_bid_update")
            self.assertEqual(stream_bid_ev["data"]["current_bid"], 2200.0)

            # Drain the automatic bid chat message on stream
            bid_chat = ws_viewer.receive_json()
            self.assertEqual(bid_chat["type"], "chat_message")
            self.assertEqual(bid_chat["data"]["message_type"], "bid")

            # Buyer 2 outbids Buyer 1
            bid2 = self.client.post(
                f"/api/auctions/{auction_id}/bid",
                headers=buyer2_headers,
                json={"amount": 2500},
            )
            self.assertEqual(bid2.status_code, 200, bid2.text)

        # 5. Seller ends auction early -> Buyer 2 wins -> Buyer 2 checks out won auction
        end_auc = self.client.post(
            f"/api/auctions/{auction_id}/end",
            headers=seller_headers,
        )
        self.assertEqual(end_auc.status_code, 200, end_auc.text)
        self.assertEqual(end_auc.json()["winner_id"], buyer2["id"])

        wins = self.client.get("/api/auctions/my-wins", headers=buyer2_headers)
        self.assertEqual(wins.status_code, 200)
        self.assertTrue(any(w["id"] == auction_id for w in wins.json()["auctions"]))

        win_checkout = self.client.post(
            f"/api/auctions/{auction_id}/checkout",
            headers=buyer2_headers,
            json={
                "phone": "9876543210",
                "address": "42 Park Lane",
                "city": "Bengaluru",
                "pincode": "560001",
            },
        )
        self.assertEqual(win_checkout.status_code, 200, win_checkout.text)
        win_order_id = win_checkout.json()["order_id"]
        self.created_order_ids.append(win_order_id)
        self.assertEqual(win_checkout.json()["total_amount"], 2500.0)

        # Duplicate checkout blocked
        dup_checkout = self.client.post(
            f"/api/auctions/{auction_id}/checkout",
            headers=buyer2_headers,
            json={
                "phone": "9876543210",
                "address": "42 Park Lane",
                "city": "Bengaluru",
                "pincode": "560001",
            },
        )
        self.assertEqual(dup_checkout.status_code, 409)

        # 6. Standard Buyer 1 order + Real-Time Shipping & Delivery Status Updates
        order_res = self.client.post(
            "/api/orders",
            headers=buyer1_headers,
            json={
                "phone": "9123456789",
                "address": "10 MG Road",
                "city": "Mumbai",
                "pincode": "400001",
                "items": [{"product_id": prod1_id, "quantity": 1}],
            },
        )
        self.assertEqual(order_res.status_code, 200, order_res.text)
        order_id = order_res.json()["order_id"]
        self.created_order_ids.append(order_id)

        # Other buyer cannot view tracking
        forbidden = self.client.get(
            f"/api/orders/{order_id}/tracking", headers=buyer2_headers
        )
        self.assertEqual(forbidden.status_code, 403)

        # Buyer 1 listens on /ws/orders while seller updates shipping status
        with self.client.websocket_connect(
            f"/ws/orders?token={buyer1_token}"
        ) as ws_orders:
            conn_msg = ws_orders.receive_json()
            self.assertEqual(conn_msg["type"], "connected")

            ship_res = self.client.put(
                f"/api/seller/orders/{order_id}/shipping",
                headers=seller_headers,
                json={
                    "status": "Shipped",
                    "carrier": "BlueDart",
                    "tracking_number": "BD123456789IN",
                    "location": "Mumbai Sort Center",
                    "note": "Dispatched via air express",
                },
            )
            self.assertEqual(ship_res.status_code, 200, ship_res.text)

            ws_update = ws_orders.receive_json()
            self.assertEqual(ws_update["type"], "order_status_updated")
            self.assertEqual(ws_update["order_id"], order_id)
            self.assertEqual(ws_update["status"], "Shipped")
            self.assertEqual(ws_update["tracking_number"], "BD123456789IN")

        # Verify seller orders and buyer tracking timeline
        seller_orders = self.client.get("/api/seller/orders", headers=seller_headers)
        self.assertEqual(seller_orders.status_code, 200)
        self.assertTrue(
            any(o["id"] == order_id for o in seller_orders.json()["orders"])
        )

        tracking = self.client.get(
            f"/api/orders/{order_id}/tracking", headers=buyer1_headers
        )
        self.assertEqual(tracking.status_code, 200)
        t_data = tracking.json()
        self.assertEqual(t_data["status"], "Shipped")
        self.assertEqual(t_data["carrier"], "BlueDart")
        self.assertEqual(len(t_data["tracking_events"]), 2)

        # End live stream
        end_stream = self.client.post(
            f"/api/streams/{stream_id}/end", headers=seller_headers
        )
        self.assertEqual(end_stream.status_code, 200)
        self.assertEqual(end_stream.json()["stream"]["status"], "Ended")

    def test_03_admin_kpi_dashboard_role_restrictions_and_seller_application(self):
        admin_user, admin_token = self.register_and_login("Platform Admin", "admin")
        buyer_user, buyer_token = self.register_and_login("Applicant Buyer", "buyer")
        pending_buyer, pending_buyer_token = self.register_and_login(
            "Pending Buyer", "buyer", auto_approve=False
        )
        pending_admin, pending_admin_token = self.register_and_login(
            "Pending Admin", "admin", auto_approve=False
        )

        admin_headers = {"Authorization": f"Bearer {admin_token}"}
        buyer_headers = {"Authorization": f"Bearer {buyer_token}"}
        pending_buyer_headers = {"Authorization": f"Bearer {pending_buyer_token}"}
        pending_admin_headers = {"Authorization": f"Bearer {pending_admin_token}"}

        # New Buyer and new Admin signups start Pending until approved by an Admin
        self.assertEqual(pending_buyer["approval_status"], "Pending")
        self.assertEqual(pending_admin["approval_status"], "Pending")

        # Pending Buyer cannot place orders & Pending Admin cannot access Admin dashboard
        pending_order = self.client.post(
            "/api/orders",
            headers=pending_buyer_headers,
            json={
                "phone": "9999999999",
                "address": "1 Pending St",
                "city": "NY",
                "pincode": "10001",
                "items": [{"product_id": 1, "quantity": 1}],
                "payment_method": "UPI",
            },
        )
        self.assertEqual(pending_order.status_code, 403)
        self.assertEqual(
            self.client.get("/api/admin/dashboard", headers=pending_admin_headers).status_code,
            403,
        )

        # Buyer and Admin cannot create live streams (only seller can)
        buyer_stream = self.client.post(
            "/api/streams",
            headers=buyer_headers,
            json={"title": "Unauthorized Buyer Stream"},
        )
        self.assertEqual(buyer_stream.status_code, 403)

        admin_stream = self.client.post(
            "/api/streams",
            headers=admin_headers,
            json={"title": "Unauthorized Admin Stream"},
        )
        self.assertEqual(admin_stream.status_code, 403)

        # Buyer cannot access admin KPI dashboard
        forbidden_dash = self.client.get("/api/admin/dashboard", headers=buyer_headers)
        self.assertEqual(forbidden_dash.status_code, 403)

        # Buyer applies to sell in selected categories
        apply_res = self.client.post(
            "/api/seller/apply",
            headers=buyer_headers,
            json={"categories": ["Electronics", "Watches"]},
        )
        self.assertEqual(apply_res.status_code, 200, apply_res.text)
        app_id = apply_res.json()["application"]["id"]

        # Admin views KPI dashboard + expanded charts + unified approvals
        dash_res = self.client.get("/api/admin/dashboard", headers=admin_headers)
        self.assertEqual(dash_res.status_code, 200, dash_res.text)
        dash = dash_res.json()
        self.assertIn("kpis", dash)
        self.assertIn("charts", dash)
        self.assertIn("total_gmv", dash["kpis"])
        self.assertIn("pending_approvals_count", dash["kpis"])
        self.assertIn("revenue_by_category", dash["charts"])
        self.assertIn("payment_method_breakdown", dash["charts"])
        self.assertIn("order_status_breakdown", dash["charts"])
        self.assertIn("top_sellers", dash["charts"])
        self.assertTrue(
            any(a["id"] == app_id and a["status"] == "Pending" for a in dash["seller_applications"])
        )

        pending_buyer_req = next(
            r for r in dash["approval_requests"]
            if r["user_id"] == pending_buyer["id"] and r["status"] == "Pending"
        )
        pending_admin_req = next(
            r for r in dash["approval_requests"]
            if r["user_id"] == pending_admin["id"] and r["status"] == "Pending"
        )

        # Non-admin (Buyer or Pending Admin) cannot approve requests (Admins only!)
        self.assertEqual(
            self.client.post(
                f"/api/admin/approvals/{pending_buyer_req['id']}/approve",
                headers=buyer_headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/admin/approvals/{pending_admin_req['id']}/approve",
                headers=pending_admin_headers,
            ).status_code,
            403,
        )

        # Approved Admin approves Pending Buyer and Pending Admin
        approve_buyer = self.client.post(
            f"/api/admin/approvals/{pending_buyer_req['id']}/approve",
            headers=admin_headers,
        )
        self.assertEqual(approve_buyer.status_code, 200, approve_buyer.text)
        approve_admin = self.client.post(
            f"/api/admin/approvals/{pending_admin_req['id']}/approve",
            headers=admin_headers,
        )
        self.assertEqual(approve_admin.status_code, 200, approve_admin.text)

        # Newly approved Admin can now access Admin dashboard
        self.assertEqual(
            self.client.get("/api/admin/dashboard", headers=pending_admin_headers).status_code,
            200,
        )

        # Admin approves buyer's seller application
        approve_res = self.client.post(
            f"/api/admin/seller-applications/{app_id}/approve",
            headers=admin_headers,
        )
        self.assertEqual(approve_res.status_code, 200, approve_res.text)
        self.assertEqual(approve_res.json()["application"]["status"], "Approved")

    def test_04_seller_image_upload_and_direct_product_purchase(self):
        import base64

        seller, seller_token = self.register_and_login("Photo Seller", "seller")
        buyer, buyer_token = self.register_and_login("Direct Buyer", "buyer")
        seller_headers = {"Authorization": f"Bearer {seller_token}"}
        buyer_headers = {"Authorization": f"Bearer {buyer_token}"}

        # 1x1 PNG pixel
        png_bytes = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        )
        upload_res = self.client.post(
            "/api/seller/upload-image",
            headers=seller_headers,
            json={
                "filename": "sneaker.png",
                "content_type": "image/png",
                "data_base64": base64.b64encode(png_bytes).decode("ascii"),
            },
        )
        self.assertEqual(upload_res.status_code, 200, upload_res.text)
        image_url = upload_res.json()["image_url"]
        self.assertTrue(image_url.startswith("/api/images/"))

        # Fetch uploaded image back publicly
        img_get = self.client.get(image_url)
        self.assertEqual(img_get.status_code, 200)
        self.assertEqual(img_get.headers["content-type"], "image/png")
        self.assertEqual(img_get.content, png_bytes)

        # Seller posts product using uploaded image URL
        prod_res = self.client.post(
            "/api/seller/products",
            headers=seller_headers,
            json={
                "name": "Uploaded Photo Sneaker",
                "price": 120.0,
                "category": "Sneakers & Shoes",
                "description": "Brand new posted listing",
                "image": image_url,
                "stock": 4,
            },
        )
        self.assertEqual(prod_res.status_code, 200, prod_res.text)
        product_id = prod_res.json()["product_id"]
        self.created_product_ids.append(product_id)

        # Product appears in public marketplace with seller_name
        list_res = self.client.get("/api/products")
        self.assertEqual(list_res.status_code, 200)
        matched = [p for p in list_res.json()["products"] if p["id"] == product_id]
        self.assertEqual(len(matched), 1)
        self.assertEqual(matched[0]["seller_name"], seller["name"])
        self.assertEqual(matched[0]["image"], image_url)

        # Buyer purchases posted product directly
        order_res = self.client.post(
            "/api/orders",
            headers=buyer_headers,
            json={
                "phone": "9876543210",
                "address": "100 Market St",
                "city": "Bengaluru",
                "pincode": "560001",
                "items": [{"product_id": product_id, "quantity": 1}],
            },
        )
        self.assertEqual(order_res.status_code, 200, order_res.text)
        self.created_order_ids.append(order_res.json()["order_id"])

    def test_05_transaction_ledger_cod_and_seller_withdrawal(self):
        seller, seller_token = self.register_and_login("Ledger Seller", "seller")
        buyer, buyer_token = self.register_and_login("Ledger Buyer", "buyer")
        admin, admin_token = self.register_and_login("Ledger Admin", "admin")

        seller_headers = {"Authorization": f"Bearer {seller_token}"}
        buyer_headers = {"Authorization": f"Bearer {buyer_token}"}
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        prod = self.client.post(
            "/api/seller/products",
            headers=seller_headers,
            json={
                "name": f"Ledger Watch {self.suffix}",
                "price": 200.0,
                "category": "Watches",
                "description": "Automatic watch",
                "image": "⌚",
                "stock": 5,
            },
        )
        self.assertEqual(prod.status_code, 200, prod.text)
        product_id = prod.json()["product_id"]
        self.created_product_ids.append(product_id)

        # Buyer pays via UPI -> Paid immediately, 5% fee, 95% seller net
        upi_order = self.client.post(
            "/api/orders",
            headers=buyer_headers,
            json={
                "phone": "9876543210",
                "address": "10 MG Road",
                "city": "Bengaluru",
                "pincode": "560001",
                "payment_method": "UPI",
                "payment_details": "buyer@okaxis",
                "items": [{"product_id": product_id, "quantity": 1}],
            },
        )
        self.assertEqual(upi_order.status_code, 200, upi_order.text)
        upi_data = upi_order.json()
        self.created_order_ids.append(upi_data["order_id"])
        self.assertEqual(upi_data["payment_method"], "UPI")
        self.assertEqual(upi_data["payment_status"], "Paid")
        self.assertTrue(upi_data["transaction_ref"].startswith("TXN-"))

        # Buyer orders via COD -> Pending payment
        cod_order = self.client.post(
            "/api/orders",
            headers=buyer_headers,
            json={
                "phone": "9876543210",
                "address": "10 MG Road",
                "city": "Bengaluru",
                "pincode": "560001",
                "payment_method": "COD",
                "items": [{"product_id": product_id, "quantity": 1}],
            },
        )
        self.assertEqual(cod_order.status_code, 200, cod_order.text)
        cod_data = cod_order.json()
        self.created_order_ids.append(cod_data["order_id"])
        self.assertEqual(cod_data["payment_method"], "COD")
        self.assertEqual(cod_data["payment_status"], "Pending")

        # Seller checks balance: $190 available (95% of $200 UPI), $190 pending COD
        seller_txns = self.client.get("/api/transactions/my", headers=seller_headers)
        self.assertEqual(seller_txns.status_code, 200, seller_txns.text)
        summary = seller_txns.json()["summary"]
        self.assertEqual(summary["available_balance"], 190.0)
        self.assertEqual(summary["pending_cod_balance"], 190.0)
        self.assertEqual(summary["total_fees_paid"], 20.0)

        # Over-withdrawal rejected
        over_wd = self.client.post(
            "/api/seller/withdraw",
            headers=seller_headers,
            json={"amount": 250.0, "method": "UPI / Bank", "destination": "seller@okaxis"},
        )
        self.assertEqual(over_wd.status_code, 400)

        # Valid withdrawal succeeds and deducts available balance
        wd = self.client.post(
            "/api/seller/withdraw",
            headers=seller_headers,
            json={"amount": 100.0, "method": "UPI / Bank", "destination": "seller@okaxis"},
        )
        self.assertEqual(wd.status_code, 200, wd.text)
        self.assertEqual(wd.json()["summary"]["available_balance"], 90.0)
        self.assertTrue(wd.json()["transaction"]["txn_ref"].startswith("TXN-WD-"))

        # Admin sees real transaction KPIs & ledger
        admin_dash = self.client.get("/api/admin/dashboard", headers=admin_headers)
        self.assertEqual(admin_dash.status_code, 200, admin_dash.text)
        dash = admin_dash.json()
        self.assertGreaterEqual(dash["kpis"]["paid_gmv"], 200.0)
        self.assertGreaterEqual(dash["kpis"]["pending_cod_gmv"], 200.0)
        self.assertGreaterEqual(dash["kpis"]["transactions_count"], 3)
        self.assertTrue(
            any(t["txn_ref"] == upi_data["transaction_ref"] for t in dash["recent_transactions"])
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
