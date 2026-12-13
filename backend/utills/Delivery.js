// Everything that talks to Razorpay or checks a Razorpay signature.
// The keys are read from the environment (Render -> Environment, and your local .env):
//     RAZORPAY_KEY_ID          rzp_test_...
//     RAZORPAY_KEY_SECRET      the secret that goes with it   (never put it in the frontend or in Git)
//     RAZORPAY_WEBHOOK_SECRET  the secret you type when you create the webhook in the dashboard

const crypto = require("crypto");
const Razorpay = require("razorpay");

const getClient = () => {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
        throw new Error("Razorpay keys are missing. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.");
    }

    return new Razorpay({ key_id: keyId, key_secret: keySecret });
};

// Razorpay wants the amount in paise: 499.50 rupees -> 49950
const toPaise = (rupees) => Math.round(Number(rupees) * 100);

const sign = (text, secret) =>
    crypto.createHmac("sha256", secret).update(text).digest("hex");

// compares two texts in a way that does not leak how much of them matched
const sameText = (a, b) => {
    let x = Buffer.from(String(a));
    let y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// The payment window gives the browser three values. Only Razorpay + our secret can make a
// matching signature, so a match proves this payment is real.
const isValidPaymentSignature = (razorpayOrderId, razorpayPaymentId, signature) => {
    let secret = process.env.RAZORPAY_KEY_SECRET;

    if (!secret || !razorpayOrderId || !razorpayPaymentId || !signature) return false;

    return sameText(sign(`${razorpayOrderId}|${razorpayPaymentId}`, secret), signature);
};

// Webhooks are signed over the RAW body (the exact bytes Razorpay sent).
const isValidWebhookSignature = (rawBody, signature) => {
    let secret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!secret || !signature || !Buffer.isBuffer(rawBody)) return false;

    return sameText(sign(rawBody, secret), signature);
};

module.exports = {
    getClient,
    toPaise,
    isValidPaymentSignature,
    isValidWebhookSignature
};