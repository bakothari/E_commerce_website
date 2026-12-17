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
        fontSize: 12, fontWeight: 600, whiteSpace: "nowrap"
    }}>
        {text}
    </span>
);

export default function AdminPartners() {
    const [users, setUsers] = useState([]);
    const [store, setStore] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [adding, setAdding] = useState(null);
    const [form, setForm] = useState({ vehicleType: "bike", vehicleNumber: "", drivingLicenseNumber: "" });

    const load = async () => {
        try {
            const res = await api.get("/delivery/partner-users", authHeaders());
            setUsers(res.data.users);
            setStore(res.data.store || null);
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

    const save = async () => {
        try {
            setError("");
            await api.post("/delivery/partners", { userId: adding.userId, ...form }, authHeaders());
            setMessage(`${adding.name || "User"} is now a delivery partner`);
            setAdding(null);
            setForm({ vehicleType: "bike", vehicleNumber: "", drivingLicenseNumber: "" });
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
            <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
                <div style={{ border: "1px solid #e3e3e3", borderRadius: 10, padding: "10px 16px" }}>
                    Partners: <strong>{partnerCount}</strong>
                </div>
                <div style={{ border: "1px solid #e3e3e3", borderRadius: 10, padding: "10px 16px" }}>
                    Online now: <strong style={{ color: "#1b7a43" }}>{onlineCount}</strong>
                </div>
                <div style={{ border: "1px solid #e3e3e3", borderRadius: 10, padding: "10px 16px" }}>
                    Store radius:{" "}
                    <strong>{store?.radiusKm ? `${store.radiusKm} km` : "-"}</strong>
                    {store && !store.hasCoordinates && (
                        <span style={{ color: "#b3261e" }}> · store has no coordinates</span>
                    )}
                </div>
            </div>

            {error && <p style={{ color: "#b3261e" }}>{error}</p>}
            {message && <p style={{ color: "#1b7a43" }}>{message}</p>}

            <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
                    <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
                            <th>Name</th>
                            <th>Phone</th>
                            <th>Vehicle</th>
                            <th>Status</th>
                            <th>Location</th>
                            <th>From store</th>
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
                                <tr key={u.userId} style={{ borderBottom: "1px solid #eee" }}>
                                    <td style={{ padding: "8px 0" }}>{u.name || u.email}</td>
                                    <td>{u.phone || "-"}</td>
                                    <td>{u.hasProfile ? u.vehicle : "-"}</td>

                                    {/* online / offline */}
                                    <td>
                                        {!u.hasProfile
                                            ? badge("No profile", "#eee", "#555")
                                            : u.status !== "ACTIVE"
                                                ? badge(u.status, "#fde7e6", "#b3261e")
                                                : u.isOnline
                                                    ? badge(stale ? "Online (old location)" : "Online", stale ? "#fff3d6" : "#e3f4ea", stale ? "#9a6a00" : "#1b7a43")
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

                                    {/* distance + inside / outside radius */}
                                    <td>
                                        {u.hasProfile && u.distanceKm !== null ? (
                                            <>
                                                {u.distanceKm} km
                                                <br />
                                                {u.withinRadius
                                                    ? badge("Inside radius", "#e3f4ea", "#1b7a43")
                                                    : badge("Outside radius", "#fde7e6", "#b3261e")}
                                            </>
                                        ) : "-"}
                                    </td>

                                    <td>{u.hasProfile ? u.openDeliveries : "-"}</td>

                                    <td>
                                        <div style={{ display: "flex", gap: 6 }}>
                                            {!u.hasProfile && (
                                                <button onClick={() => setAdding(u)}>Make delivery partner</button>
                                            )}
                                            {u.hasProfile && (
                                                <button onClick={() => toggleOnline(u)}>
                                                    {u.isOnline ? "Set offline" : "Set online"}
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {adding && (
                <div style={{ marginTop: 24, border: "1px solid #ddd", borderRadius: 10, padding: 16, maxWidth: 420 }}>
                    <h3>Partner details for {adding.name || adding.email}</h3>
                    <div style={{ display: "grid", gap: 8 }}>
                        <select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
                            <option value="bike">Bike</option>
                            <option value="scooter">Scooter</option>
                            <option value="cycle">Cycle</option>
                            <option value="van">Van</option>
                        </select>
                        <input placeholder="Vehicle number" value={form.vehicleNumber}
                            onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })} />
                        <input placeholder="Driving licence number" value={form.drivingLicenseNumber}
                            onChange={(e) => setForm({ ...form, drivingLicenseNumber: e.target.value })} />
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                        <button onClick={save}>Save</button>
                        <button onClick={() => setAdding(null)}>Cancel</button>
                    </div>
                </div>
            )}
        </div>
    );
}