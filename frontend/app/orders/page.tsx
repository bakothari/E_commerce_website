"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Package, Truck, Phone, CircleAlert, CircleCheck, Loader2, X } from "lucide-react";
import { api } from "../../lib/checkout";
import "./orders.css";

type ApiError = Error & { status?: number };

type OrderItem = { name: string; image?: string; price: number; quantity: number };

type DeliveryInfo = {
    status: string;
    otp: string | null;
    deliveredAt: string | null;
    partner: { name: string; phone: string; vehicleType: string; vehicleNumber: string } | null;
};

type MyOrder = {
    _id: string;
    orderNumber: string;
    createdAt: string;
    paymentMethod: string;
    paymentStatus: string;
    orderStatus: string;
    items: OrderItem[];
    bill: { subtotal: number; deliveryFee: number; tax: number; total: number };
    address: { name: string; phone: string; line1: string; city: string; state: string; pincode: string };
    delivery: DeliveryInfo | null;

    // cancel / return
    canCancel: boolean;
    canReturn: boolean;
    returnDeadline: string | null;
    cancel?: { reason: string; comment?: string; at: string };
    refund?: { status: string; amount: number; error?: string };
    returnRequest?: { status: string; reason: string; requestedAt: string; adminNote?: string };
};

const money = (n?: number) =>
    `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const when = (d?: string | null) => (d ? new Date(d).toLocaleString("en-IN") : "");
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-IN") : "");

const METHODS: Record<string, string> = {
    cod: "Cash on Delivery",
    upi: "UPI",
    card: "Card",
    netbanking: "Net banking",
};

const DELIVERY_STEPS = ["ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED"];

const STEP_LABEL: Record<string, string> = {
    ASSIGNED: "Partner assigned",
    PICKED_UP: "Picked up",
    OUT_FOR_DELIVERY: "Out for delivery",
    DELIVERED: "Delivered",
};

const CANCEL_REASONS = [
    "Ordered by mistake",
    "Found a better price",
    "Want to change the address or items",
    "Delivery is taking too long",
    "Other",
];

const RETURN_REASONS = [
    "Item is damaged",
    "Wrong item received",
    "Quality is not good",
    "Item is missing from the order",
    "Other",
];

// the colored label at the top right of an order
const getBadge = (o: MyOrder): { text: string; kind: "ok" | "wait" | "bad" } => {
    if (o.orderStatus === "cancelled") return { text: "Cancelled", kind: "bad" };

    const r = o.returnRequest?.status;
    if (r === "REQUESTED") return { text: "Return requested", kind: "wait" };
    if (r === "APPROVED") return { text: "Return approved", kind: "ok" };
    if (r === "REJECTED") return { text: "Return rejected", kind: "bad" };

    if (o.paymentStatus === "paid") return { text: "Paid", kind: "ok" };
    if (o.paymentMethod === "cod") return { text: "Pay on delivery", kind: "wait" };
    return { text: "Payment pending", kind: "wait" };
};

// what happened to the money
const refundText = (o: MyOrder): string => {
    const f = o.refund;
    if (!f) return "";

    if (f.status === "PROCESSED") {
        return `Refund of ${money(f.amount)} is started. It reaches your original payment method in 5 to 7 working days.`;
    }
    if (f.status === "MANUAL_REQUIRED") {
        return `Our team will give you the refund of ${money(f.amount)}.`;
    }
    return `We could not start your refund of ${money(f.amount)} automatically. Our team will process it and contact you.`;
};

type Dialog = { type: "cancel" | "return"; order: MyOrder } | null;

export default function MyOrdersPage() {
    const router = useRouter();

    const [loading, setLoading] = useState(true);
    const [orders, setOrders] = useState<MyOrder[]>([]);
    const [returnDays, setReturnDays] = useState(7);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    // the cancel / return window
    const [dialog, setDialog] = useState<Dialog>(null);
    const [reason, setReason] = useState("");
    const [comment, setComment] = useState("");
    const [busy, setBusy] = useState(false);
    const [dialogError, setDialogError] = useState("");

    const handleError = (err: ApiError) => {
        if (err.status === 401) {
            router.push("/login");        // change to your customer login page
            return true;
        }
        return false;
    };

    const load = async () => {
        try {
            const data: { orders: MyOrder[]; returnWindowDays?: number } = await api("/order/my");
            setOrders(data.orders);
            setReturnDays(data.returnWindowDays || 7);
        }
        catch (err) {
            const apiErr = err as ApiError;
            if (!handleError(apiErr)) setError(apiErr.message);
        }
        finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!localStorage.getItem("token")) {
            router.push("/login");        // change to your customer login page
            return;
        }

        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const openDialog = (type: "cancel" | "return", order: MyOrder) => {
        setDialog({ type, order });
        setReason("");
        setComment("");
        setDialogError("");
        setNotice("");
    };

    const closeDialog = () => {
        if (busy) return;
        setDialog(null);
    };

    const submitDialog = async () => {
        if (!dialog) return;

        if (!reason) {
            setDialogError("Please choose a reason");
            return;
        }

        try {
            setBusy(true);
            setDialogError("");

            const data: { message: string } = await api(
                `/order/${dialog.order._id}/${dialog.type}`,
                { method: "POST", body: { reason, comment } }
            );

            setDialog(null);
            setNotice(data.message);
            await load();
        }
        catch (err) {
            const apiErr = err as ApiError;
            if (!handleError(apiErr)) setDialogError(apiErr.message);
        }
        finally {
            setBusy(false);
        }
    };

    if (loading) {
        return (
            <div className="mo-page">
                <p className="mo-center"><Loader2 size={20} className="mo-spin" /> Loading your orders...</p>
            </div>
        );
    }

    return (
        <div className="mo-page">
            <h1 className="mo-title">My orders</h1>

            {notice && <p className="mo-notice"><CircleCheck size={15} /> {notice}</p>}
            {error && <p className="mo-error"><CircleAlert size={14} /> {error}</p>}

            {!error && orders.length === 0 && (
                <div className="mo-empty">
                    <Package size={40} />
                    <p>You have not placed any order yet.</p>
                    <Link href="/" className="mo-btn">Start shopping</Link>
                </div>
            )}

            {orders.map((o) => {
                const d = o.delivery;
                const cancelled = o.orderStatus === "cancelled";
                const badge = getBadge(o);
                const stepIndex = d ? DELIVERY_STEPS.indexOf(d.status) : -1;

                return (
                    <section className="mo-card" key={o._id}>

                        <div className="mo-head">
                            <div>
                                <strong>{o.orderNumber}</strong>
                                <span>{when(o.createdAt)}</span>
                            </div>
                            <em className={`mo-badge ${badge.kind}`}>{badge.text}</em>
                        </div>

                        {/* items */}
                        <div className="mo-items">
                            {o.items.map((item, i) => (
                                <div className="mo-item" key={i}>
                                    {item.image ? <img src={item.image} alt={item.name} /> : <span className="mo-noimg" />}
                                    <span className="mo-item-name">{item.name} <em>× {item.quantity}</em></span>
                                    <span>{money(item.price * item.quantity)}</span>
                                </div>
                            ))}
                        </div>

                        {/* cancelled: why, and what happens to the money */}
                        {cancelled && (
                            <div className="mo-info bad">
                                <strong>Order cancelled{o.cancel?.at ? ` on ${day(o.cancel.at)}` : ""}</strong>
                                {o.cancel?.reason && <p>Reason: {o.cancel.reason}</p>}
                                {o.refund && <p>{refundText(o)}</p>}
                            </div>
                        )}

                        {/* delivery */}
                        {!cancelled && (
                            <div className="mo-delivery">
                                <h3><Truck size={17} /> Delivery</h3>

                                {!d || d.status === "PENDING" ? (
                                    <p className="mo-hint">
                                        {o.paymentStatus === "paid" || o.paymentMethod === "cod"
                                            ? "We are finding a delivery partner for your order."
                                            : "Delivery starts after your payment is confirmed."}
                                    </p>
                                ) : (
                                    <>
                                        <ol className="mo-steps">
                                            {DELIVERY_STEPS.map((s, i) => (
                                                <li key={s} className={i <= stepIndex ? "done" : ""}>
                                                    {STEP_LABEL[s]}
                                                </li>
                                            ))}
                                        </ol>

                                        {d.partner && d.status !== "DELIVERED" && (
                                            <div className="mo-partner">
                                                <span>
                                                    <strong>{d.partner.name || "Delivery partner"}</strong>
                                                    {d.partner.vehicleType && (
                                                        <> · {d.partner.vehicleType} {d.partner.vehicleNumber}</>
                                                    )}
                                                </span>
                                                {d.partner.phone && (
                                                    <a href={`tel:${d.partner.phone}`}>
                                                        <Phone size={15} /> {d.partner.phone}
                                                    </a>
                                                )}
                                            </div>
                                        )}

                                        {d.otp && (
                                            <p className="mo-otp">
                                                Delivery code: <strong>{d.otp}</strong>
                                                <span>Tell this code to the partner when your order arrives.</span>
                                            </p>
                                        )}

                                        {d.status === "DELIVERED" && d.deliveredAt && (
                                            <p className="mo-hint">Delivered on {when(d.deliveredAt)}</p>
                                        )}
                                    </>
                                )}
                            </div>
                        )}

                        {/* return request status */}
                        {o.returnRequest?.status && (
                            <div className={`mo-info ${o.returnRequest.status === "REJECTED" ? "bad" : o.returnRequest.status === "APPROVED" ? "ok" : "wait"}`}>
                                <strong>
                                    {o.returnRequest.status === "REQUESTED" && "Return requested"}
                                    {o.returnRequest.status === "APPROVED" && "Return approved"}
                                    {o.returnRequest.status === "REJECTED" && "Return rejected"}
                                </strong>
                                <p>Reason: {o.returnRequest.reason}</p>
                                {o.returnRequest.adminNote && <p>Note from us: {o.returnRequest.adminNote}</p>}
                                {o.returnRequest.status === "APPROVED" && o.refund && <p>{refundText(o)}</p>}
                                {o.returnRequest.status === "REQUESTED" && (
                                    <p>We are checking your request. You will see the answer here.</p>
                                )}
                            </div>
                        )}

                        {/* bill + address */}
                        <div className="mo-foot">
                            <div>
                                <span>Deliver to</span>
                                <p>{o.address.name}, {o.address.line1}, {o.address.city}, {o.address.state} - {o.address.pincode}</p>
                                <p>Phone: {o.address.phone}</p>
                            </div>
                            <div className="mo-total">
                                <span>{METHODS[o.paymentMethod] || o.paymentMethod}</span>
                                <strong>{money(o.bill.total)}</strong>
                            </div>
                        </div>

                        {/* cancel / return buttons */}
                        {(o.canCancel || o.canReturn) && (
                            <div className="mo-actions">
                                {o.canCancel && (
                                    <button type="button" className="mo-btn-outline danger" onClick={() => openDialog("cancel", o)}>
                                        Cancel order
                                    </button>
                                )}
                                {o.canReturn && (
                                    <>
                                        <button type="button" className="mo-btn-outline" onClick={() => openDialog("return", o)}>
                                            Return order
                                        </button>
                                        {o.returnDeadline && (
                                            <span className="mo-hint">Return until {day(o.returnDeadline)}</span>
                                        )}
                                    </>
                                )}
                            </div>
                        )}
                    </section>
                );
            })}

            {/* ---------- cancel / return window ---------- */}
            {dialog && (
                <div className="mo-overlay" onClick={closeDialog}>
                    <div className="mo-modal" onClick={(e) => e.stopPropagation()}>

                        <div className="mo-modal-head">
                            <h2>{dialog.type === "cancel" ? "Cancel this order?" : "Return this order"}</h2>
                            <button type="button" className="mo-x" onClick={closeDialog} aria-label="Close">
                                <X size={18} />
                            </button>
                        </div>

                        <p className="mo-hint">
                            {dialog.order.orderNumber} · {money(dialog.order.bill.total)}
                        </p>

                        {dialog.type === "cancel" ? (
                            <p className="mo-hint">
                                {dialog.order.paymentStatus === "paid" && dialog.order.paymentMethod !== "cod"
                                    ? "You paid online, so the full amount is refunded to your payment method."
                                    : "You can cancel until the delivery partner picks up your order."}
                            </p>
                        ) : (
                            <p className="mo-hint">
                                You can return an order within {returnDays} days of delivery. We check your request
                                and tell you the answer here.
                            </p>
                        )}

                        <label className="mo-label">Reason</label>
                        <div className="mo-reasons">
                            {(dialog.type === "cancel" ? CANCEL_REASONS : RETURN_REASONS).map((r) => (
                                <label key={r} className={`mo-reason ${reason === r ? "selected" : ""}`}>
                                    <input
                                        type="radio"
                                        name="reason"
                                        checked={reason === r}
                                        onChange={() => { setReason(r); setDialogError(""); }}
                                    />
                                    {r}
                                </label>
                            ))}
                        </div>

                        <label className="mo-label">More details (optional)</label>
                        <textarea
                            rows={3}
                            maxLength={300}
                            placeholder="Tell us more..."
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                        />

                        {dialogError && <p className="mo-error"><CircleAlert size={14} /> {dialogError}</p>}

                        <div className="mo-modal-actions">
                            <button type="button" className="mo-btn-outline" onClick={closeDialog} disabled={busy}>
                                Keep my order
                            </button>
                            <button
                                type="button"
                                className={`mo-btn-fill ${dialog.type === "cancel" ? "danger" : ""}`}
                                onClick={submitDialog}
                                disabled={busy}
                            >
                                {busy
                                    ? "Please wait..."
                                    : dialog.type === "cancel"
                                        ? "Yes, cancel order"
                                        : "Send return request"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}