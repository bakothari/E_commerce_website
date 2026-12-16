// lib/checkout.ts
// The one place that talks to our backend. Every other file imports `api` from here.

// CHANGE THIS: your backend address (Render URL in production, localhost while testing)
const BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export type ApiError = Error & { status?: number };

type ApiOptions = {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: any;
};

export const api = async (path: string, options: ApiOptions = {}): Promise<any> => {
    const { method = "GET", body } = options;

    // CHANGE THIS if your token is saved under another key
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;

    let res: Response;

    try {
        res = await fetch(`${BASE_URL}${path}`, {
            method,
            headers: {
                "Content-Type": "application/json",
                // CHANGE THIS if your backend reads the token differently
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
    }
    catch {
        const err = new Error("Could not reach the server. Check your internet and try again.") as ApiError;
        throw err;
    }

    let data: any = null;

    try {
        data = await res.json();
    }
    catch {
        /* the response had no JSON body */
    }

    if (!res.ok) {
        const err = new Error(data?.message || "Something went wrong") as ApiError;
        err.status = res.status;
        throw err;
    }

    return data;
};

// Called by the cart page or the Buy now button.
// It saves what to buy, and the checkout page reads it from sessionStorage.
export const startCheckout = (
    source: "cart" | "buynow",
    items: { product: string; variantId?: string; quantity: number }[]
) => {
    sessionStorage.setItem("checkout", JSON.stringify({ source, items }));
};