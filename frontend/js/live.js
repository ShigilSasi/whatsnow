// ======================================
// WHAT'SNOW - LIVE STREAM ROOM & STUDIO
// ======================================

const streamParams = new URLSearchParams(window.location.search);
const streamId = Number(streamParams.get("id"));

let streamData = null;
let streamWS = null;
let myClientId = null;
let isHost = false;
let localStream = null;
let showcaseAnimFrame = null;
let peerConnections = {}; // viewerId -> RTCPeerConnection (on host)
let viewerPeerConnection = null; // on viewer
let reactionCount = 0;
let auctionTimerInterval = null;
let reconnectTimer = null;

const RTC_CONFIG = {
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

// ======================================
// INITIALIZATION
// ======================================

document.addEventListener("DOMContentLoaded", async () => {
    if (!streamId) {
        showRoomError("No live stream specified. Pick a live show from the home page.");
        return;
    }

    await loadStreamDetails();
    connectStreamWebSocket();

    const chatForm = document.getElementById("liveChatForm");
    if (chatForm) {
        chatForm.addEventListener("submit", handleChatSubmit);
    }
});

window.addEventListener("beforeunload", () => {
    stopBroadcast(true);
    if (viewerPeerConnection) {
        viewerPeerConnection.close();
    }
    if (streamWS) {
        streamWS.close();
    }
});

function showRoomError(message) {
    const shell = document.getElementById("liveRoomShell");
    const err = document.getElementById("liveRoomError");
    if (shell) shell.style.display = "none";
    if (err) {
        err.style.display = "block";
        err.innerHTML = `<h3>${escapeHTML(message)}</h3><p><a href="/" style="color:#ff3b8d;">Return to Store</a></p>`;
    }
}

// ======================================
// LOAD STREAM DATA
// ======================================

async function loadStreamDetails() {
    try {
        const response = await fetch(`${API_URL}/streams/${streamId}`);
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Unable to load live stream");
        }

        streamData = data;
        const user = getCurrentUser();
        isHost = Boolean(
            user && user.role === "seller" && Number(user.id) === Number(data.seller_id)
        );

        renderStreamHeader();
        renderFeaturedProduct(data.featured_product);
        renderStreamAuction(data.auction);
        renderPinnedMessage(data.pinned_message || "");
        renderChatHistory(data.messages || []);

        if (isHost) {
            setupHostStudio();
        }
    } catch (error) {
        showRoomError(error.message);
    }
}

function renderStreamHeader() {
    if (!streamData) return;

    document.title = `${streamData.title} - Live | What'sNow`;
    document.getElementById("stageTitle").textContent = streamData.title;
    document.getElementById("stageDescription").textContent =
        streamData.description || "Interactive live shopping broadcast";
    document.getElementById("hostSellerName").textContent =
        streamData.seller_name || "Seller";
    document.getElementById("streamCategory").textContent =
        streamData.category || "General";
    document.getElementById("liveViewerCount").textContent =
        Number(streamData.active_viewers || streamData.viewer_count || 0);

    const emoji = streamData.thumbnail || "🎥";
    const stageEmoji = document.getElementById("stageEmoji");
    stageEmoji.innerHTML =
        emoji.startsWith("http") || emoji.startsWith("/")
            ? `<img src="${escapeHTML(emoji)}" alt="Stream" style="width:120px;height:120px;object-fit:cover;border-radius:16px;">`
            : escapeHTML(emoji);

    const statusBadge = document.getElementById("streamStatusBadge");
    statusBadge.textContent = streamData.status.toUpperCase();
    statusBadge.className = "live-badge-pill " + streamData.status.toLowerCase();

    const modeBadge = document.getElementById("streamModeBadge");
    const modeLabels = {
        camera: "📹 Camera Live",
        screen: "🖥️ Screen Share",
        showcase: "✨ Interactive Showcase",
    };
    modeBadge.textContent = modeLabels[streamData.stream_mode] || "✨ Live Show";
}

