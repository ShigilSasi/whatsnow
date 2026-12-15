from __future__ import annotations

import json
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from fastapi import WebSocket


def to_json_safe(value: Any) -> Any:
    """Convert Decimal and datetime values into JSON-serializable primitives."""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: to_json_safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [to_json_safe(item) for item in value]
    if isinstance(value, tuple):
        return [to_json_safe(item) for item in value]
    return value


class RealtimeManager:
    """Manages WebSocket rooms for live streams, auctions, and order tracking."""

    def __init__(self) -> None:
        # room_name -> {client_id: {"ws": WebSocket, "user": dict | None, "is_host": bool}}
        self.rooms: dict[str, dict[str, dict[str, Any]]] = {}
        # stream_id -> {"host_client_id": str | None, "stream_mode": str}
        self.stream_hosts: dict[int, dict[str, Any]] = {}

    async def connect(
        self,
        room: str,
        websocket: WebSocket,
        user: dict[str, Any] | None = None,
        is_host: bool = False,
    ) -> str:
        await websocket.accept()
        client_id = uuid.uuid4().hex[:12]
        if room not in self.rooms:
            self.rooms[room] = {}
        self.rooms[room][client_id] = {
            "ws": websocket,
            "user": user,
            "is_host": is_host,
        }
        return client_id

    def disconnect(self, room: str, client_id: str) -> None:
        clients = self.rooms.get(room)
        if not clients:
            return
        clients.pop(client_id, None)
        if not clients:
            self.rooms.pop(room, None)

    def get_room_count(self, room: str) -> int:
        return len(self.rooms.get(room, {}))

    def get_stream_viewer_count(self, stream_id: int) -> int:
        return self.get_room_count(f"stream:{stream_id}")

    def set_stream_host(
        self,
        stream_id: int,
        client_id: str | None,
        stream_mode: str = "showcase",
    ) -> None:
        if client_id is None:
            self.stream_hosts.pop(stream_id, None)
        else:
            self.stream_hosts[stream_id] = {
                "host_client_id": client_id,
                "stream_mode": stream_mode,
            }

    def get_stream_host(self, stream_id: int) -> dict[str, Any] | None:
        info = self.stream_hosts.get(stream_id)
        if not info:
            return None
        room = f"stream:{stream_id}"
        if info["host_client_id"] not in self.rooms.get(room, {}):
            self.stream_hosts.pop(stream_id, None)
            return None
        return info

    async def send_to_client(
        self,
        room: str,
        client_id: str,
        payload: dict[str, Any],
    ) -> bool:
        client = self.rooms.get(room, {}).get(client_id)
        if not client:
            return False
        try:
            await client["ws"].send_text(json.dumps(to_json_safe(payload)))
            return True
        except Exception:
            self.disconnect(room, client_id)
            return False

    async def broadcast(
        self,
        room: str,
        payload: dict[str, Any],
        exclude_client_id: str | None = None,
    ) -> None:
        clients = list(self.rooms.get(room, {}).items())
        if not clients:
            return
        serialized = json.dumps(to_json_safe(payload))
        stale_ids: list[str] = []
        for client_id, client in clients:
            if exclude_client_id and client_id == exclude_client_id:
                continue
            try:
                await client["ws"].send_text(serialized)
            except Exception:
                stale_ids.append(client_id)
        for stale_id in stale_ids:
            self.disconnect(room, stale_id)

    async def broadcast_bid_update(
        self,
        auction_id: int,
        payload: dict[str, Any],
        linked_stream_ids: list[int] | None = None,
    ) -> None:
        await self.broadcast(f"auction:{auction_id}", payload)
        await self.broadcast("auctions_lobby", payload)
        if linked_stream_ids:
            stream_payload = {
                "type": "auction_bid_update",
                "auction_id": auction_id,
                "data": payload,
            }
            for stream_id in linked_stream_ids:
                await self.broadcast(f"stream:{stream_id}", stream_payload)

    async def broadcast_auction_status(
        self,
        auction_id: int,
        payload: dict[str, Any],
        linked_stream_ids: list[int] | None = None,
    ) -> None:
        await self.broadcast(f"auction:{auction_id}", payload)
        await self.broadcast("auctions_lobby", payload)
        if linked_stream_ids:
            for stream_id in linked_stream_ids:
                await self.broadcast(f"stream:{stream_id}", payload)

    async def broadcast_order_update(
        self,
        buyer_id: int | None,
        order_id: int,
        payload: dict[str, Any],
    ) -> None:
        if buyer_id is not None:
            await self.broadcast(f"orders_buyer:{buyer_id}", payload)
        await self.broadcast(f"order_track:{order_id}", payload)


realtime_manager = RealtimeManager()
