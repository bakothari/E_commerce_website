require("dotenv").config();
const db = require("./db/db");
const Order = require("./models/Order");
const { createDeliveryForOrder } = require("./utills/Delivery");
require("./models/User");
(async () => {
    await db();

    const orders = await Order.find({
        orderStatus: { $ne: "cancelled" },
        $or: [{ paymentMethod: "cod" }, { paymentStatus: "paid" }]
    });

    for (const order of orders) {
        try {
            const delivery = await createDeliveryForOrder(order);
            console.log(order.orderNumber, "->", delivery.deliveryStatus);
        }
        catch (err) {
            console.log(order.orderNumber, "failed:", err.message);
        }
    }

    process.exit(0);
})();