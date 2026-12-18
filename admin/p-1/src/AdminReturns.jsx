import { useEffect, useState } from "react";
import api from "./api/axios";

const authHeaders = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
});

const errorText = (err) => err.response?.data?.message || err.message || "Something went wrong";

const FILTERS = ["REQUESTED", "APPROVED", "REJECTED", ""];

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

const badge = (text, bg, color) => (
    <span style={{
        background: bg, color, padding: "3px 10px", borderRadius: 20,
        fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", display: "inline-block"
    }}>
        {text}
    </span>
);

const refundBadge = (refund) => {
    if (!refund) return "-";
    if (refund.status === "PROCESSED") return badge("Refunded", "#e3f4ea", "#1b7a43");
    if (refund.status === "MANUAL_REQUIRED") return badge("Give cash refund", "#fff3d6", "#9a6a00");
    return badge("Refund failed", "#fde7e6", "#b3261e");
};

export default function AdminReturns() {
    const [status, setStatus] = useState("REQUESTED");
    const [orders, setOrders] = useState([]);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [busyId, setBusyId] = useState("");

    const load = async () => {
        try {
            setError("");
            const res = await api.get(
                `/order/admin/returns${status ? `?status=${status}` : ""}`,
                authHeaders()
            );
            setOrders(res.data.orders);
        } catch (err) {
            setError(errorText(err));
        }
    };

    useEffect(() => { load(); }, [status]);

    const decide = async (order, decision) => {
        let note = "";

        if (decision === "reject") {
            note = window.prompt("Why is this return rejected? The customer will see this.") || "";
            if (!note.trim()) return;
        }
        else {
            const ok = window.confirm(
                order.paymentMethod === "cod"
                    ? `Approve this return? The ${money(order.bill.total)} is cash, so you give it back by hand.`
                    : `Approve this return? ${money(order.bill.total)} is refunded to the customer through Razorpay.`
            );
            if (!ok) return;
        }

        try {
            setError("");
            setBusyId(order._id);
            const res = await api.post(
                `/order/admin/returns/${order._id}/decide`,
                { decision, note },
                authHeaders()
            );
            setMessage(res.data.message);
            load();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusyId("");
        }
    };

    return (
        <div style={{ padding: 20 }}>
            <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                {FILTERS.map((f) => (
                    <button
                        key={f || "ALL"}
                        onClick={() => setStatus(f)}
                        style={{
                            padding: "6px 12px",
                            borderRadius: 20,
                            border: "1px solid #ccc",
                            background: status === f ? "#1f4037" : "#fff",
                            color: status === f ? "#fff" : "#000",
                            cursor: "pointer",
                        }}
                    >
                        {f || "ALL"}
                    </button>
                ))}
            </div>

            {error && <p style={{ color: "#b3261e" }}>{error}</p>}
            {message && <p style={{ color: "#1b7a43" }}>{message}</p>}

            <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
                    <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
                            <th>Order</th>
                            <th>Customer</th>
                            <th>Amount</th>
                            <th>Reason</th>
                            <th>Requested</th>
                            <th>Status</th>
                            <th>Refund</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {orders.length === 0 && (
                            <tr><td colSpan={8} style={{ padding: 16 }}>No return requests.</td></tr>
                        )}

                        {orders.map((o) => {
                            const r = o.returnRequest;

                            return (
                                <tr key={o._id} style={{ borderBottom: "1px solid #eee", verticalAlign: "top" }}>
                                    <td style={{ padding: "8px 8px 8px 0" }}>{o.orderNumber}</td>
                                    <td>
                                        {o.user?.name || "-"}
                                        <br />
                                        <small style={{ color: "#777" }}>{o.user?.mobile || o.user?.phone || o.user?.email || ""}</small>
                                    </td>
                                    <td>
                                        {money(o.bill?.total)}
                                        <br />
                                        <small style={{ color: "#777" }}>{o.paymentMethod}</small>
                                    </td>
                                    <td style={{ maxWidth: 240 }}>
                                        {r.reason}
                                        {r.comment && <><br /><small style={{ color: "#777" }}>{r.comment}</small></>}
                                        {r.adminNote && <><br /><small style={{ color: "#555" }}>Note: {r.adminNote}</small></>}
                                    </td>
                                    <td>{r.requestedAt ? new Date(r.requestedAt).toLocaleString("en-IN") : "-"}</td>
                                    <td>
                                        {r.status === "REQUESTED" && badge("Requested", "#fff3d6", "#9a6a00")}
                                        {r.status === "APPROVED" && badge("Approved", "#e3f4ea", "#1b7a43")}
                                        {r.status === "REJECTED" && badge("Rejected", "#fde7e6", "#b3261e")}
                                    </td>
                                    <td>{refundBadge(o.refund)}</td>
                                    <td>
                                        {r.status === "REQUESTED" && (
                                            <div style={{ display: "flex", gap: 6 }}>
                                                <button disabled={busyId === o._id} onClick={() => decide(o, "approve")}>
                                                    Approve
                                                </button>
                                                <button
                                                    disabled={busyId === o._id}
                                                    onClick={() => decide(o, "reject")}
                                                    style={{ color: "#b3261e" }}
                                                >
                                                    Reject
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}