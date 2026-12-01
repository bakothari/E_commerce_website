// ================= ORDER ROUTES =================
// Only the URLs live here. The logic is in controllers/orderController.js
// A CUSTOMER already has order.create from the seed.

const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const authorize = require("../middleware/authorize");

const {
    previewOrder,
    placeOrder
} = require("../controllers/orderController");


router.post("/preview", auth, authorize("order.create"), previewOrder);

router.post("/place", auth, authorize("order.create"), placeOrder);


module.exports = router;