function renderFeaturedProduct(product) {
    const body = document.getElementById("featuredProductBody");
    const stockPill = document.getElementById("featuredStockPill");
    if (!body) return;

    if (!product) {
        stockPill.textContent = "—";
        body.innerHTML = `<p class="muted-text">No product currently spotlighted.</p>`;
        return;
    }

    streamData.featured_product = product;
    const stock = Number(product.stock || 0);
    stockPill.textContent = stock > 0 ? `${stock} in stock` : "Out of stock";
    stockPill.className = `stock-pill ${stock > 0 ? "in-stock" : "out-stock"}`;

    body.innerHTML = `
        <div class="featured-product-row">
            <div class="featured-product-thumb">
                ${renderVisualHTML(product.image, product.name)}
            </div>
            <div class="featured-product-info">
                <h4>${escapeHTML(product.name)}</h4>
                <p class="featured-price">${formatINR(product.price)}</p>
                <p class="muted-text">${escapeHTML(product.description || "")}</p>
            </div>
        </div>
        <div class="featured-actions-row">
            <button type="button" class="primary-action" ${stock <= 0 ? "disabled" : ""} onclick="addFeaturedToCart()">
                🛒 Add to Cart
            </button>
            <button type="button" class="secondary-action" ${stock <= 0 ? "disabled" : ""} onclick="buyFeaturedNow()">
                ⚡ Buy Now
            </button>
        </div>
    `;
}

function addFeaturedToCart() {
    if (!streamData || !streamData.featured_product) return;
    addProductToCart(streamData.featured_product);
}

function buyFeaturedNow() {
    if (!streamData || !streamData.featured_product) return;
    if (addProductToCart(streamData.featured_product)) {
        window.location.href = "/checkout.html";
    }
}

// ======================================
// LINKED LIVE AUCTION
// ======================================

function renderStreamAuction(auction) {
    const card = document.getElementById("liveAuctionCard");
    if (!card) return;

    if (!auction) {
        card.style.display = "none";
        if (auctionTimerInterval) clearInterval(auctionTimerInterval);
        return;
    }

    streamData.auction = auction;
    card.style.display = "block";

    const bidEl = document.getElementById("streamAuctionBid");
    bidEl.textContent = formatINR(auction.current_bid);

    document.getElementById("streamAuctionBidCount").textContent =
        `${Number(auction.bid_count || 0)} bid${Number(auction.bid_count || 0) === 1 ? "" : "s"}`;

    const minBid = Number(auction.current_bid) + 100;
    const customInput = document.getElementById("streamCustomBidInput");
    if (customInput) {
        customInput.min = minBid;
        customInput.placeholder = `Min ${formatINR(minBid)}`;
    }

    const controls = document.getElementById("streamAuctionControls");
    const user = getCurrentUser();
    const isBuyer = user && user.role === "buyer" && getToken();

    if (auction.status === "Ended") {
        controls.innerHTML = `
            <div class="auction-ended-banner">
                <strong>Auction Ended</strong> — Winner: ${escapeHTML(auction.winner_name || "No bids")}
                (${formatINR(auction.current_bid)})
            </div>
        `;
    } else if (auction.status === "Scheduled") {
        controls.innerHTML = `<p class="muted-text">Auction starts at ${formatDateTime(auction.starts_at)}</p>`;
    } else if (!isBuyer) {
        controls.innerHTML = `<p class="muted-text"><a href="/login.html" style="color:#ff3b8d;">Login as a buyer</a> to place live bids.</p>`;
    }

    startAuctionCountdown(auction);
}

