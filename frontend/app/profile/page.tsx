"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    User as UserIcon,
    Mail,
    Phone,
    MapPin,
    Pencil,
    Trash2,
    Plus,
    LogOut,
    Package,
    CircleAlert,
    CircleCheck,
    Loader2,
} from "lucide-react";
import { api } from "../../lib/checkout";
import "./profile.css";

// ---------------------------------------------------------------------------
// CHECK THESE with routes/profileRoutes.js. They are the paths of getProfile and updateProfile.
const PROFILE_URL = "/user/me";                 // GET   -> getProfile
const PROFILE_UPDATE_URL = "/user/me";          // PUT   -> updateProfile
const PROFILE_UPDATE_METHOD: "PUT" | "PATCH" = "PUT";
// ---------------------------------------------------------------------------

type ApiError = Error & { status?: number };

type Profile = {
    _id?: string;
    name: string;
    email: string;
    mobile?: string;
    createdAt?: string;
};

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

const emptyAddress = {
    name: "",
    phone: "",
    line1: "",
    city: "",
    state: "",
    pincode: "",
    type: "home",
};

const getInitials = (name?: string) => {
    const parts = (name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "U";
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export default function ProfilePage() {
    const router = useRouter();

    const [loading, setLoading] = useState(true);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    // personal details
    const [editing, setEditing] = useState(false);
    const [form, setForm] = useState({ name: "", mobile: "" });
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);

    // address book
    const [addresses, setAddresses] = useState<Address[]>([]);
    const [maxAddresses, setMaxAddresses] = useState(3);
    const [showAddr, setShowAddr] = useState(false);
    const [addrForm, setAddrForm] = useState(emptyAddress);
    const [addrError, setAddrError] = useState("");
    const [savingAddr, setSavingAddr] = useState(false);

    // not logged in -> login page, otherwise show the message
    const handleError = (err: ApiError) => {
        if (err.status === 401) {
            router.push("/login");        // change to your customer login page
            return true;
        }
        return false;
    };

    const loadAddresses = async () => {
        try {
            const data: { addresses: Address[]; maxAddresses?: number } = await api("/address/getall");
            setAddresses(data.addresses);
            setMaxAddresses(data.maxAddresses || 3);
        }
        catch (err) {
            handleError(err as ApiError);
        }
    };

    useEffect(() => {
        const start = async () => {
            if (!localStorage.getItem("token")) {
                router.push("/login");        // change to your customer login page
                return;
            }

            try {
                const data: { user: Profile } = await api(PROFILE_URL);
                setProfile(data.user);
                setForm({ name: data.user.name || "", mobile: data.user.mobile || "" });
            }
            catch (err) {
                const apiErr = err as ApiError;
                if (!handleError(apiErr)) setError(apiErr.message);
            }
            finally {
                setLoading(false);
            }

            loadAddresses();
        };

        start();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ---------- personal details ----------
    const startEdit = () => {
        setForm({ name: profile?.name || "", mobile: profile?.mobile || "" });
        setFormError("");
        setNotice("");
        setEditing(true);
    };

    const saveProfile = async (e: FormEvent) => {
        e.preventDefault();

        const name = form.name.trim();
        const mobile = form.mobile.trim();

        if (name.length < 2) return setFormError("Please enter your name");
        if (mobile && !/^[0-9]{10}$/.test(mobile)) return setFormError("Mobile number must be 10 digits");

        try {
            setSaving(true);
            setFormError("");

            const data: { user: Profile } = await api(PROFILE_UPDATE_URL, {
                method: PROFILE_UPDATE_METHOD,
                body: { name, mobile },
            });

            setProfile(data.user);
            setEditing(false);
            setNotice("Your profile is updated");

            // keep the name in the navbar up to date
            try {
                const saved = JSON.parse(localStorage.getItem("user") || "null") || {};
                localStorage.setItem("user", JSON.stringify({ ...saved, name: data.user.name, mobile: data.user.mobile }));
                window.dispatchEvent(new Event("user-change"));
            }
            catch { /* nothing saved */ }
        }
        catch (err) {
            const apiErr = err as ApiError;
            if (!handleError(apiErr)) setFormError(apiErr.message);
        }
        finally {
            setSaving(false);
        }
    };

    // ---------- addresses ----------
    const handleAddrChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setAddrForm({ ...addrForm, [e.target.name]: e.target.value });
        setAddrError("");
    };

    const saveAddress = async (e: FormEvent) => {
        e.preventDefault();

        if (!addrForm.name.trim()) return setAddrError("Name is required");
        if (!/^[0-9]{10}$/.test(addrForm.phone)) return setAddrError("Phone number must be 10 digits");
        if (!addrForm.line1.trim()) return setAddrError("Address is required");
        if (!addrForm.city.trim()) return setAddrError("City is required");
        if (!addrForm.state.trim()) return setAddrError("State is required");
        if (!/^[0-9]{6}$/.test(addrForm.pincode)) return setAddrError("Pincode must be 6 digits");

        try {
            setSavingAddr(true);
            await api("/address/create", { method: "POST", body: addrForm });
            setAddrForm(emptyAddress);
            setShowAddr(false);
            setNotice("Address saved");
            await loadAddresses();
        }
        catch (err) {
            const apiErr = err as ApiError;
            if (!handleError(apiErr)) setAddrError(apiErr.message);
        }
        finally {
            setSavingAddr(false);
        }
    };

    const deleteAddress = async (id: string) => {
        if (!window.confirm("Delete this address?")) return;

        try {
            await api(`/address/delete/${id}`, { method: "DELETE" });
            setNotice("Address deleted");
            await loadAddresses();
        }
        catch (err) {
            const apiErr = err as ApiError;
            if (!handleError(apiErr)) setError(apiErr.message);
        }
    };

    // ---------- logout ----------
    const logout = () => {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        window.dispatchEvent(new Event("user-change"));
        router.push("/login");        // change to your customer login page
    };

    if (loading) {
        return (
            <div className="pf-page">
                <p className="pf-center"><Loader2 size={20} className="pf-spin" /> Loading your profile...</p>
            </div>
        );
    }

    if (!profile) {
        return (
            <div className="pf-page">
                <p className="pf-error"><CircleAlert size={14} /> {error || "Could not load your profile"}</p>
            </div>
        );
    }

    return (
        <div className="pf-page">

            {/* ---------- top: who you are ---------- */}
            <section className="pf-hero">
                <span className="pf-avatar">{getInitials(profile.name)}</span>
                <div>
                    <h1>{profile.name || "Your profile"}</h1>
                    <p>{profile.email}</p>
                    {profile.createdAt && (
                        <small>Member since {new Date(profile.createdAt).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</small>
                    )}
                </div>
            </section>

            {notice && <p className="pf-notice"><CircleCheck size={15} /> {notice}</p>}
            {error && <p className="pf-error"><CircleAlert size={14} /> {error}</p>}

            {/* ---------- personal details ---------- */}
            <section className="pf-card">
                <div className="pf-card-head">
                    <h2><UserIcon size={19} /> Personal details</h2>
                    {!editing && (
                        <button type="button" className="pf-link-btn" onClick={startEdit}>
                            <Pencil size={15} /> Edit
                        </button>
                    )}
                </div>

                {!editing ? (
                    <div className="pf-rows">
                        <div className="pf-row"><span><UserIcon size={16} /> Name</span><strong>{profile.name || "-"}</strong></div>
                        <div className="pf-row"><span><Mail size={16} /> Email</span><strong>{profile.email}</strong></div>
                        <div className="pf-row"><span><Phone size={16} /> Mobile</span><strong>{profile.mobile || "Not added"}</strong></div>
                    </div>
                ) : (
                    <form className="pf-form" onSubmit={saveProfile} noValidate>
                        <label>Name</label>
                        <input
                            value={form.name}
                            placeholder="Your full name"
                            onChange={(e) => { setForm({ ...form, name: e.target.value }); setFormError(""); }}
                        />

                        <label>Email</label>
                        <input value={profile.email} disabled />
                        <small>Your email can not be changed.</small>

                        <label>Mobile</label>
                        <input
                            value={form.mobile}
                            placeholder="10 digit mobile number"
                            maxLength={10}
                            onChange={(e) => { setForm({ ...form, mobile: e.target.value }); setFormError(""); }}
                        />

                        {formError && <p className="pf-error"><CircleAlert size={14} /> {formError}</p>}

                        <div className="pf-actions">
                            <button type="button" className="pf-btn secondary" onClick={() => setEditing(false)} disabled={saving}>
                                Cancel
                            </button>
                            <button type="submit" className="pf-btn" disabled={saving}>
                                {saving ? "Saving..." : "Save changes"}
                            </button>
                        </div>
                    </form>
                )}
            </section>

            {/* ---------- addresses ---------- */}
            <section className="pf-card">
                <div className="pf-card-head">
                    <h2><MapPin size={19} /> My addresses</h2>
                    {!showAddr && addresses.length < maxAddresses && (
                        <button type="button" className="pf-link-btn" onClick={() => { setShowAddr(true); setNotice(""); }}>
                            <Plus size={15} /> Add address
                        </button>
                    )}
                </div>

                {addresses.length === 0 && !showAddr && (
                    <p className="pf-hint">You have not saved an address yet.</p>
                )}

                <div className="pf-addresses">
                    {addresses.map((a) => (
                        <div className="pf-address" key={a._id}>
                            <div>
                                <strong>
                                    {a.name} <em className="pf-tag">{a.type}</em>
                                    {a.isDefault && <em className="pf-tag default">default</em>}
                                </strong>
                                <p>{a.line1}, {a.city}, {a.state} - {a.pincode}</p>
                                <p>Phone: {a.phone}</p>
                            </div>
                            <button
                                type="button"
                                className="pf-icon-btn"
                                title="Delete address"
                                onClick={() => deleteAddress(a._id)}
                            >
                                <Trash2 size={17} />
                            </button>
                        </div>
                    ))}
                </div>

                {!showAddr && addresses.length >= maxAddresses && (
                    <p className="pf-hint">You can save up to {maxAddresses} addresses. Delete one to add another.</p>
                )}

                {showAddr && (
                    <form className="pf-form" onSubmit={saveAddress} noValidate>
                        <div className="pf-grid">
                            <input name="name" placeholder="Full name" value={addrForm.name} onChange={handleAddrChange} />
                            <input name="phone" placeholder="Phone (10 digits)" maxLength={10} value={addrForm.phone} onChange={handleAddrChange} />
                        </div>
                        <input name="line1" placeholder="House no, street, area" value={addrForm.line1} onChange={handleAddrChange} />
                        <div className="pf-grid">
                            <input name="city" placeholder="City" value={addrForm.city} onChange={handleAddrChange} />
                            <input name="state" placeholder="State" value={addrForm.state} onChange={handleAddrChange} />
                        </div>
                        <div className="pf-grid">
                            <input name="pincode" placeholder="Pincode (6 digits)" maxLength={6} value={addrForm.pincode} onChange={handleAddrChange} />
                            <select name="type" value={addrForm.type} onChange={handleAddrChange}>
                                <option value="home">Home</option>
                                <option value="work">Work</option>
                                <option value="other">Other</option>
                            </select>
                        </div>

                        {addrError && <p className="pf-error"><CircleAlert size={14} /> {addrError}</p>}

                        <div className="pf-actions">
                            <button
                                type="button"
                                className="pf-btn secondary"
                                onClick={() => { setShowAddr(false); setAddrForm(emptyAddress); setAddrError(""); }}
                                disabled={savingAddr}
                            >
                                Cancel
                            </button>
                            <button type="submit" className="pf-btn" disabled={savingAddr}>
                                {savingAddr ? "Saving..." : "Save address"}
                            </button>
                        </div>
                    </form>
                )}
            </section>

            {/* ---------- quick links ---------- */}
            <section className="pf-card">
                <div className="pf-links">
                    <Link href="/orders" className="pf-link-row">
                        <Package size={19} /> My orders
                        <span>Track, cancel or return an order</span>
                    </Link>
                    <button type="button" className="pf-link-row danger" onClick={logout}>
                        <LogOut size={19} /> Log out
                    </button>
                </div>
            </section>
        </div>
    );
}