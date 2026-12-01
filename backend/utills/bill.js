// The bill. The server always works it out, so the price the customer sees
// is the price that is charged (the browser can never change it).

const DELIVERY_FEE = 40;            // charged when the items total is below the limit
const FREE_DELIVERY_ABOVE = 500;    // items total at or above this = free delivery
const TAX_PERCENT = 0;              // 0 = no tax line.  Set 5 to add 5% GST on top of the prices

const round = (n) => Math.round(n * 100) / 100;

// items: [{ price, quantity }]
const calculateBill = (items) => {
    let subtotal = round(items.reduce((sum, item) => sum + item.price * item.quantity, 0));

    let deliveryFee = subtotal === 0 || subtotal >= FREE_DELIVERY_ABOVE ? 0 : DELIVERY_FEE;
    let tax = round(subtotal * TAX_PERCENT / 100);
    let total = round(subtotal + deliveryFee + tax);

    return {
        subtotal,
        deliveryFee,
        tax,
        taxPercent: TAX_PERCENT,
        freeDeliveryAbove: FREE_DELIVERY_ABOVE,
        total
    };
};

module.exports = { calculateBill, round };