function startAuctionCountdown(auction) {
    if (auctionTimerInterval) clearInterval(auctionTimerInterval);
    const pill = document.getElementById("streamAuctionCountdown");
    if (!pill || !auction) return;

    const updateTimer = () => {
        if (auction.status === "Ended") {
            pill.textContent = "Ended";
            clearInterval(auctionTimerInterval);
            return;
        }
        const target = new Date(
            auction.status === "Scheduled" ? auction.starts_at : auction.ends_at
        ).getTime();
        const diff = target - Date.now();
        if (diff <= 0) {
            pill.textContent = auction.status === "Scheduled" ? "Starting..." : "Ended";
            return;
        }
        const hrs = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        const prefix = auction.status === "Scheduled" ? "Starts in " : "Ends in ";
        pill.textContent = `${prefix}${hrs > 0 ? hrs + "h " : ""}${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
    };

    updateTimer();
    auctionTimerInterval = setInterval(updateTimer, 1000);
}

async function submitStreamQuickBid(increment) {
    if (!streamData || !streamData.auction) return;
    const nextAmount = Number(streamData.auction.current_bid) + increment;
    await sendStreamBid(nextAmount);
}

async function submitStreamCustomBid() {
    const input = document.getElementById("streamCustomBidInput");
    const amount = Number(input ? input.value : 0);
    if (!amount || amount <= 0) {
        setBidFeedback("Enter a valid bid amount.", "error");
        return;
    }
    await sendStreamBid(amount);
}

async function sendStreamBid(amount) {
    const token = getToken();
    if (!token) {
        showToast("Please login as a buyer to bid.", "warning");
        return;
    }
    if (!streamData || !streamData.auction) return;

    try {
        const response = await fetch(`${API_URL}/auctions/${streamData.auction.id}/bid`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ amount }),
        });
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Unable to place bid");
        }
        const customInput = document.getElementById("streamCustomBidInput");
        if (customInput) customInput.value = "";
        setBidFeedback(`Bid placed: ${formatINR(data.current_bid)}!`, "success");
    } catch (error) {
        setBidFeedback(error.message, "error");
    }
}

function setBidFeedback(text, kind) {
    const el = document.getElementById("streamBidFeedback");
    if (!el) return;
    el.textContent = text;
    el.style.color = kind === "success" ? "#4ade80" : "#ff6b8b";
}

function flashPriceElement(el) {
    if (!el) return;
    el.classList.remove("price-flash");
    void el.offsetWidth;
    el.classList.add("price-flash");
}

// ======================================
// WEBSOCKET CONNECTION & REAL-TIME EVENTS
// ======================================

function connectStreamWebSocket() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }

    const token = getToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : "";
    const wsUrl = getWebSocketURL(`/ws/streams/${streamId}${qs}`);

    const pill = document.getElementById("wsStatusPill");
    if (pill) pill.textContent = "🟡 Connecting...";

    streamWS = new WebSocket(wsUrl);

    streamWS.onopen = () => {
        if (pill) pill.textContent = "🟢 Live Connected";
    };

    streamWS.onmessage = async (event) => {
        let msg;
        try {
            msg = JSON.parse(event.data);
        } catch {
            return;
        }

        switch (msg.type) {
            case "connected":
                myClientId = msg.client_id;
                updateViewerCountDisplay(msg.viewer_count);
                if (msg.broadcaster_online && !isHost) {
                    requestWebRTCOffer();
                }
                break;

            case "viewer_count":
                updateViewerCountDisplay(msg.viewer_count);
                break;

            case "broadcaster_status":
                if (msg.stream_mode) {
                    streamData.stream_mode = msg.stream_mode;
                    renderStreamHeader();
                }
                if (msg.broadcaster_online) {
                    if (!isHost) {
                        requestWebRTCOffer();
                    }
                } else {
                    clearRemoteVideo();
                }
                break;

            case "rtc_viewer_joined":
                if (isHost && localStream && msg.viewer_id) {
                    await createHostPeerOffer(msg.viewer_id);
                }
                break;

            case "rtc_offer":
                if (!isHost && msg.from_id && msg.sdp) {
                    await handleViewerOffer(msg.from_id, msg.sdp);
                }
                break;

            case "rtc_answer":
                if (isHost && msg.from_id && msg.sdp) {
                    const pc = peerConnections[msg.from_id];
                    if (pc) {
                        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
                    }
                }
                break;

            case "rtc_ice_candidate":
                if (msg.candidate && msg.from_id) {
                    const pc = isHost ? peerConnections[msg.from_id] : viewerPeerConnection;
                    if (pc) {
                        try {
                            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
                        } catch {
                            // Ignore transient ICE candidate ordering issues
                        }
                    }
                }
                break;

            case "chat_message":
                if (msg.data) {
                    appendChatMessage(msg.data);
                }
                break;

            case "reaction":
                spawnFloatingReaction(msg.emoji || "❤️");
                break;

            case "pinned_updated":
                renderPinnedMessage(msg.pinned_message || "");
                break;

            case "featured_product_updated":
                renderFeaturedProduct(msg.featured_product);
                renderStreamAuction(msg.auction);
                showToast("Host switched the featured item!", "info");
                break;

            case "auction_bid_update":
                if (streamData && streamData.auction && msg.data) {
                    streamData.auction.current_bid = msg.data.current_bid;
                    streamData.auction.bid_count = msg.data.bid_count;
                    renderStreamAuction(streamData.auction);
                    const bidEl = document.getElementById("streamAuctionBid");
                    flashPriceElement(bidEl);
                    const bidderEl = document.getElementById("streamAuctionLastBidder");
                    if (bidderEl && msg.data.bidder_name) {
                        bidderEl.textContent = `Highest: ${msg.data.bidder_name}`;
                    }
                }
                break;

            case "auction_ended":
                if (streamData && streamData.auction && Number(msg.auction_id) === Number(streamData.auction.id)) {
                    streamData.auction.status = "Ended";
                    streamData.auction.winner_name = msg.winner_name;
                    streamData.auction.current_bid = msg.final_price ?? streamData.auction.current_bid;
                    renderStreamAuction(streamData.auction);
                    showToast(`Auction ended! Winner: ${msg.winner_name || "None"}`, "info");
                }
                break;

            case "stream_status_changed":
                if (msg.stream) {
                    streamData = { ...streamData, ...msg.stream };
                    renderStreamHeader();
                } else if (msg.status && streamData) {
                    streamData.status = msg.status;
                    renderStreamHeader();
                }
                if (msg.status === "Ended") {
                    clearRemoteVideo();
                    showToast("This live stream has ended.", "info");
                }
                break;

            case "error":
                showToast(msg.detail || "Action failed", "error");
                break;
        }
    };

    streamWS.onclose = () => {
        if (pill) pill.textContent = "🟠 Reconnecting...";
        reconnectTimer = setTimeout(() => {
            if (!streamData || streamData.status !== "Ended") {
                connectStreamWebSocket();
            }
        }, 2500);
    };
}

function updateViewerCountDisplay(count) {
    const el = document.getElementById("liveViewerCount");
    if (el) el.textContent = Number(count || 0);
}

// ======================================
// WEBRTC HOST & VIEWER VIDEO STREAMING
// ======================================

function sendWS(payload) {
    if (streamWS && streamWS.readyState === WebSocket.OPEN) {
        streamWS.send(JSON.stringify(payload));
    }
}

async function startCameraBroadcast() {
    if (!isHost) return;
    try {
        const media = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: true,
        });
        attachHostStream(media, "camera");
        showToast("Camera live stream started!", "success");
    } catch (error) {
        showToast(
            "Camera unavailable or blocked — starting Showcase Stream instead.",
            "warning"
        );
        startShowcaseBroadcast();
    }
}

async function startScreenBroadcast() {
    if (!isHost) return;
    try {
        const media = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true,
        });
        attachHostStream(media, "screen");
        showToast("Screen share broadcast started!", "success");
    } catch (error) {
        showToast("Screen share cancelled or unavailable.", "warning");
    }
}

function startShowcaseBroadcast() {
    if (!isHost) return;
    stopHostMediaTracks();

    const canvas = document.getElementById("showcaseCanvas");
    const ctx = canvas.getContext("2d");
    let frame = 0;

    const drawFrame = () => {
        frame += 1;
        const w = canvas.width;
        const h = canvas.height;

        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, "#24133a");
        grad.addColorStop(0.55, "#151522");
        grad.addColorStop(1, "#3b1332");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Animated pulse rings
        const pulse = 90 + Math.sin(frame * 0.06) * 14;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2 - 25, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 59, 141, 0.45)";
        ctx.lineWidth = 4;
        ctx.stroke();

        // Product icon / emoji
        const prod = streamData && streamData.featured_product;
        const emoji = (prod && prod.image && !prod.image.startsWith("http") && !prod.image.startsWith("/"))
            ? prod.image
            : "🛍️";
        ctx.font = "86px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(emoji, w / 2, h / 2 - 25);

        // Title and featured price
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 30px Arial";
        ctx.fillText(streamData ? streamData.title : "What'sNow Live", w / 2, h / 2 + 105);

        ctx.fillStyle = "#ff8cbd";
        ctx.font = "bold 24px Arial";
        const subText = prod
            ? `${prod.name} • ${formatINR(prod.price)}`
            : "Live Interactive Shopping";
        ctx.fillText(subText, w / 2, h / 2 + 150);

        showcaseAnimFrame = requestAnimationFrame(drawFrame);
    };

    drawFrame();

    const media = canvas.captureStream ? canvas.captureStream(24) : null;
    if (media) {
        attachHostStream(media, "showcase");
        showToast("Interactive Showcase live stream started!", "success");
    } else {
        sendWS({ type: "broadcaster_ready", stream_mode: "showcase" });
    }
}

function attachHostStream(media, mode) {
    stopHostMediaTracks();
    localStream = media;

    const videoEl = document.getElementById("streamVideo");
    const fallback = document.getElementById("stageFallback");
    videoEl.srcObject = media;
    videoEl.muted = true;
    videoEl.style.display = "block";
    if (fallback) fallback.style.display = "none";

    document.getElementById("stopBroadcastBtn").style.display = "inline-block";
    document.getElementById("hostBroadcastState").textContent = `On Air (${mode})`;
    document.getElementById("hostBroadcastState").classList.add("on-air");

    sendWS({ type: "broadcaster_ready", stream_mode: mode });
}

function stopHostMediaTracks() {
    if (showcaseAnimFrame) {
        cancelAnimationFrame(showcaseAnimFrame);
        showcaseAnimFrame = null;
    }
    if (localStream) {
        localStream.getTracks().forEach((t) => t.stop());
        localStream = null;
    }
    Object.values(peerConnections).forEach((pc) => pc.close());
    peerConnections = {};
}

function stopBroadcast(silent = false) {
    stopHostMediaTracks();
    const videoEl = document.getElementById("streamVideo");
    const fallback = document.getElementById("stageFallback");
    if (videoEl) {
        videoEl.srcObject = null;
        videoEl.style.display = "none";
    }
    if (fallback) fallback.style.display = "flex";

    const stopBtn = document.getElementById("stopBroadcastBtn");
    const stateEl = document.getElementById("hostBroadcastState");
    if (stopBtn) stopBtn.style.display = "none";
    if (stateEl) {
        stateEl.textContent = "Off Air";
        stateEl.classList.remove("on-air");
    }

    if (!silent && isHost) {
        sendWS({ type: "broadcaster_stopped" });
        showToast("Live video feed stopped.", "info");
    }
}

async function createHostPeerOffer(viewerId) {
    if (!localStream) return;
    if (peerConnections[viewerId]) {
        peerConnections[viewerId].close();
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    peerConnections[viewerId] = pc;

    localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
    });

    pc.onicecandidate = (event) => {
        if (event.candidate) {
            sendWS({
                type: "rtc_ice_candidate",
                target_id: viewerId,
                candidate: event.candidate,
            });
        }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    sendWS({
        type: "rtc_offer",
        target_id: viewerId,
        sdp: pc.localDescription,
    });
}

function requestWebRTCOffer() {
    sendWS({ type: "rtc_join" });
}

async function handleViewerOffer(hostId, sdp) {
    if (viewerPeerConnection) {
        viewerPeerConnection.close();
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    viewerPeerConnection = pc;

    pc.ontrack = (event) => {
        const videoEl = document.getElementById("streamVideo");
        const fallback = document.getElementById("stageFallback");
        const muteBtn = document.getElementById("toggleMuteBtn");
        if (event.streams && event.streams[0]) {
            videoEl.srcObject = event.streams[0];
            videoEl.style.display = "block";
            if (fallback) fallback.style.display = "none";
            if (muteBtn) muteBtn.style.display = "inline-block";
            videoEl.play().catch(() => {});
        }
    };

    pc.onicecandidate = (event) => {
        if (event.candidate) {
            sendWS({
                type: "rtc_ice_candidate",
                target_id: hostId,
                candidate: event.candidate,
            });
        }
    };

    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sendWS({
        type: "rtc_answer",
        target_id: hostId,
        sdp: pc.localDescription,
    });
}

function clearRemoteVideo() {
    if (viewerPeerConnection) {
        viewerPeerConnection.close();
        viewerPeerConnection = null;
    }
    const videoEl = document.getElementById("streamVideo");
    const fallback = document.getElementById("stageFallback");
    const muteBtn = document.getElementById("toggleMuteBtn");
    if (videoEl && !isHost) {
        videoEl.srcObject = null;
        videoEl.style.display = "none";
    }
    if (fallback && !isHost) fallback.style.display = "flex";
    if (muteBtn) muteBtn.style.display = "none";
}

function toggleViewerAudio() {
    const videoEl = document.getElementById("streamVideo");
    const btn = document.getElementById("toggleMuteBtn");
    if (!videoEl || !btn) return;
    videoEl.muted = !videoEl.muted;
    btn.textContent = videoEl.muted ? "🔇 Unmute" : "🔊 Mute";
}

// ======================================
// HOST STUDIO MANAGEMENT
// ======================================

async function setupHostStudio() {
    const panel = document.getElementById("hostStudioPanel");
    if (!panel) return;
    panel.style.display = "block";

    const token = getToken();
    try {
        const [prodRes, aucRes] = await Promise.all([
            fetch(`${API_URL}/seller/products`, {
                headers: { Authorization: `Bearer ${token}` },
            }),
            fetch(`${API_URL}/auctions/my-auctions`, {
                headers: { Authorization: `Bearer ${token}` },
            }),
        ]);

        const prodData = await prodRes.json();
        const aucData = await aucRes.json();

        const prodSelect = document.getElementById("hostProductSelect");
        prodSelect.innerHTML = '<option value="">Select product...</option>';
        (prodData.products || []).forEach((p) => {
            const opt = document.createElement("option");
            opt.value = p.id;
            opt.textContent = `${p.name} (${formatINR(p.price)} • Stock ${p.stock})`;
            if (streamData && Number(streamData.featured_product_id) === Number(p.id)) {
                opt.selected = true;
            }
            prodSelect.appendChild(opt);
        });

        const aucSelect = document.getElementById("hostAuctionSelect");
        aucSelect.innerHTML = '<option value="">No linked auction</option>';
        (aucData.auctions || [])
            .filter((a) => a.status !== "Ended")
            .forEach((a) => {
                const opt = document.createElement("option");
                opt.value = a.id;
                opt.textContent = `#${a.id} ${a.product_name} (${formatINR(a.current_bid)})`;
                if (streamData && Number(streamData.auction_id) === Number(a.id)) {
                    opt.selected = true;
                }
                aucSelect.appendChild(opt);
            });
    } catch (error) {
        console.error("Host studio load error:", error);
    }
}

