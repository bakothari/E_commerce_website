// Opens the Razorpay payment window and saves the order.
// File: lib/Razorpay.ts  (next to lib/checkout.js)

import { api } from "./checkout";

declare global {
    interface Window {
        Razorpay?: any;
    }
}

// the Razorpay window is a script from Razorpay: it is loaded only when it is needed
const loadRazorpay = () =>
    new Promise<boolean>((resolve) => {
        if (window.Razorpay) {
            resolve(true);
            return;
        }

        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });

// the customer's name / email / phone, only to fill the form for them (all optional)
const getPrefill = (): Record<string, string> => {
    try {
        const user = JSON.parse(localStorage.getItem("user") || "null");
        return {
            name: user?.name || "",
            email: user?.email || "",
            contact: user?.mobile || user?.phone || "",
        };
    }
    catch {
        return {};
    }
};

// Pays an order that is already saved.
//   "paid"       the money was received and checked by our server
//   "cancelled"  the customer closed the window
// A real problem (no internet, server error, wrong signature) is thrown as an Error.
export const payOnline = async (
    orderId: string,
    method?: string
): Promise<{ status: "paid" | "cancelled"; order?: any }> => {

    const loaded = await loadRazorpay();

    if (!loaded) {
        throw new Error("Could not open the payment window. Check your internet and try again.");
    }

    // 1. our server creates the payment (the amount comes from the order, not from the browser)
    const created = await api("/payment/create", { method: "POST", body: { orderId } });

    // 2. the Razorpay window
    return new Promise((resolve, reject) => {
        const prefill = getPrefill();

        // opens the window with UPI / card / net banking already selected
        if (method && ["upi", "card", "netbanking"].includes(method)) {
            prefill.method = method;
        }

        const razorpay = new window.Razorpay({
            key: created.keyId,
            order_id: created.razorpayOrderId,
            amount: created.amount,
            currency: created.currency,
            name: "YourApp",
            description: `Order ${created.orderNumber}`,
            prefill,
            theme: { color: "#1f4037" },

            // 3. the payment worked: our server checks it really did
            handler: async (response: any) => {
                try {
                    const verified = await api("/payment/verify", {
                        method: "POST",
                        body: {
                            orderId,
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                        },
                    });
                    resolve({ status: "paid", order: verified.order });
                }
                catch (err) {
                    reject(err);
                }
            },

            modal: {
                ondismiss: () => resolve({ status: "cancelled" }),
            },
        });

        razorpay.open();
    });
};

// What the "Place order" button does:
//   Cash on Delivery  -> saves the order
//   online payment    -> saves the order, then opens the payment window
//   (if the customer closed the window, pass the same orderId again as pendingOrderId
//    and the SAME order is paid, so no second order is made)
export const placeAndPay = async (args: {
    items: any[];
    addressId: string;
    paymentMethod: string;
    source: string;
    pendingOrderId?: string | null;
}): Promise<{ status: "done" | "cancelled"; order?: any; orderId?: string }> => {

    const isCod = args.paymentMethod === "cod";

    let orderId = isCod ? null : args.pendingOrderId || null;
    let order: any;

    if (!orderId) {
        const data = await api("/order/place", {
            method: "POST",
            body: {
                items: args.items,
                addressId: args.addressId,
                paymentMethod: args.paymentMethod,
                source: args.source,
            },
        });

        order = data.order;
        orderId = order._id;
    }

    if (isCod) {
        return { status: "done", order };
    }

    const result = await payOnline(orderId as string, args.paymentMethod);

    if (result.status === "cancelled") {
        return { status: "cancelled", orderId: orderId as string };
    }

    return { status: "done", order: result.order };
};