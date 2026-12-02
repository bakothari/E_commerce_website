// Helpers for the checkout. Put this file in  lib/checkout.js  of your Next.js app.

export const API = process.env.NEXT_PUBLIC_API_URL;

// Call your backend with the login token.
//     const data = await api("/address/getall");
//     const data = await api("/order/place", { method: "POST", body: { ... } });
export const api = async (path, options = {}) => {
    const token = localStorage.getItem("token");

    const response = await fetch(`${API}${path}`, {
        method: options.method || "GET",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: options.body ? JSON.stringify(options.body) : undefined
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const error = new Error(data.message || `Request failed (${response.status})`);
        error.status = response.status;
        throw error;
    }

    return data;
};

// Called by "Proceed to pay" (source "cart") and by "Buy now" (source "buynow").
//     items = [{ productId: "...", quantity: 2 }]
// The checkout page reads it again, so the cart and the product page do not
// need to know anything else about the checkout.
// saves what the checkout page should show
export const startCheckout = (source, items) => {
    sessionStorage.setItem("checkout", JSON.stringify({ source, items }));
};