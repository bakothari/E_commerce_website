import { useEffect, useState } from "react";
import api from "./api/axios";

const authHeaders = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
});

const errorText = (err) => err.response?.data?.message || err.message || "Something went wrong";

export default function AdminPartners() {
    const [users, setUsers] = useState([]);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [adding, setAdding] = useState(null);
    const [form, setForm] = useState({ vehicleType: "bike", vehicleNumber: "", drivingLicenseNumber: "" });

    const load = async () => {
        try {
            const res = await api.get("/delivery/partner-users", authHeaders());
            setUsers(res.data.users);
        } catch (err) {
            setError(errorText(err));
        }
    };

    useEffect(() => { load(); }, []);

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

    return (
        <div style={{ padding: 20 }}>
            {error && <p style={{ color: "#b3261e" }}>{error}</p>}
            {message && <p style={{ color: "#1b7a43" }}>{message}</p>}

            <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
                        <th>Name</th><th>Phone</th><th>Profile</th><th>Online</th><th>Action</th>
                    </tr>
                </thead>
                <tbody>
                    {users.length === 0 && (
                        <tr><td colSpan={5} style={{ padding: 16 }}>No user has the delivery partner role yet.</td></tr>
                    )}
                    {users.map((u) => (
                        <tr key={u.userId} style={{ borderBottom: "1px solid #eee" }}>
                            <td>{u.name || u.email}</td>
                            <td>{u.phone}</td>
                            <td>{u.hasProfile ? u.vehicle : "No partner profile"}</td>
                            <td>{u.hasProfile ? (u.isOnline ? "Online" : "Offline") : "-"}</td>
                            <td style={{ display: "flex", gap: 6, padding: "6px 0" }}>
                                {!u.hasProfile && (
                                    <button onClick={() => setAdding(u)}>Make delivery partner</button>
                                )}
                                {u.hasProfile && (
                                    <button onClick={() => toggleOnline(u)}>
                                        {u.isOnline ? "Set offline" : "Set online"}
                                    </button>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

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