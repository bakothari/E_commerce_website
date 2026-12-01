// ================= ADDRESS ROUTES =================
// Only the URLs live here. The logic is in controllers/addressController.js
// A CUSTOMER already has profile.read_own and profile.update_own from the seed.

const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const authorize = require("../middleware/authorize");

const {
    getMyAddresses,
    createAddress,
    updateAddress,
    setDefaultAddress,
    deleteAddress
} = require("../controllers/addressController");


router.get("/getall", auth, authorize("profile.read_own"), getMyAddresses);

router.post("/create", auth, authorize("profile.update_own"), createAddress);

router.put("/update/:id", auth, authorize("profile.update_own"), updateAddress);

router.put("/default/:id", auth, authorize("profile.update_own"), setDefaultAddress);

router.delete("/delete/:id", auth, authorize("profile.update_own"), deleteAddress);


module.exports = router;