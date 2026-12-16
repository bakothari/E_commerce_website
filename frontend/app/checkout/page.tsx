"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    MapPin,
    CreditCard,
    Receipt,
    Plus,
    Trash2,
    Banknote,
    Smartphone,
    Landmark,
    CircleCheck,
    CircleAlert,
    Loader2,
} from "lucide-react";
import { api } from "../../lib/checkout";
import { placeAndPay } from "../../lib/Razorpay";
import "./checkout.css";

// ---------- types ----------
type ApiError = Error & { status?: number };

type Address = {
    _id: string;
    name: string;
    phone: string;
    line1: string;
    city: string;
    state: string;
    pincode: string;
    type: string;
    isDefault?: boolean;
};

// what the cart / Buy now saves with startCheckout()
type CheckoutItem = { product: string; variantId?: string; quantity: number };
type CheckoutData = { source: string; items: CheckoutItem[] };

// what POST /order/preview sends back
type PreviewItem = { product: string; name: string; quantity: number; total: number };
type Bill = {
    subtotal: number;
    deliveryFee: number;
    tax: number;
    taxPercent: number;
    freeDeliveryAbove: number;
    total: number;
};
type Preview = { items: PreviewItem[]; bill: Bill };

// what POST /order/place (or /payment/verify) sends back
type PlacedOrder = {
    orderNumber: string;
    paymentMethod: string;
    paymentStatus: string;
    bill: { total: number };
    address: Address;
};

const PAYMENT_METHODS = [
    { id: "cod", label: "Cash on Delivery", hint: "Pay when your order arrives", icon: Banknote },
    { id: "upi", label: "UPI", hint: "Google Pay, PhonePe, Paytm and more", icon: Smartphone },
    { id: "card", label: "Credit / Debit card", hint: "Visa, Mastercard, RuPay", icon: CreditCard },
    { id: "netbanking", label: "Net banking", hint: "All major banks", icon: Landmark },
];

const emptyAddress = {
    name: "",
    phone: "",
    line1: "",
    city: "",
    state: "",
    pincode: "",
    type: "home",
};

