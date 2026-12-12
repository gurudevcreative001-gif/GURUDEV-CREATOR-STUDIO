# Security Specification — gurudev_designs

## 1. Data Invariants
1. **Customer PII & File Isolation**: Raw mobile numbers, design text, reference photos, logos, payment screenshots, UTR numbers, and Razorpay IDs/signatures reside exclusively in `/orders/{orderDocId}` and are readable only by verified admins (`isAdmin()`). Unauthenticated or non-admin users can never `get` or `list` `/orders`.
2. **Sanitized Real-Time Tracking & Indexes**:
   - `/order_tracking/{trackingKey}` stores strictly basic tracking info (`orderId`, `phoneKey`, `customerName`, `maskedMobile`, `serviceName`, `serviceCategory`, `servicePrice`, `discountAmount`, `finalAmount`, `designSize`, `language`, `requirements`, `paymentStatus`, `status`, `deliveryStatus`, `createdAt`, `updatedAt`) with `allow list: if false`.
   - `/order_id_indexes/{orderIdKey}` maps SHA-256(`gd-order-v1:${cleanOrderId}`) to sanitized order `trackingKey` (`allow list: if false`, zero PII). Lookups pass through rate-limited `POST /api/orders/lookup-id` before attaching real-time Firestore `onSnapshot` listeners.
   - `/phone_indexes/{phoneKey}` maps SHA-256(`gd-phone-v1:${mobileLast10}`) to an array of `trackingKeys` (append-only for customers, `allow list: if false`, zero PII).
3. **Server-Verified Razorpay & Manual Payment Separation**:
   - Manual `Scan & Pay QR` and `UPI Payment` orders are strictly locked to `paymentStatus == 'PAYMENT VERIFICATION PENDING'` and `status == 'Pending'` on creation; only Admin can mark them verified.
   - `Razorpay` orders require server-side HMAC-SHA256 signature verification AND Razorpay Payments API `captured` confirmation (`/api/payments/razorpay/verify`) plus well-formed `razorpayOrderId`, `razorpayPaymentId`, and 64-char hex `razorpaySignature` before being recorded (`status == 'In Progress'`).
4. **Admin Role Enforcement**: Only Google-authenticated users with `email_verified == true` matching the bootstrapped admin email or present in `/admins/{uid}` can modify services, prices, gallery items, website settings, or advance/verify orders.
5. **Strict Schema & Size Bounds**: Every collection enforces `hasAll` + `hasOnly`, string bounds, numeric ranges, array size caps, and server timestamps (`request.time`).

## 2. Abuse & Tamper Cases (All Blocked)
1. **Unauthenticated Order List Scrape**: `getDocs(collection(db, 'orders'))` -> DENIED.
2. **Unauthenticated Tracking / Phone Index Enumeration**: `getDocs(collection(db, 'order_tracking'))` or `getDocs(collection(db, 'phone_indexes'))` -> DENIED (`allow list: if false`).
3. **Shadow Field Injection on Order Create**: Extra ghost field -> DENIED (`hasOnly`).
4. **Fake Payment Status on QR/UPI Order Create**: Creating `Scan & Pay QR` order with `paymentStatus: 'PAYMENT VERIFIED'` -> DENIED.
5. **Phone Index Overwrite / Wipe**: Non-admin attempting to remove existing `trackingKeys` in `/phone_indexes/{phoneKey}` -> DENIED (`hasAll(existing().trackingKeys)`).
6. **Client Timestamp Forgery**: `createdAt != request.time` -> DENIED.
7. **Unauthorized Price Manipulation**: Non-admin updating `/services/{id}` -> DENIED.
8. **Razorpay Secret Exposure**: `RAZORPAY_KEY_SECRET` never exists in `VITE_*` or client bundle; lives exclusively in server `process.env`.
9. **Unauthorized Wallet Balance Credit**: Non-admin creating or updating `/wallets/{walletKey}` directly -> DENIED (`isAdmin()` required for all writes).
10. **Auto-Approved Add Funds Submission**: Customer creating `/addFundsRequests/{id}` or `/walletTransactions/{txKey}` with `status: 'Approved'` -> DENIED (`status == 'Pending'` strictly enforced on create).
11. **Duplicate UTR Credit / Re-Approval**: Approving an already `'Approved'` or `'Rejected'` request (`existing().status == 'Pending'`) or reusing a credited `utrKey` in `/utrLocks/{utrKey}` -> DENIED (immutable lock + terminal state locking).
12. **Customer PII Enumeration on Add Funds Requests**: Non-admin calling `get` or `list` on `/addFundsRequests` -> DENIED (`allow get, list: if isAdmin()`).

