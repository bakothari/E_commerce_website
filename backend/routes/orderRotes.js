// ================= ORDER ROUTES =================
// Only the URLs live here. The logic is in controllers/orderController.js
// and controllers/myOrderController.js
// A CUSTOMER already has order.create from the seed.
// The admin return routes reuse "delivery.assign" (admin already has it). Change it to your own
// permission if you want a separate one.

const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const authorize = require("../middleware/authorize");

const {
    previewOrder,
    placeOrder
} = require("../controllers/orderController");

const {
    getMyOrders,
    getMyOrderById,
    cancelMyOrder,
    requestReturn,
    listReturns,
    decideReturn
} = require("../controllers/myorderController");


router.post("/preview", auth, authorize("order.create"), previewOrder);

router.post("/place", auth, authorize("order.create"), placeOrder);

// the customer's own orders ("/my" and "/admin/..." must stay ABOVE "/:id")
router.get("/my", auth, authorize("order.create"), getMyOrders);

// admin: return requests
router.get("/admin/returns", auth, authorize("delivery.assign"), listReturns);
router.post("/admin/returns/:id/decide", auth, authorize("delivery.assign"), decideReturn);

// the customer cancels or returns one of his own orders
router.post("/:id/cancel", auth, authorize("order.create"), cancelMyOrder);
router.post("/:id/return", auth, authorize("order.create"), requestReturn);

router.get("/:id", auth, authorize("order.create"), getMyOrderById);


module.exports = router;