const money = (n?: number) =>
    `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// TODO: clear YOUR cart here after an order that came from the cart.
// If your cart is saved in the browser under another key, change "cart".
// If your cart is saved in the backend, call your "clear cart" API here instead.
const clearCart = () => {
    localStorage.removeItem("cart");
    window.dispatchEvent(new Event("cart-change")); // updates the Navbar badge
};

export default function CheckoutPage() {
    const router = useRouter();

    const [loading, setLoading] = useState(true);
    const [checkout, setCheckout] = useState<CheckoutData | null>(null);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [addresses, setAddresses] = useState<Address[]>([]);
    const [maxAddresses, setMaxAddresses] = useState(3);
    const [addressId, setAddressId] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("cod");

    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState(emptyAddress);
    const [formError, setFormError] = useState("");
    const [savingAddress, setSavingAddress] = useState(false);

    const [placing, setPlacing] = useState(false);
    const [error, setError] = useState("");
    const [order, setOrder] = useState<PlacedOrder | null>(null);

    // the order that is already saved but not paid yet (customer closed the payment window)
    const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);

    // a failed request: not logged in -> login page, otherwise show the message
    const handleError = (err: ApiError) => {
        if (err.status === 401) {
            router.push("/login");     // change to your customer login page
            return;
        }
        setError(err.message);
    };

    const loadAddresses = async (selectId?: string) => {
        const data: { addresses: Address[]; maxAddresses?: number } = await api("/address/getall");
        setAddresses(data.addresses);
        setMaxAddresses(data.maxAddresses || 3);

        const chosen =
            data.addresses.find((a) => a._id === selectId) ||
            data.addresses.find((a) => a.isDefault) ||
            data.addresses[0];

        setAddressId(chosen ? chosen._id : "");
        setShowForm(data.addresses.length === 0);
    };

    useEffect(() => {
        const start = async () => {
            if (!localStorage.getItem("token")) {
                router.push("/login");           // change to your customer login page
                return;
            }

            let saved: CheckoutData | null = null;
            try {
                saved = JSON.parse(sessionStorage.getItem("checkout") ?? "null");
            }
            catch { /* nothing saved */ }

            if (!saved || !Array.isArray(saved.items) || saved.items.length === 0) {
                setLoading(false);
                return;
            }

            setCheckout(saved);

            try {
                const [previewData] = await Promise.all([
                    api("/order/preview", { method: "POST", body: { items: saved.items } }),
                    loadAddresses(),
                ]);
                setPreview(previewData);
            }
            catch (err) {
                handleError(err as ApiError);
            }
            finally {
                setLoading(false);
            }
        };

        start();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleFormChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setForm({ ...form, [e.target.name]: e.target.value });
        setFormError("");
    };

    const saveAddress = async (e: FormEvent) => {
        e.preventDefault();

        if (!form.name.trim()) return setFormError("Name is required");
        if (!/^[0-9]{10}$/.test(form.phone)) return setFormError("Phone number must be 10 digits");
        if (!form.line1.trim()) return setFormError("Address is required");
        if (!form.city.trim()) return setFormError("City is required");
        if (!form.state.trim()) return setFormError("State is required");
        if (!/^[0-9]{6}$/.test(form.pincode)) return setFormError("Pincode must be 6 digits");

        try {
            setSavingAddress(true);
            const data: { address: Address } = await api("/address/create", { method: "POST", body: form });
            setForm(emptyAddress);
            await loadAddresses(data.address._id);
            setPendingOrderId(null);
            setShowForm(false);
        }
        catch (err) {
            const apiErr = err as ApiError;
            setFormError(apiErr.message);
            if (apiErr.status === 401) handleError(apiErr);
        }
        finally {
            setSavingAddress(false);
        }
    };

    const deleteAddress = async (id: string) => {
        try {
            await api(`/address/delete/${id}`, { method: "DELETE" });
            await loadAddresses(id === addressId ? "" : addressId);
            setPendingOrderId(null);
        }
        catch (err) {
            handleError(err as ApiError);
        }
    };

    const placeOrder = async () => {
        if (!checkout) return;

        if (!addressId) {
            setError("Please choose a delivery address");
            return;
        }

        try {
            setPlacing(true);
            setError("");

            // COD  -> saves the order
            // UPI / card / net banking -> saves the order, then opens the Razorpay window
            const result = await placeAndPay({
                items: checkout.items,
                addressId,
                paymentMethod,
                source: checkout.source,
                pendingOrderId,
            });

            if (result.status === "cancelled") {
                // the order is saved; clicking Pay again uses the SAME order
                setPendingOrderId(result.orderId || null);
                setError("Payment was not completed. Click Pay to try again.");
                return;
            }

            setPendingOrderId(null);
            sessionStorage.removeItem("checkout");
            if (checkout.source === "cart") clearCart();

            setOrder(result.order);
        }
        catch (err) {
            handleError(err as ApiError);
        }
        finally {
            setPlacing(false);
        }
    };

    const bill = preview?.bill;
    const online = paymentMethod !== "cod";
    const methodLabel = PAYMENT_METHODS.find((m) => m.id === paymentMethod)?.label;

    // ---------- order placed ----------
    if (order) {
        return (
            <div className="co-page">
                <div className="co-done">
                    <span className="co-done-icon"><CircleCheck size={42} /></span>
                    <h1>Order placed</h1>
                    <p>
                        Your order number is <strong>{order.orderNumber}</strong>
                    </p>

                    <div className="co-done-box">
                        <div><span>Total</span><strong>{money(order.bill.total)}</strong></div>
                        <div>
                            <span>Payment</span>
                            <strong>
                                {PAYMENT_METHODS.find((m) => m.id === order.paymentMethod)?.label}
                                {" · "}
                                {order.paymentStatus === "paid" ? "Paid" : "Payment pending"}
                            </strong>
                        </div>
                        <div>
                            <span>Deliver to</span>
                            <strong>
                                {order.address.name}, {order.address.line1}, {order.address.city} - {order.address.pincode}
                            </strong>
                        </div>
                    </div>

                    <Link href="/" className="co-btn">Continue shopping</Link>
                </div>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="co-page">
                <p className="co-center"><Loader2 size={20} className="co-spin" /> Loading your checkout...</p>
            </div>
        );
    }

    if (!checkout) {
        return (
            <div className="co-page">
                <div className="co-done">
                    <h1>Nothing to check out</h1>
                    <p>Add something to your cart, or use Buy now on a product.</p>
                    <Link href="/" className="co-btn">Go shopping</Link>
                </div>
            </div>
        );
    }

    return (
        <div className="co-page">
            <h1 className="co-title">Checkout</h1>

            <div className="co-layout">

                {/* ================= left side ================= */}
                <div className="co-main">

                    {/* ---------- 1. delivery address ---------- */}
                    <section className="co-card">
                        <h2><MapPin size={20} /> 1. Delivery address</h2>

                        <div className="co-address-list">
                            {addresses.map((a) => (
                                <label
                                    key={a._id}
                                    className={`co-option ${addressId === a._id ? "selected" : ""}`}
                                >
                                    <input
                                        type="radio"
                                        name="address"
                                        checked={addressId === a._id}
                                        onChange={() => {
                                            setAddressId(a._id);
                                            setPendingOrderId(null);
                                        }}
                                    />
                                    <span className="co-option-body">
                                        <strong>
                                            {a.name} <em className="co-tag">{a.type}</em>
                                            {a.isDefault && <em className="co-tag default">default</em>}
                                        </strong>
                                        <span>{a.line1}, {a.city}, {a.state} - {a.pincode}</span>
                                        <span>Phone: {a.phone}</span>
                                    </span>
                                    <button
                                        type="button"
                                        className="co-icon-btn"
                                        title="Delete address"
                                        onClick={(e) => {
                                            e.preventDefault();
                                            deleteAddress(a._id);
                                        }}
                                    >
                                        <Trash2 size={17} />
                                    </button>
                                </label>
                            ))}
                        </div>

                        {!showForm && addresses.length < maxAddresses && (
                            <button type="button" className="co-link-btn" onClick={() => setShowForm(true)}>
                                <Plus size={16} /> Add a new address
                            </button>
                        )}

                        {!showForm && addresses.length >= maxAddresses && (
                            <p className="co-hint">You can save up to {maxAddresses} addresses. Delete one to add another.</p>
                        )}

                        {showForm && (
                            <form className="co-form" onSubmit={saveAddress} noValidate>
                                <div className="co-grid">
                                    <input name="name" placeholder="Full name" value={form.name} onChange={handleFormChange} />
                                    <input name="phone" placeholder="Phone (10 digits)" maxLength={10} value={form.phone} onChange={handleFormChange} />
                                </div>
                                <input name="line1" placeholder="House no, street, area" value={form.line1} onChange={handleFormChange} />
                                <div className="co-grid">
                                    <input name="city" placeholder="City" value={form.city} onChange={handleFormChange} />
                                    <input name="state" placeholder="State" value={form.state} onChange={handleFormChange} />
                                </div>
                                <div className="co-grid">
                                    <input name="pincode" placeholder="Pincode (6 digits)" maxLength={6} value={form.pincode} onChange={handleFormChange} />
                                    <select name="type" value={form.type} onChange={handleFormChange}>
                                        <option value="home">Home</option>
                                        <option value="work">Work</option>
                                        <option value="other">Other</option>
                                    </select>
                                </div>

                                {formError && (
                                    <p className="co-error"><CircleAlert size={14} /> {formError}</p>
                                )}

                                <div className="co-form-actions">
                                    {addresses.length > 0 && (
                                        <button type="button" className="co-btn secondary" onClick={() => setShowForm(false)}>
                                            Cancel
                                        </button>
                                    )}
                                    <button type="submit" className="co-btn" disabled={savingAddress}>
                                        {savingAddress ? "Saving..." : "Save address"}
                                    </button>
                                </div>
                            </form>
                        )}
                    </section>

                    {/* ---------- 2. payment method ---------- */}
                    <section className="co-card">
                        <h2><CreditCard size={20} /> 2. Payment method</h2>

                        <div className="co-address-list">
                            {PAYMENT_METHODS.map((m) => {
                                const Icon = m.icon;
                                return (
                                    <label
                                        key={m.id}
                                        className={`co-option ${paymentMethod === m.id ? "selected" : ""}`}
                                    >
                                        <input
                                            type="radio"
                                            name="payment"
                                            checked={paymentMethod === m.id}
                                            onChange={() => setPaymentMethod(m.id)}
                                        />
                                        <span className="co-pay-icon"><Icon size={20} /></span>
                                        <span className="co-option-body">
                                            <strong>{m.label}</strong>
                                            <span>{m.hint}</span>
                                        </span>
                                    </label>
                                );
                            })}
                        </div>

                        {online && (
                            <p className="co-hint">
                                A secure Razorpay window will open when you click Pay.
                            </p>
                        )}
                    </section>
                </div>

                {/* ================= right side: the bill ================= */}
                <aside className="co-bill">
                    <h2><Receipt size={20} /> 3. Your bill</h2>

                    {preview?.items.map((item) => (
                        <div className="co-line" key={String(item.product)}>
                            <span className="co-line-name">
                                {item.name} <em>× {item.quantity}</em>
                            </span>
                            <span>{money(item.total)}</span>
                        </div>
                    ))}

                    {bill && (
                        <>
                            <hr />
                            <div className="co-line"><span>Items total</span><span>{money(bill.subtotal)}</span></div>
                            <div className="co-line">
                                <span>Delivery fee</span>
                                <span>{bill.deliveryFee === 0 ? "Free" : money(bill.deliveryFee)}</span>
                            </div>
                            {bill.tax > 0 && (
                                <div className="co-line"><span>Tax ({bill.taxPercent}%)</span><span>{money(bill.tax)}</span></div>
                            )}
                            {bill.deliveryFee > 0 && (
                                <p className="co-hint">
                                    Add {money(bill.freeDeliveryAbove - bill.subtotal)} more for free delivery.
                                </p>
                            )}
                            <hr />
                            <div className="co-line total"><span>Total to pay</span><span>{money(bill.total)}</span></div>
                        </>
                    )}

                    {error && <p className="co-error"><CircleAlert size={14} /> {error}</p>}

                    <button
                        type="button"
                        className="co-btn big"
                        onClick={placeOrder}
                        disabled={placing || !bill || !addressId}
                    >
                        {placing ? (
                            <><Loader2 size={18} className="co-spin" /> {online ? "Opening payment..." : "Placing order..."}</>
                        ) : online ? (
                            `Pay ${money(bill?.total)}`
                        ) : (
                            `Place order · ${money(bill?.total)}`
                        )}
                    </button>

                    <p className="co-hint center">
                        {methodLabel}
                    </p>
                </aside>
            </div>
        </div>
    );
}