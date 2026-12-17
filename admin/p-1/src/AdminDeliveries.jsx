import { useEffect, useState } from "react";
import api from "../api/axios";

const FILTERS = ["PENDING", "ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED", ""];

const authHeaders = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
});

const errorText = (err) => err.response?.data?.message || err.message || "Something went wrong";

export default function AdminDeliveries() {
    const [status, setStatus] = useState("PENDING");
    const [deliveries, setDeliveries] = useState([]);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    // the delivery that is being assigned, and its partner list
    const [picked, setPicked] = useState(null);
    const [partners, setPartners] = useState([]);
    const [radiusKm, setRadiusKm] = useState(0);
    const [loadingPartners, setLoadingPartners] = useState(false);

    const load = async () => {
        try {
            setError("");
            const res = await api.get(
                `/delivery/admin/list${status ? `?status=${status}` : ""}`,
                authHeaders()
            );
            setDeliveries(res.data.deliveries);
        } catch (err) {
            setError(errorText(err));
        }
    };

    useEffect(() => { load(); }, [status]);

    const openAssign = async (delivery) => {
        setPicked(delivery);
        setPartners([]);
        setMessage("");
        setLoadingPartners(true);
        try {
            const res = await api.get(`/delivery/${delivery._id}/nearby-partners`, authHeaders());
            setPartners(res.data.partners);
            setRadiusKm(res.data.radiusKm);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setLoadingPartners(false);
        }
    };

    const assign = async (partnerId, force) => {
        try {
            setError("");
            await api.post(
                "/delivery/assign",
                { deliveryId: picked._id, partnerId, force },
                authHeaders()
            );
            setMessage("Delivery partner assigned");
            setPicked(null);
            load();
        } catch (err) {
            setError(errorText(err));
        }
    };

    const autoAssign = async (delivery) => {
        try {
            setError("");
            const res = await api.post(`/delivery/${delivery._id}/auto-assign`, {}, authHeaders());
            setMessage(res.data.message);
            load();
        } catch (err) {
            setError(errorText(err));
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

            <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
                        <th>Order</th><th>Store</th><th>Status</th><th>Partner</th><th>Action</th>
                    </tr>
                </thead>
                <tbody>
                    {deliveries.length === 0 && (
                        <tr><td colSpan={5} style={{ padding: 16 }}>No deliveries found.</td></tr>
                    )}
                    {deliveries.map((d) => {
                        const p = d.deliveryPartner;
                        const canChange = ["PENDING", "ASSIGNED"].includes(d.deliveryStatus);
                        return (
                            <tr key={d._id} style={{ borderBottom: "1px solid #eee" }}>
                                <td>{d.order?.orderNumber}</td>
                                <td>{d.store?.name}</td>
                                <td>{d.deliveryStatus}</td>
                                <td>
                                    {p
                                        ? `${p.user?.name || "Partner"} · ${p.vehicleType} ${p.vehicleNumber}`
                                        : "Not assigned"}
                                </td>
                                <td style={{ display: "flex", gap: 6, padding: "6px 0" }}>
                                    {canChange && (
                                        <>
                                            <button onClick={() => openAssign(d)}>
                                                {p ? "Change partner" : "Assign partner"}
                                            </button>
                                            {!p && <button onClick={() => autoAssign(d)}>Auto assign</button>}
                                        </>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>

            {/* partner picker */}
            {picked && (
                <div style={{ marginTop: 24, border: "1px solid #ddd", borderRadius: 10, padding: 16 }}>
                    <h3>Choose a partner for {picked.order?.orderNumber}</h3>
                    <p style={{ color: "#666", fontSize: 14 }}>Store radius: {radiusKm} km</p>

                    {loadingPartners && <p>Loading partners...</p>}
                    {!loadingPartners && partners.length === 0 && (
                        <p>No partner is online and available right now.</p>
                    )}

                    {partners.map((p) => (
                        <div
                            key={p.partnerId}
                            style={{
                                display: "flex", justifyContent: "space-between",
                                alignItems: "center", padding: "8px 0",
                                borderBottom: "1px solid #f0f0f0",
                            }}
                        >
                            <span>
                                <strong>{p.name || "Partner"}</strong> · {p.vehicle}
                                <br />
                                <small>
                                    {p.distanceKm !== null ? `${p.distanceKm} km away` : "no location"}
                                    {" · "}{p.openDeliveries} open deliveries
                                    {" · "}
                                    {p.withinRadius ? "inside radius" : "outside radius"}
                                </small>
                            </span>
                            <button onClick={() => assign(p.partnerId, !p.withinRadius)}>
                                {p.withinRadius ? "Assign" : "Assign anyway"}
                            </button>
                        </div>
                    ))}

                    <button style={{ marginTop: 12 }} onClick={() => setPicked(null)}>Close</button>
                </div>
            )}
        </div>
    );
}