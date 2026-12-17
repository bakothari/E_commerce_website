// ================= ORDER CONTROLLER =================
// preview = shows the bill      place = saves the order
// Both are used by "Proceed to pay" (cart) and "Buy now". The browser only sends
// product ids and quantities; the PRICES always come from your Product collection.

const Product = require("../models/Product");     // <-- your product model
const Address = require("../models/Address");
const Order = require("../models/Order");
const ProductVariant = require("../models/ProductVariant");
const { calculateBill, round } = require("../utills/bill");
const { createDeliveryForOrder } = require("../utills/Delivery");
// ---------------------------------------------------------------------------
// If your Product fields have other names, change these 4 lines only.
const getName = (p) => p.name;

const getImage = (p, variant) =>
    (Array.isArray(variant.images) && variant.images.length > 0
        ? variant.images[0]
        : p.images?.[0]) || "";

const isAvailable = (p, variant) =>
    p.isActive !== false && variant.status !== "inactive";
// ---------------------------------------------------------------------------

// The product id and the quantity of one item. These shapes are accepted:
//     { productId: "abc", quantity: 2 }
//     { product: "abc", qty: 2 }
//     { product: { _id: "abc", ... }, quantity: 2 }      (a cart item with the product inside)
// Do NOT send the id of the cart item itself, it must be the id of the PRODUCT.
const getProductId = (item) => {
    let raw = item?.productId ?? item?.product;

    if (raw && typeof raw === "object") {
        raw = raw._id ?? raw.id;
    }

    return raw ? String(raw) : "";
};

const getQuantity = (item) => Number(item?.quantity ?? item?.qty);

const MAX_QUANTITY = 10;      // most of one product in one order
const MAX_LINES = 30;         // most different products in one order
const PAYMENT_METHODS = ["cod", "upi", "card", "netbanking"];


// turns [{ productId, quantity }] into checked lines with the real prices
const buildLines = async (items) => {

    if (!Array.isArray(items) || items.length === 0) {
        return { error: "There is nothing to buy" };
    }

    if (items.length > MAX_LINES) {
        return { error: "Too many items in one order" };
    }

    let wanted = new Map();

    for (let [index, item] of items.entries()) {

        let productId = getProductId(item);
        let variantId = item?.variantId;

        if (variantId && typeof variantId === "object") {
            variantId = variantId._id ?? variantId.id;
        }

        let quantity = getQuantity(item);

        if (!productId) {
            return { error: `Item ${index + 1} has no product id` };
        }

        if (!variantId) {
            return { error: `Item ${index + 1} has no variant id` };
        }

        if (!Number.isInteger(quantity) || quantity < 1) {
            return { error: `Item ${index + 1} has no valid quantity` };
        }

        let key = String(variantId);

        if (wanted.has(key)) {
            let existing = wanted.get(key);

            if (existing.productId !== productId) {
                return { error: "Invalid product variant" };
            }

            existing.quantity += quantity;
        } else {
            wanted.set(key, {
                productId,
                variantId: key,
                quantity
            });
        }
    }

    let variantIds = [...wanted.keys()];
    let productIds = [...new Set([...wanted.values()].map(item => item.productId))];

    let products = await Product.find({
        _id: { $in: productIds }
    });

    let variants = await ProductVariant.find({
        _id: { $in: variantIds }
    });

    let lines = [];

    for (let variantId of variantIds) {

        let item = wanted.get(variantId);

        let product = products.find(
            p => String(p._id) === item.productId
        );

        let variant = variants.find(
            v => String(v._id) === variantId
        );

        let quantity = item.quantity;

        if (
            !product ||
            !variant ||
            String(variant.product) !== String(product._id) ||
            !isAvailable(product, variant)
        ) {
            return { error: "A product or variant in your order is not available any more" };
        }

        if (quantity > MAX_QUANTITY) {
            return { error: `You can buy at most ${MAX_QUANTITY} of one variant` };
        }

        let price = Number(variant.sellingPrice);

        if (!(price > 0)) {
            return { error: `${getName(product)} has no valid selling price` };
        }

        lines.push({
            product: product._id,
            name: variant.name
                ? `${getName(product)} - ${variant.name}`
                : getName(product),
            image: getImage(product, variant),
            price: price,
            quantity: quantity,
            total: round(price * quantity)
        });
    }

    return { lines };
};

// "ORD-20261117-483920"
const makeOrderNumber = () => {
    let date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    let random = Math.floor(100000 + Math.random() * 900000);
    return `ORD-${date}-${random}`;
};

// ---------- PREVIEW: the lines and the bill ----------
const previewOrder = async (req, res) => {
    try {
        let { error, lines } = await buildLines(req.body.items);

        if (error) {
            return res.status(400).json({ message: error });
        }

        return res.status(200).json({
            items: lines,
            bill: calculateBill(lines)
        });

    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({
                message: "A product id is not valid. It must be the _id of the product."
            });
        }

        return res.status(500).json({ message: "Could not prepare the bill" });
    }
};

// ---------- PLACE THE ORDER ----------
const placeOrder = async (req, res) => {
    try {
        console.log("PLACE ORDER API HIT");
        console.log("BODY:", req.body);
        let { items, addressId, paymentMethod, source } = req.body;
       
        if (!PAYMENT_METHODS.includes(paymentMethod)) {
            return res.status(400).json({ message: "Please choose a payment method" });
        }

        if (!addressId) {
            return res.status(400).json({ message: "Please choose a delivery address" });
        }

        // the address must belong to the person who is ordering
        let address = await Address.findOne({ _id: addressId, user: req.user.id });

        if (!address) {
            return res.status(400).json({ message: "Delivery address not found" });
        }

        let { error, lines } = await buildLines(items);

        if (error) {
            return res.status(400).json({ message: error });
        }

        let bill = calculateBill(lines);

        // TODO online payments (upi / card / netbanking):
        //   create the payment with your gateway (for example Razorpay) here and
        //   set paymentStatus to "paid" only after the gateway confirms it.
        //   Until then every order is saved with paymentStatus "pending".

        let order = await Order.create({
            user: req.user.id,
            orderNumber: makeOrderNumber(),
            items: lines.map((line) => ({
                product: line.product,
                name: line.name,
                image: line.image,
                price: line.price,
                quantity: line.quantity
            })),
            address: {
                name: address.name,
                phone: address.phone,
                line1: address.line1,
                city: address.city,
                state: address.state,
                pincode: address.pincode,
                type: address.type
            },
            paymentMethod: paymentMethod,
            paymentStatus: "pending",
            orderStatus: "placed",
            bill: {
                subtotal: bill.subtotal,
                deliveryFee: bill.deliveryFee,
                tax: bill.tax,
                total: bill.total
            },
            source: source === "buynow" ? "buynow" : "cart"
        });

        // lower the stock (only for products that have a numeric stock field)
        // COD has no payment step, so the delivery is created right now.
        // Online orders get theirs in paymentController after the payment is confirmed.
        if (paymentMethod === "cod") {
            try {
                await createDeliveryForOrder(order);
            }
            catch (err) {
                console.log("Delivery was not created:", err.message);
            }
        }

        return res.status(201).json({
            message: "Order placed successfully",
            order: order
        });

    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "A product id or the address id is not valid. They must be real _id values." });
        }

        return res.status(500).json({ message: "Order could not be placed" });
    }
};


module.exports = {
    previewOrder,
    placeOrder
};