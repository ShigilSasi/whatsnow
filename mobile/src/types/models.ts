export type UserRole = 'buyer' | 'seller' | 'admin';
export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  approval_status?: ApprovalStatus;
  requested_role?: UserRole;
}

export interface Product {
  id: number;
  name: string;
  price: number;
  category: string;
  description: string;
  image: string;
  stock: number;
  seller_id?: number;
  seller_name?: string;
}

export interface Auction {
  id: number;
  product_id: number;
  seller_id: number;
  starting_price: number;
  current_bid: number;
  starts_at: string;
  ends_at: string;
  status: 'Scheduled' | 'Active' | 'Ended';
  winner_id?: number | null;
  winner_name?: string | null;
  product_name?: string;
  product_image?: string;
  category?: string;
  seller_name?: string;
  bid_count?: number;
  claimed_order_id?: number | null;
}

export interface StreamMessage {
  id: number;
  stream_id: number;
  user_id?: number | null;
  sender_name: string;
  sender_role: string;
  message: string;
  message_type: 'chat' | 'question' | 'system';
  is_pinned?: boolean;
  created_at?: string;
}

export interface LiveStream {
  id: number;
  seller_id: number;
  seller_name: string;
  title: string;
  description: string;
  category: string;
  thumbnail: string;
  featured_product_id?: number | null;
  auction_id?: number | null;
  status: 'Live' | 'Scheduled' | 'Ended';
  viewer_count: number;
  peak_viewers: number;
  pinned_message?: string;
  stream_mode: 'camera' | 'screen' | 'showcase';
  started_at?: string | null;
  ended_at?: string | null;
  featured_product?: Product | null;
  auction?: Auction | null;
  messages?: StreamMessage[];
}

export interface OrderItemSummary {
  product_id: number;
  product_name?: string;
  quantity: number;
  price: number;
}

export interface Order {
  id: number;
  buyer_id: number;
  customer_name?: string;
  phone: string;
  address: string;
  city: string;
  pincode: string;
  total_amount: number;
  status: string;
  payment_method?: string;
  payment_status?: string;
  transaction_ref?: string | null;
  tracking_number?: string | null;
  carrier?: string | null;
  created_at: string;
  items?: OrderItemSummary[];
}

export type PaymentMethod = 'UPI' | 'Card' | 'Wallet' | 'COD';

export interface TransactionRecord {
  id: number;
  txn_ref: string;
  order_id?: number | null;
  buyer_id?: number | null;
  seller_id?: number | null;
  buyer_name?: string | null;
  seller_name?: string | null;
  txn_type: 'order_payment' | 'auction_payment' | 'seller_withdrawal';
  payment_method: string;
  payment_status: string;
  gross_amount: number;
  platform_fee: number;
  seller_net_amount: number;
  notes?: string;
  created_at: string;
}

export interface SellerPayoutSummary {
  total_earned: number;
  pending_cod_balance: number;
  total_fees_paid: number;
  total_withdrawn: number;
  available_balance: number;
}

export interface BuyerBid {
  bid_id: number;
  my_bid_amount: number;
  bid_created_at: string;
  auction_id: number;
  current_bid: number;
  auction_status: string;
  ends_at: string;
  winner_id?: number | null;
  product_name: string;
  product_image: string;
  category: string;
  seller_name: string;
}

export interface SellerApplication {
  id: number;
  user_id: number;
  categories: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  created_at: string;
  applicant_name?: string;
  applicant_email?: string;
}

export interface ApprovalRequest {
  id: number;
  user_id: number;
  requested_role: UserRole;
  request_type: 'account_signup' | 'role_upgrade' | string;
  categories: string;
  notes: string;
  status: ApprovalStatus;
  created_at: string;
  applicant_name?: string;
  applicant_email?: string;
  current_role?: UserRole;
  user_approval_status?: ApprovalStatus;
  reviewed_by_name?: string | null;
}

export interface DirectoryUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  approval_status: ApprovalStatus;
  requested_role?: UserRole | null;
  created_at?: string;
}

export interface AdminDashboardData {
  kpis: {
    total_gmv: number;
    avg_order_value?: number;
    platform_commission_estimate: number;
    paid_gmv?: number;
    pending_cod_gmv?: number;
    platform_commission_collected?: number;
    transactions_count?: number;
    orders_count: number;
    total_products_count?: number;
    active_streams_count: number;
    live_viewers_count: number;
    scheduled_streams_count: number;
    active_auctions_count: number;
    ended_auctions_count?: number;
    total_auctions_count?: number;
    total_bids_count: number;
    total_buyers: number;
    total_sellers: number;
    total_admins?: number;
    pending_users_count?: number;
    pending_approvals_count?: number;
    pending_buyers_count?: number;
    pending_sellers_count?: number;
    pending_admins_count?: number;
    total_users: number;
  };
  charts: {
    revenue_by_category: Array<{ category: string; revenue: number; orders_count: number }>;
    daily_gmv: Array<{ day: string; gmv: number; orders_count: number }>;
    auction_status_breakdown: Array<{ status: string; count: number }>;
    payment_method_breakdown?: Array<{ payment_method: string; count: number; volume: number }>;
    order_status_breakdown?: Array<{ status: string; count: number; total: number }>;
    top_sellers?: Array<{ id: number; name: string; orders_count: number; revenue: number }>;
    user_breakdown: Array<{ role: string; count: number }>;
  };
  live_streams: Array<{
    id: number;
    title: string;
    category: string;
    status: string;
    viewer_count: number;
    peak_viewers: number;
    stream_mode: string;
    started_at?: string | null;
    seller_name: string;
  }>;
  recent_orders: Array<{
    id: number;
    customer_name: string;
    total_amount: number;
    status: string;
    created_at: string;
  }>;
  recent_transactions?: TransactionRecord[];
  seller_applications: SellerApplication[];
  approval_requests?: ApprovalRequest[];
  users_directory?: DirectoryUser[];
}
