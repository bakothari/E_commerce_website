import { useEffect, useState } from "react";
import api from "./api/axios";

const authHeaders = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
});

const errorText = (err) => err.response?.data?.message || err.message || "Something went wrong";

// a location older than this is shown as "old"
const STALE_MINUTES = 5;

const minutesAgo = (date) =>
    date ? Math.floor((Date.now() - new Date(date).getTime()) / 60000) : null;

const agoText = (date) => {
    const m = minutesAgo(date);
    if (m === null) return "never";
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    if (m < 1440) return `${Math.floor(m / 60)} h ago`;
    return `${Math.floor(m / 1440)} days ago`;
};

const badge = (text, bg, color) => (
    <span style={{
        background: bg, color, padding: "3px 10px", borderRadius: 20,
        fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", display: "inline-block"
    }}>
        {text}
    </span>
);

const emptyForm = {
    vehicleType: "bike",
    vehicleNumber: "",
    drivingLicenseNumber: "",
    status: "ACTIVE"
};

export default function AdminPartners() {
    const [users, setUsers] = useState([]);
    const [stores, setStores] = useState([]);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    // panel: null | { mode: "create", user } | { mode: "edit", user }
    const [panel, setPanel] = useState(null);
    const [form, setForm] = useState(emptyForm);

    const load = async () => {
        try {
            const res = await api.get("/delivery/partner-users", authHeaders());
            setUsers(res.data.users);
            setStores(res.data.stores || []);
        } catch (err) {
            setError(errorText(err));
        }
    };

    // load now, then every 30 seconds so the admin sees who is online
    useEffect(() => {
        load();
        const timer = setInterval(load, 30000);
        return () => clearInterval(timer);
    }, []);

    const openCreate = (u) => {
        setForm(emptyForm);
        setPanel({ mode: "create", user: u });
        setMessage("");
        setError("");
    };

    const openEdit = (u) => {
        setForm({
            vehicleType: u.vehicleType || "bike",
            vehicleNumber: u.vehicleNumber || "",
            drivingLicenseNumber: u.drivingLicenseNumber || "",
            status: u.status || "ACTIVE"
        });
        setPanel({ mode: "edit", user: u });
        setMessage("");
        setError("");
    };

    const closePanel = () => {
        setPanel(null);
        setForm(emptyForm);
    };

    const save = async () => {
        try {
            setError("");

            if (!form.vehicleNumber.trim() || !form.drivingLicenseNumber.trim()) {
                setError("Vehicle number and licence number are required");
                return;
            }

            if (panel.mode === "create") {
                await api.post(
                    "/delivery/partners",
                    {
                        userId: panel.user.userId,
                        vehicleType: form.vehicleType,
                        vehicleNumber: form.vehicleNumber,
                        drivingLicenseNumber: form.drivingLicenseNumber
                    },
                    authHeaders()
                );
                setMessage(`${panel.user.name || "User"} is now a delivery partner`);
            }
            else {
                await api.put(`/delivery/partners/${panel.user.partnerId}`, form, authHeaders());
                setMessage("Partner updated");
            }

            closePanel();
            load();
        } catch (err) {
            setError(errorText(err));
        }
    };

    const remove = async (u) => {
        if (!window.confirm(`Delete the delivery partner profile of ${u.name || u.email}?`)) return;

        try {
            setError("");
            await api.delete(`/delivery/partners/${u.partnerId}`, authHeaders());
            setMessage("Delivery partner deleted");
            load();
        } catch (err) {
            setError(errorText(err));
        }
    };

    const toggleOnline = async (u) => {
        try {
            setError("");
            await api.post(
                `/delivery/partners/${u.partnerId}/status`,
                { isOnline: !u.isOnline },
                authHeaders()
            );
            setMessage(`${u.name || "Partner"} is now ${u.isOnline ? "offline" : "online"}`);
            load();
        } catch (err) {
            setError(errorText(err));
        }
    };

    const onlineCount = users.filter((u) => u.hasProfile && u.isOnline).length;
    const partnerCount = users.filter((u) => u.hasProfile).length;

    return (
        <div style={{ padding: 20 }}>

            {/* summary */}
            <div style={{ display: "flex", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
                <div style={{ border: "1px solid #e3e3e3", borderRadius: 10, padding: "10px 16px" }}>
                    Partners: <strong>{partnerCount}</strong>
                </div>
                <div style={{ border: "1px solid #e3e3e3", borderRadius: 10, padding: "10px 16px" }}>
                    Online now: <strong style={{ color: "#1b7a43" }}>{onlineCount}</strong>
                </div>
            </div>

            {/* every store with its OWN radius */}
            <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ color: "#666", fontSize: 14 }}>Store radius:</span>
                {stores.length === 0 && <span style={{ color: "#999" }}>no stores</span>}
                {stores.map((s) => (
                    <span
                        key={s._id}
                        style={{
                            border: "1px solid #e3e3e3", borderRadius: 20,
                            padding: "4px 12px", fontSize: 13
                        }}
                    >
                        {s.name} · <strong>{s.radiusKm} km</strong>
                        {!s.hasCoordinates && <span style={{ color: "#b3261e" }}> · no coordinates</span>}
                    </span>
                ))}
            </div>

            {error && <p style={{ color: "#b3261e" }}>{error}</p>}
            {message && <p style={{ color: "#1b7a43" }}>{message}</p>}

            <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1000 }}>
                    <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
                            <th>Name</th>
                            <th>Phone</th>
                            <th>Vehicle</th>
                            <th>Status</th>
                            <th>Location</th>
                            <th>Stores in range</th>
                            <th>Open orders</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {users.length === 0 && (
                            <tr><td colSpan={8} style={{ padding: 16 }}>No user has the delivery partner role yet.</td></tr>
                        )}

                        {users.map((u) => {
                            const stale = u.isOnline && minutesAgo(u.lastLocationAt) > STALE_MINUTES;
                            const loc = u.location;

                            return (
                                <tr key={u.userId} style={{ borderBottom: "1px solid #eee", verticalAlign: "top" }}>
                                    <td style={{ padding: "8px 8px 8px 0" }}>{u.name || u.email}</td>
                                    <td>{u.phone || "-"}</td>
                                    <td>{u.hasProfile ? u.vehicle : "-"}</td>

                                    {/* online / offline */}
                                    <td>
                                        {!u.hasProfile
                                            ? badge("No profile", "#eee", "#555")
                                            : u.status !== "ACTIVE"
                                                ? badge(u.status, "#fde7e6", "#b3261e")
                                                : u.isOnline
                                                    ? badge(
                                                        stale ? "Online (old location)" : "Online",
                                                        stale ? "#fff3d6" : "#e3f4ea",
                                                        stale ? "#9a6a00" : "#1b7a43"
                                                    )
                                                    : badge("Offline", "#eee", "#555")}
                                    </td>

                                    {/* location + map link */}
                                    <td>
                                        {u.hasProfile && loc ? (
                                            <>
                                                <a
                                                    href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >
                                                    {Number(loc.lat).toFixed(4)}, {Number(loc.lng).toFixed(4)}
                                                </a>
                                                <br />
                                                <small style={{ color: "#777" }}>updated {agoText(u.lastLocationAt)}</small>
                                            </>
                                        ) : (
                                            u.hasProfile ? "No location" : "-"
                                        )}
                                    </td>

                                    {/* distance to EACH store, against THAT store's own radius */}
                                    <td>
                                        {u.hasProfile && loc ? (
                                            <div style={{ display: "grid", gap: 4 }}>
                                                {u.stores.map((s) => (
                                                    <div key={s.storeId} style={{ fontSize: 13 }}>
                                                        {s.name}:{" "}
                                                        {s.distanceKm === null
                                                            ? "store has no coordinates"
                                                            : (
                                                                <>
                                                                    {s.distanceKm} km{" "}
                                                                    {s.withinRadius
                                                                        ? badge(`inside ${s.radiusKm} km`, "#e3f4ea", "#1b7a43")
                                                                        : badge(`outside ${s.radiusKm} km`, "#fde7e6", "#b3261e")}
                                                                </>
                                                            )}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : "-"}
                                    </td>

                                    <td>{u.hasProfile ? u.openDeliveries : "-"}</td>

                                    <td>
                                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                            {!u.hasProfile && (
                                                <button onClick={() => openCreate(u)}>Make delivery partner</button>
                                            )}
                                            {u.hasProfile && (
                                                <>
                                                    <button onClick={() => toggleOnline(u)}>
                                                        {u.isOnline ? "Set offline" : "Set online"}
                                                    </button>
                                                    <button onClick={() => openEdit(u)}>Edit</button>
                                                    <button onClick={() => remove(u)} style={{ color: "#b3261e" }}>
                                                        Delete
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* add / edit panel */}
            {panel && (
                <div style={{ marginTop: 24, border: "1px solid #ddd", borderRadius: 10, padding: 16, maxWidth: 420 }}>
                    <h3>
                        {panel.mode === "create" ? "Add partner details for " : "Edit "}
                        {panel.user.name || panel.user.email}
                    </h3>

                    <div style={{ display: "grid", gap: 8 }}>
                        <label>Vehicle type</label>
                        <select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
                            <option value="bike">Bike</option>
                            <option value="scooter">Scooter</option>
                            <option value="cycle">Cycle</option>
                            <option value="van">Van</option>
                        </select>

                        <label>Vehicle number</label>
                        <input
                            placeholder="Vehicle number"
                            value={form.vehicleNumber}
                            onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })}
                        />

                        <label>Driving licence number</label>
                        <input
                            placeholder="Driving licence number"
                            value={form.drivingLicenseNumber}
                            onChange={(e) => setForm({ ...form, drivingLicenseNumber: e.target.value })}
                        />

                        {panel.mode === "edit" && (
                            <>
                                <label>Account status</label>
                                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                                    <option value="ACTIVE">ACTIVE</option>
                                    <option value="INACTIVE">INACTIVE</option>
                                    <option value="SUSPENDED">SUSPENDED</option>
                                </select>
                                <small style={{ color: "#666" }}>
                                    An INACTIVE or SUSPENDED partner is taken offline and gets no new orders.
                                </small>
                            </>
                        )}
                    </div>

                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                        <button onClick={save}>{panel.mode === "create" ? "Save" : "Update"}</button>
                        <button onClick={closePanel}>Cancel</button>
                    </div>
                </div>
            )}
        </div>
    );
}