async function updateFeaturedItem() {
    const token = getToken();
    const productVal = document.getElementById("hostProductSelect").value;
    const auctionVal = document.getElementById("hostAuctionSelect").value;

    try {
        const response = await fetch(`${API_URL}/streams/${streamId}/feature-product`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
                product_id: productVal ? Number(productVal) : null,
                auction_id: auctionVal ? Number(auctionVal) : null,
            }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to update featured item");
        showToast("Spotlight updated for all viewers!", "success");
    } catch (error) {
        showToast(error.message, "error");
    }
}

async function endLiveStream() {
    if (!confirm("End this live stream for all viewers?")) return;
    stopBroadcast(true);
    const token = getToken();
    try {
        const response = await fetch(`${API_URL}/streams/${streamId}/end`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to end stream");
        showToast("Live stream ended.", "info");
    } catch (error) {
        showToast(error.message, "error");
    }
}

async function pinCustomMessage() {
    const input = document.getElementById("hostPinInput");
    const text = input ? input.value.trim() : "";
    await submitPinUpdate(text, null);
    if (input) input.value = "";
}

async function pinChatMessage(messageId, text) {
    await submitPinUpdate(text, messageId);
}

async function submitPinUpdate(pinnedMessage, messageId) {
    const token = getToken();
    try {
        const response = await fetch(`${API_URL}/streams/${streamId}/pin`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
                pinned_message: pinnedMessage,
                message_id: messageId,
            }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to pin message");
        showToast("Pinned notice updated!", "success");
    } catch (error) {
        showToast(error.message, "error");
    }
}

// ======================================
// VIEWER CHAT & REACTIONS
// ======================================

function renderPinnedMessage(text) {
    const banner = document.getElementById("pinnedBanner");
    const textEl = document.getElementById("pinnedBannerText");
    if (!banner || !textEl) return;

    if (!text) {
        banner.style.display = "none";
        textEl.textContent = "";
    } else {
        banner.style.display = "flex";
        textEl.textContent = text;
    }
}

function renderChatHistory(messages) {
    const container = document.getElementById("liveChatMessages");
    if (!container) return;
    container.innerHTML = "";
    if (!messages.length) {
        container.innerHTML = `<p class="muted-text" id="emptyChatHint">No messages yet. Say hello!</p>`;
        return;
    }
    messages.forEach(appendChatMessage);
}

function appendChatMessage(msg) {
    const container = document.getElementById("liveChatMessages");
    if (!container) return;

    const hint = document.getElementById("emptyChatHint");
    if (hint) hint.remove();

    const item = document.createElement("div");
    item.className = `chat-bubble type-${msg.message_type || "chat"}`;

    let badge = "";
    if (msg.sender_role === "seller") {
        badge = `<span class="chat-role-badge seller">HOST</span>`;
    } else if (msg.message_type === "question") {
        badge = `<span class="chat-role-badge question">❓ QUESTION</span>`;
    } else if (msg.message_type === "bid") {
        badge = `<span class="chat-role-badge bid">🔨 BID</span>`;
    }

    const pinBtn =
        isHost && msg.id
            ? `<button type="button" class="pin-msg-btn" title="Pin message" onclick="pinChatMessage(${msg.id}, '${escapeHTML(msg.sender_name + ": " + msg.message).replace(/'/g, "\\'")}')">📌</button>`
            : "";

    item.innerHTML = `
        <div class="chat-bubble-top">
            <div>
                ${badge}
                <strong>${escapeHTML(msg.sender_name || "User")}</strong>
            </div>
            ${pinBtn}
        </div>
        <p>${escapeHTML(msg.message)}</p>
    `;

    container.appendChild(item);
    container.scrollTop = container.scrollHeight;
}

async function handleChatSubmit(event) {
    event.preventDefault();
    const input = document.getElementById("liveChatInput");
    const questionToggle = document.getElementById("askQuestionToggle");
    const text = input.value.trim();
    if (!text) return;

    const token = getToken();
    if (!token) {
        showToast("Please login to chat in the live room.", "warning");
        setTimeout(() => {
            window.location.href = "/login.html";
        }, 1200);
        return;
    }

    const msgType = questionToggle && questionToggle.checked ? "question" : "chat";

    if (streamWS && streamWS.readyState === WebSocket.OPEN) {
        sendWS({ type: "chat", message: text, message_type: msgType });
        input.value = "";
        if (questionToggle) questionToggle.checked = false;
        return;
    }

    try {
        const response = await fetch(`${API_URL}/streams/${streamId}/messages`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ message: text, message_type: msgType }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Failed to send message");
        input.value = "";
        if (questionToggle) questionToggle.checked = false;
    } catch (error) {
        showToast(error.message, "error");
    }
}

function sendReaction(emoji) {
    if (streamWS && streamWS.readyState === WebSocket.OPEN) {
        sendWS({ type: "reaction", emoji });
    } else {
        spawnFloatingReaction(emoji);
    }
}

function spawnFloatingReaction(emoji) {
    reactionCount += 1;
    const counter = document.getElementById("reactionTotal");
    if (counter) {
        counter.textContent = `${reactionCount} reaction${reactionCount === 1 ? "" : "s"}`;
    }

    const layer = document.getElementById("floatingReactions");
    if (!layer) return;

    const el = document.createElement("span");
    el.className = "floating-emoji";
    el.textContent = emoji;
    el.style.left = `${15 + Math.random() * 70}%`;
    layer.appendChild(el);

    setTimeout(() => el.remove(), 2200);
}
