// ================= PAYMENT ROUTES =================
// The webhook is NOT here. It needs the raw body, so server.js mounts it before express.json().
// A CUSTOMER already has order.create from the seed.

const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const authorize = require("../middleware/authorize");

const {
    createPayment,
    verifyPayment
} = require("../controllers/paymentController");


router.post("/create", auth, authorize("order.create"), createPayment);

router.post("/verify", auth, authorize("order.create"), verifyPayment);


module.exports = router;