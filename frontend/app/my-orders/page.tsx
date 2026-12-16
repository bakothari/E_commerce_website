"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Package, Truck, Phone, CircleAlert, Loader2 } from "lucide-react";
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
};

const money = (n?: number) =>
    `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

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

export default function MyOrdersPage() {
    const router = useRouter();

    const [loading, setLoading] = useState(true);
    const [orders, setOrders] = useState<MyOrder[]>([]);
    const [error, setError] = useState("");

    useEffect(() => {
        const load = async () => {
            if (!localStorage.getItem("token")) {
                router.push("/login");        // change to your customer login page
                return;
            }

            try {
                const data: { orders: MyOrder[] } = await api("/order/my");
                setOrders(data.orders);
            }
            catch (err) {
                const apiErr = err as ApiError;
                if (apiErr.status === 401) {
                    router.push("/login");
                    return;
                }
                setError(apiErr.message);
            }
            finally {
                setLoading(false);
            }
        };

        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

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
                const cancelled = o.orderStatus === "cancelled" || d?.status === "CANCELLED";
                const stepIndex = d ? DELIVERY_STEPS.indexOf(d.status) : -1;

                return (
                    <section className="mo-card" key={o._id}>

                        <div className="mo-head">
                            <div>
                                <strong>{o.orderNumber}</strong>
                                <span>{new Date(o.createdAt).toLocaleString("en-IN")}</span>
                            </div>
                            <em className={`mo-badge ${cancelled ? "bad" : o.paymentStatus === "paid" ? "ok" : "wait"}`}>
                                {cancelled
                                    ? "Cancelled"
                                    : o.paymentStatus === "paid"
                                        ? "Paid"
                                        : "Payment pending"}
                            </em>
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
                                            <p className="mo-hint">
                                                Delivered on {new Date(d.deliveredAt).toLocaleString("en-IN")}
                                            </p>
                                        )}
                                    </>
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
                    </section>
                );
            })}
        </div>
    );
}